-- Migration 019 — retain the mobile verification GPS evidence and capture time.
-- These values are submitted by the client for audit and are independently
-- checked by the API before a submission is accepted.
ALTER TABLE ecotrace_submission_verifications
  ADD COLUMN distance_from_tree_meters DECIMAL(10,3) NULL AFTER longitude,
  ADD COLUMN gps_accuracy_meters DECIMAL(10,3) NULL AFTER distance_from_tree_meters,
  ADD COLUMN captured_at DATETIME NULL AFTER gps_accuracy_meters;
