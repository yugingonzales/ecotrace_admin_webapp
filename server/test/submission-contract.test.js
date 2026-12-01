import test from 'node:test'
import assert from 'node:assert/strict'
import {
  distanceBetweenMeters,
  isWithinVerificationGate,
  submissionSchema,
  toHealthStatus,
} from '../src/submission-contract.js'

test('accepts an in-range verification payload with three photos', () => {
  const result = submissionSchema.parse({
    tree_id: 12,
    event_id: 4,
    plant_status: 'alive',
    dbh_cm: 24.5,
    crown_dimension_cm: 450,
    notes: 'Healthy canopy.',
    latitude: 12.5,
    longitude: 124.66,
    distance_from_tree_meters: 8.2,
    gps_accuracy_meters: 4.1,
    captured_at: '2026-11-15T10:00:00.000Z',
    photo_count: 3,
  })
  assert.equal(result.tree_id, 12)
  assert.ok(result.captured_at instanceof Date)
})

test('rejects distance, accuracy, and photo-count violations', () => {
  const result = submissionSchema.safeParse({
    tree_id: 12,
    event_id: 4,
    plant_status: 'alive',
    latitude: 12.5,
    longitude: 124.66,
    distance_from_tree_meters: 10.01,
    gps_accuracy_meters: 10.01,
    captured_at: '2026-11-15T10:00:00.000Z',
    photo_count: 2,
  })
  assert.equal(result.success, false)
  assert.deepEqual(new Set(result.error.issues.map(issue => issue.path[0])), new Set(['distance_from_tree_meters', 'gps_accuracy_meters', 'photo_count']))
})

test('missing-tree submissions do not require measurements or photos', () => {
  const result = submissionSchema.parse({
    tree_id: 12,
    event_id: 4,
    plant_status: 'missing',
    latitude: 12.5,
    longitude: 124.66,
    distance_from_tree_meters: 2,
    gps_accuracy_meters: 3,
    captured_at: '2026-11-15T10:00:00.000Z',
    photo_count: 0,
  })
  assert.equal(result.plant_status, 'missing')
  assert.equal(toHealthStatus(result.plant_status), null)
})

test('calculates distance and applies both hard gate conditions', () => {
  const distance = distanceBetweenMeters(12.5, 124.66, 12.50005, 124.66)
  assert.ok(distance > 5 && distance < 6)
  assert.equal(isWithinVerificationGate({ distanceMeters: 10, accuracyMeters: 10 }), true)
  assert.equal(isWithinVerificationGate({ distanceMeters: 10.01, accuracyMeters: 1 }), false)
  assert.equal(isWithinVerificationGate({ distanceMeters: 1, accuracyMeters: 10.01 }), false)
})
