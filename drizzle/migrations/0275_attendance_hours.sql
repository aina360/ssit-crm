-- Office hours: Monday-Friday 09:15-18:00, Saturday 10:00-17:00.
--
-- Saturday gets its own hours (sat_start / sat_end). The weekday defaults change to the firm's hours, and
-- firms still on the old untouched defaults (10:00-18:30) are moved to them; a firm that set its own
-- hours keeps them.

ALTER TABLE attendance_settings ADD COLUMN IF NOT EXISTS sat_start text NOT NULL DEFAULT '10:00';
ALTER TABLE attendance_settings ADD COLUMN IF NOT EXISTS sat_end   text NOT NULL DEFAULT '17:00';

ALTER TABLE attendance_settings ALTER COLUMN work_start SET DEFAULT '09:15';
ALTER TABLE attendance_settings ALTER COLUMN work_end   SET DEFAULT '18:00';

UPDATE attendance_settings
   SET work_start = '09:15', work_end = '18:00'
 WHERE work_start = '10:00' AND work_end = '18:30';
