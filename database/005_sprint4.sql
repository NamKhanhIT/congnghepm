-- =====================================================================
-- 005_sprint4.sql — Sprint 4: Hỗ trợ thực hiện công việc
--
-- Bổ sung:
--   * reminder_deliveries: sổ ghi các lần đã gửi nhắc việc để KHÔNG gửi trùng
--     (gần hạn, quá hạn, nhắc theo chu kỳ). UNIQUE(task, user, kind, slot_key).
--   * user_settings: tuỳ chọn nhắc gần hạn / quá hạn tự động.
--
-- Chạy SAU 001, 002, 004. Script idempotent, chạy lại an toàn.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS reminder_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind varchar(30) NOT NULL CHECK (kind IN ('taskReminder', 'taskDueSoon', 'taskOverdue')),
    slot_key varchar(80) NOT NULL,
    sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_reminder_deliveries_slot
    ON reminder_deliveries (task_id, user_id, kind, slot_key);
CREATE INDEX IF NOT EXISTS ix_reminder_deliveries_user_time
    ON reminder_deliveries (user_id, sent_at DESC);

ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS notify_due_soon boolean NOT NULL DEFAULT true;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS due_soon_minutes integer NOT NULL DEFAULT 1440;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS notify_overdue boolean NOT NULL DEFAULT true;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_user_settings_due_soon_minutes') THEN
        ALTER TABLE user_settings ADD CONSTRAINT ck_user_settings_due_soon_minutes
            CHECK (due_soon_minutes BETWEEN 60 AND 10080);
    END IF;
END $$;

-- Cho phép chu kỳ nhắc 15 phút (đã có CHECK 15..10080 từ 002, không cần đổi).

COMMIT;

-- Nếu ứng dụng dùng role qlda_app, cấp quyền cho bảng mới (chạy bằng superuser):
-- GRANT SELECT, INSERT, UPDATE, DELETE ON reminder_deliveries TO qlda_app;
