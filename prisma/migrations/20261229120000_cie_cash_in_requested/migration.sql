-- Record-only CIE cash-in flag on syllabus assignments (not billed at registration).

ALTER TABLE `CieEntryAssignment`
  ADD COLUMN `cashInRequested` BOOLEAN NOT NULL DEFAULT false;
