import { Router } from 'express'
import { z } from 'zod'
import Busboy from 'busboy'
import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool } from './db.js'
import { authenticate, requireRoles } from './middleware/auth.js'
import { assertStatusTransition, reviewAction } from './submission-workflow.js'
import { createPublishedAlert } from './alert-service.js'
import { distanceBetweenMeters, submissionSchema, toHealthStatus } from './submission-contract.js'

const MAX_PHOTO_BYTES = 10 * 1024 * 1024
const allowedPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const submissionIdSchema = z.string().uuid()

function routeError(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const fields = {}
    const files = []
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      error ? reject(error) : resolve(value)
    }
    let parser
    try {
      parser = Busboy({ headers: req.headers, limits: { fields: 32, files: 5, fileSize: MAX_PHOTO_BYTES, parts: 40 } })
    } catch (error) { return finish(routeError(400, 'invalid_multipart', error.message)) }
    parser.on('field', (name, value) => { fields[name] = value })
    parser.on('file', (name, stream, info) => {
      if (name !== 'photos') { stream.resume(); return }
      const chunks = []
      let size = 0
      let invalid = !allowedPhotoTypes.has(info.mimeType)
      stream.on('data', chunk => { size += chunk.length; chunks.push(chunk) })
      stream.on('limit', () => { invalid = true })
      stream.on('end', () => {
        if (invalid || size > MAX_PHOTO_BYTES) return finish(routeError(400, 'invalid_evidence', 'Photos must be JPEG, PNG, or WebP files no larger than 10 MB.'))
        if (files.length >= 5) return finish(routeError(400, 'too_many_photos', 'At most 5 evidence photos are allowed.'))
        files.push({ buffer: Buffer.concat(chunks), mimeType: info.mimeType, originalName: info.filename })
      })
    })
    parser.on('filesLimit', () => finish(routeError(400, 'too_many_photos', 'At most 5 evidence photos are allowed.')))
    parser.on('error', error => finish(routeError(400, 'invalid_multipart', error.message)))
    parser.on('finish', () => finish(null, { fields, files }))
    req.pipe(parser)
  })
}

