-- Migration 021 — retain the mobile crown measurement.
ALTER TABLE ecotrace_submission_verifications
  ADD COLUMN crown_dimension_cm DECIMAL(10,2) NULL AFTER trunk_diameter_cm;
