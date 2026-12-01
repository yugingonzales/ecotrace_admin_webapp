import { z } from 'zod'

export const MAX_VERIFICATION_DISTANCE_METERS = 10
export const MAX_GPS_ACCURACY_METERS = 10
export const MIN_EVIDENCE_PHOTOS = 3
export const MAX_EVIDENCE_PHOTOS = 5

export const submissionSchema = z.object({
  tree_id: z.coerce.number().int().positive(),
  event_id: z.coerce.number().int().positive(),
  plant_status: z.enum(['alive', 'damaged', 'dead', 'missing']),
  dbh_cm: z.coerce.number().positive().max(1000).nullable().optional(),
  crown_dimension_cm: z.coerce.number().positive().max(100000).nullable().optional(),
  notes: z.string().trim().max(2000).optional().default(''),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  distance_from_tree_meters: z.coerce.number().min(0).max(100000),
  gps_accuracy_meters: z.coerce.number().positive().max(100000),
  captured_at: z.coerce.date(),
  photo_count: z.coerce.number().int().min(0).max(MAX_EVIDENCE_PHOTOS),
}).superRefine((value, context) => {
  if (value.distance_from_tree_meters > MAX_VERIFICATION_DISTANCE_METERS) {
    context.addIssue({
      code: z.ZodIssueCode.too_big,
      type: 'number',
      maximum: MAX_VERIFICATION_DISTANCE_METERS,
      inclusive: true,
      path: ['distance_from_tree_meters'],
      message: 'The submitted location must be within 10 meters of the tree.',
    })
  }
  if (value.gps_accuracy_meters > MAX_GPS_ACCURACY_METERS) {
    context.addIssue({
      code: z.ZodIssueCode.too_big,
      type: 'number',
      maximum: MAX_GPS_ACCURACY_METERS,
      inclusive: true,
      path: ['gps_accuracy_meters'],
      message: 'GPS accuracy must be 10 meters or better.',
    })
  }
  if (value.plant_status === 'missing') {
    if (value.photo_count !== 0) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['photo_count'], message: 'A missing tree cannot include evidence photos.' })
    }
    if (value.dbh_cm != null || value.crown_dimension_cm != null) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['dbh_cm'], message: 'A missing tree cannot include measurements.' })
    }
  } else if (value.photo_count < MIN_EVIDENCE_PHOTOS) {
    context.addIssue({ code: z.ZodIssueCode.too_small, type: 'number', minimum: MIN_EVIDENCE_PHOTOS, inclusive: true, path: ['photo_count'], message: 'At least 3 evidence photos are required.' })
  }
})

export function toHealthStatus(plantStatus) {
  return { alive: 'healthy', damaged: 'damaged', dead: 'deceased', missing: null }[plantStatus]
}

export function distanceBetweenMeters(latitude1, longitude1, latitude2, longitude2) {
  const toRadians = degrees => degrees * Math.PI / 180
  const earthRadiusMeters = 6371000
  const deltaLatitude = toRadians(latitude2 - latitude1)
  const deltaLongitude = toRadians(longitude2 - longitude1)
  const a = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(toRadians(latitude1)) * Math.cos(toRadians(latitude2)) * Math.sin(deltaLongitude / 2) ** 2
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function isWithinVerificationGate({ distanceMeters, accuracyMeters }) {
  return Number.isFinite(distanceMeters)
    && Number.isFinite(accuracyMeters)
    && distanceMeters <= MAX_VERIFICATION_DISTANCE_METERS
    && accuracyMeters <= MAX_GPS_ACCURACY_METERS
}