const reviewSchema = z.object({
  status: z.enum(['approved', 'declined', 'resubmit']),
  reason: z.string().trim().max(160).optional().default(''),
  note: z.string().trim().max(2000).optional().default(''),
})
const listSchema = z.object({
  status: z.enum(['pending', 'approved', 'declined', 'resubmit']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
})

const submissionFields = `s.submission_id, s.tree_id, s.event_id, s.submitted_by,
  s.submission_type, s.submission_status, s.submitted_at, s.reviewed_by,
  s.reviewed_at, s.decline_reason, s.reviewer_note,
  p.tree_code, p.tree_name, p.tree_status,
  u.first_name AS submitter_first_name, u.last_name AS submitter_last_name,
  e.event_title`

export function createSubmissionsRouter({
  submissionPool = pool,
  authenticateMiddleware = authenticate,
  requireRolesMiddleware = requireRoles,
  evidenceDirectory = process.env.EVIDENCE_STORAGE_DIR ?? join(process.cwd(), 'storage', 'evidence'),
} = {}) {
  const router = Router()
  const roles = (...names) => requireRolesMiddleware(...names)

  router.use(authenticateMiddleware)

  router.get('/mine', async (req, res, next) => {
    try {
      const [items] = await submissionPool.query(
        `SELECT ${submissionFields}
         FROM ecotrace_submissions AS s
         JOIN ecotrace_plants AS p ON p.tree_id = s.tree_id
         LEFT JOIN users AS u ON u.id = s.submitted_by
         LEFT JOIN ecotrace_events AS e ON e.event_id = s.event_id
         WHERE s.submitted_by = ?
         ORDER BY s.submitted_at DESC, s.submission_id DESC`,
        [req.user.id],
      )
      res.json({ items, total: items.length })
    } catch (error) { next(error) }
  })

  router.post('/', async (req, res, next) => {
    try {
      if (!String(req.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')) {
        throw routeError(415, 'multipart_required', 'Submissions must use multipart/form-data.')
      }
      parsedMultipart = await parseMultipart(req)
      const fields = parsedMultipart.fields
      const clientSubmissionId = submissionIdSchema.parse(fields.client_submission_id)
      const photoCount = parsedMultipart.files.length
      const input = submissionSchema.parse({
        ...fields,
        tree_id: fields.tree_id || '1',
        photo_count: photoCount,
      })
      const connection = await submissionPool.getConnection()
      const stagedFiles = []
      try {
        await connection.beginTransaction()
        let treeId = Number(fields.tree_id)
        let tree
        if (fields.tree_code && !fields.tree_id) {
          [[tree]] = await connection.query('SELECT tree_id, tree_code, latitude, longitude FROM ecotrace_plants WHERE tree_code = ? FOR UPDATE', [fields.tree_code])
        } else {
          [[tree]] = await connection.query('SELECT tree_id, tree_code, latitude, longitude FROM ecotrace_plants WHERE tree_id = ? FOR UPDATE', [treeId])
        }
        if (!tree) throw routeError(404, 'tree_not_found', 'The selected tree was not found.')
        treeId = Number(tree.tree_id)
        const serverDistance = tree.latitude == null || tree.longitude == null
          ? null
          : distanceBetweenMeters(Number(tree.latitude), Number(tree.longitude), input.latitude, input.longitude)
        if (serverDistance == null || serverDistance > 10 || Math.abs(serverDistance - input.distance_from_tree_meters) > 10) {
          throw routeError(400, 'location_mismatch', 'The submitted location is not within 10 meters of the selected tree.')
        }
        const [[event]] = await connection.query(
          `SELECT e.event_id FROM ecotrace_events AS e
           JOIN ecotrace_event_participation AS ep ON ep.event_id = e.event_id
           WHERE e.event_id = ? AND e.event_status = 'active' AND ep.user_id = ? AND ep.participation_status = 'joined'
           FOR UPDATE`,
          [input.event_id, req.user.id],
        )
        if (!event) throw routeError(403, 'event_not_authorized', 'You must be joined to an active event to submit verification.')
        const [[existing]] = await connection.query(
          'SELECT submission_id, tree_id, event_id, submitted_by, submission_status, submitted_at FROM ecotrace_submissions WHERE client_submission_id = ? FOR UPDATE',
          [clientSubmissionId],
        )
        if (existing) {
          if (Number(existing.submitted_by ?? req.user.id) !== Number(req.user.id)) throw routeError(409, 'submission_id_conflict', 'That submission ID belongs to another account.')
          await connection.commit()
          return res.status(200).json({ submission_id: existing.submission_id, client_submission_id: clientSubmissionId, status: existing.submission_status, submitted_at: existing.submitted_at, idempotent: true })
        }
        const [[pending]] = await connection.query(
          `SELECT submission_id FROM ecotrace_submissions
           WHERE tree_id = ? AND event_id = ? AND submitted_by = ? AND submission_status = 'pending' FOR UPDATE`,
          [treeId, input.event_id, req.user.id],
        )
        if (pending) throw routeError(409, 'pending_submission_exists', 'A pending verification already exists for this tree and event.')
        const [insert] = await connection.query(
          `INSERT INTO ecotrace_submissions
           (client_submission_id, tree_id, event_id, submitted_by, submission_type, submission_status)
           VALUES (?, ?, ?, ?, 'verification', 'pending')`,
          [clientSubmissionId, treeId, input.event_id, req.user.id],
        )
        const submissionId = insert.insertId
        await connection.query(
          `INSERT INTO ecotrace_submission_verifications
           (submission_id, health_status, tree_height_cm, trunk_diameter_cm, crown_dimension_cm, latitude, longitude, distance_from_tree_meters, gps_accuracy_meters, captured_at, notes)
           VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [submissionId, toHealthStatus(input.plant_status), input.dbh_cm ?? null, input.crown_dimension_cm ?? null, input.latitude, input.longitude, serverDistance, input.gps_accuracy_meters, input.captured_at, input.notes],
        )
        await mkdir(join(evidenceDirectory, String(submissionId)), { recursive: true })
        for (const file of parsedMultipart.files) {
          const extension = file.mimeType === 'image/png' ? 'png' : file.mimeType === 'image/webp' ? 'webp' : 'jpg'
          const storageKey = `${submissionId}/${randomUUID()}.${extension}`
          const absolutePath = join(evidenceDirectory, storageKey)
          stagedFiles.push(absolutePath)
          await writeFile(absolutePath, file.buffer, { flag: 'wx' })
          await connection.query(
            `INSERT INTO ecotrace_submission_evidence (submission_id, evidence_type, storage_key, original_name, mime_type, size_bytes)
             VALUES (?, 'photo', ?, ?, ?, ?)`,
            [submissionId, storageKey, file.originalName?.slice(0, 255) ?? null, file.mimeType, file.buffer.length],
          )
        }
        await connection.commit()
        return res.status(201).json({ submission_id: submissionId, client_submission_id: clientSubmissionId, status: 'pending', tree_id: treeId, event_id: input.event_id })
      } catch (error) {
        await connection.rollback().catch(() => {})
        await Promise.all(stagedFiles.map(file => rm(file, { force: true }).catch(() => {})))
        throw error
      } finally { connection.release() }
    } catch (error) { next(error) }
  })

  router.get('/', roles('admin', 'staff'), async (req, res, next) => {
  try {
    const { status, page, pageSize } = listSchema.parse(req.query)
    const offset = (page - 1) * pageSize
    const where = status ? 'WHERE s.submission_status = ?' : ''
    const params = status ? [status] : []
    const [[count]] = await submissionPool.query(
      `SELECT COUNT(*) AS total FROM ecotrace_submissions AS s ${where}`,
      params,
    )
    const [items] = await submissionPool.query(
      `SELECT ${submissionFields}
       FROM ecotrace_submissions AS s
       JOIN ecotrace_plants AS p ON p.tree_id = s.tree_id
       JOIN users AS u ON u.id = s.submitted_by
       LEFT JOIN ecotrace_events AS e ON e.event_id = s.event_id
       ${where} ORDER BY s.submitted_at DESC, s.submission_id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    res.json({ items, total: Number(count.total), page, pageSize })
  } catch (error) { next(error) }
})

  router.patch('/:id/review', roles('admin', 'staff'), async (req, res, next) => {
  const submissionId = Number(req.params.id)
  if (!Number.isSafeInteger(submissionId) || submissionId < 1)
    return res.status(400).json({ error: 'invalid_request', message: 'Invalid submission id.' })
  const parsed = reviewSchema.safeParse(req.body)
  if (!parsed.success)
    return res.status(400).json({ error: 'invalid_request', message: 'Please check the review fields.', details: parsed.error.issues })

  let details
  try { details = reviewAction(parsed.data.status, parsed.data.reason, parsed.data.note) }
  catch (error) { return res.status(error.status ?? 400).json({ error: error.code ?? 'invalid_request', message: error.message }) }

  const connection = await submissionPool.getConnection()
  try {
    await connection.beginTransaction()
    const [[submission]] = await connection.query(
      'SELECT submission_id, tree_id, submitted_by, submission_type, submission_status FROM ecotrace_submissions WHERE submission_id = ? FOR UPDATE',
      [submissionId],
    )
    if (!submission) {
      const error = new Error('Submission was not found.')
      error.status = 404
      error.code = 'not_found'
      throw error
    }
    assertStatusTransition(submission.submission_status, parsed.data.status)

    await connection.query(
      `UPDATE ecotrace_submissions
       SET submission_status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP,
           decline_reason = ?, reviewer_note = ?
       WHERE submission_id = ?`,
      [parsed.data.status, req.user.id, details.declineReason, details.reviewerNote, submissionId],
    )
    if (parsed.data.status === 'approved') {
      await connection.query("UPDATE ecotrace_plants SET tree_status = 'verified' WHERE tree_id = ?", [submission.tree_id])
    }
    await createPublishedAlert(connection, {
      notificationCode: 'verification_update',
      title: `Verification ${parsed.data.status}`,
      body: parsed.data.status === 'approved'
        ? 'Your tree verification record was approved.'
        : parsed.data.status === 'resubmit'
          ? `Your record needs changes${details.reviewerNote ? `: ${details.reviewerNote}` : '.'}`
          : `Your record was declined${details.declineReason ? `: ${details.declineReason}` : '.'}`,
      label: 'VERIFICATION UPDATE',
      type: parsed.data.status === 'approved' ? 'success' : parsed.data.status === 'declined' ? 'error' : 'warning',
      metadata: { submission_id: submissionId, status: parsed.data.status },
      userIds: [submission.submitted_by],
    })

    await connection.query(
      `INSERT INTO ecotrace_audit_logs
       (actor_user_id, action_code, entity_type, entity_id, details)
       VALUES (?, ?, 'submission', ?, ?)`,
      [req.user.id, `SUBMISSION_${parsed.data.status.toUpperCase()}`, submissionId, JSON.stringify({ from: submission.submission_status, to: parsed.data.status, reason: details.declineReason, note: details.reviewerNote })],
    )
    await connection.commit()
    res.json({ submission_id: submissionId, status: parsed.data.status })
  } catch (error) {
    await connection.rollback().catch(() => {})
    next(error)
  } finally { connection.release() }
  })

  return router
}

const router = createSubmissionsRouter()

export default router
