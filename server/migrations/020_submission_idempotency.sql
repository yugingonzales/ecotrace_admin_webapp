-- Migration 020 — stable client identity for retry-safe mobile submissions.
ALTER TABLE ecotrace_submissions
  ADD COLUMN client_submission_id CHAR(36) NULL AFTER submission_id,
  ADD UNIQUE KEY uq_submissions_client_submission_id (client_submission_id);
