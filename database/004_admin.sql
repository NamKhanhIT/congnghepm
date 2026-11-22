-- =====================================================================
-- 004_admin.sql — Vai trò Quản trị hệ thống
--
-- Bổ sung:
--   * users: vai trò hệ thống, khoá do đăng nhập sai, bắt buộc đổi mật khẩu,
--            đăng nhập gần nhất, thông tin khoá tài khoản.
--   * sessions: IP, user-agent, lần hoạt động cuối, hạn "chế độ quản trị".
--   * audit_logs: nhật ký kiểm toán các thao tác quản trị và bảo mật.
--   * system_announcements: thông báo toàn hệ thống (banner/chuông).
--   * system_settings: cấu hình bảo mật & đăng nhập dạng khoá/giá trị.
--   * Tài khoản quản trị mẫu admin@cnpm.vn (mật khẩu Demo@2026!, bắt buộc đổi
--     ở lần đăng nhập đầu tiên).
--
-- Chạy SAU 001_init.sql và 002_sprint3.sql. Script idempotent, chạy lại an toàn.
-- =====================================================================

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS system_role varchar(20) NOT NULL DEFAULT 'user';
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count int NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivation_reason varchar(300);
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_users_system_role') THEN
        ALTER TABLE users ADD CONSTRAINT ck_users_system_role CHECK (system_role IN ('user', 'admin'));
    END IF;
END $$;

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip varchar(64);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent varchar(400);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS admin_elevated_until timestamptz;

CREATE TABLE IF NOT EXISTS audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    actor_id uuid REFERENCES users(id) ON DELETE SET NULL,   -- giữ bản ghi khi xoá tài khoản (actor_label vẫn còn)
    actor_label varchar(200) NOT NULL,
    action varchar(60) NOT NULL,
    target_type varchar(40),
    target_id varchar(64),
    target_label varchar(300),
    workspace_id uuid,
    project_id uuid,
    ip varchar(64),
    user_agent varchar(400),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    result varchar(10) NOT NULL DEFAULT 'success' CHECK (result IN ('success', 'failure'))
);
CREATE INDEX IF NOT EXISTS ix_audit_time ON audit_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_actor ON audit_logs (actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_target ON audit_logs (target_type, target_id);

CREATE TABLE IF NOT EXISTS system_announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title varchar(160) NOT NULL,
    body text NOT NULL,
    severity varchar(12) NOT NULL CHECK (severity IN ('info', 'warning', 'maintenance', 'critical')),
    display varchar(8) NOT NULL DEFAULT 'banner' CHECK (display IN ('banner', 'bell', 'both')),
    audience varchar(12) NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'admins', 'workspace')),
    workspace_id uuid REFERENCES workspaces(id),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz,
    dismissible boolean NOT NULL DEFAULT true,
    is_published boolean NOT NULL DEFAULT false,
    created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS ix_announcements_window ON system_announcements (is_published, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS system_settings (
    key varchar(80) PRIMARY KEY,
    value jsonb NOT NULL,
    updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Giá trị mặc định theo OWASP Authentication Cheat Sheet.
INSERT INTO system_settings (key, value) VALUES
    ('security.min_password_length', '8'),
    ('security.max_failed_logins', '5'),
    ('security.lockout_minutes', '15'),
    ('security.session_hours', '12'),
    ('security.admin_elevation_minutes', '30'),
    ('security.allow_self_signup', 'true'),
    ('security.allowed_email_domains', '""'),
    ('general.system_name', '"Hệ thống quản lý dự án"'),
    ('general.support_contact', '"Liên hệ trưởng nhóm hoặc quản trị viên"')
ON CONFLICT (key) DO NOTHING;

-- Tài khoản quản trị mẫu. Mật khẩu: Demo@2026! (cùng hash với tài khoản demo).
INSERT INTO users (id, email, full_name, password_hash, is_active, system_role, must_change_password, email_verified_at, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-00000000a001', 'admin@cnpm.vn', 'Quản trị hệ thống',
        'AQAAAAIAAYagAAAAEEBCrwl6jqtYnjuWJrgYx5miL+86xLK20UMj6VVbGZqnMm+FpX6PgjMxBHh3FYVKKA==',
        true, 'admin', false, now(), now(), now())
ON CONFLICT (id) DO UPDATE SET system_role = 'admin', is_active = true;

INSERT INTO audit_logs (actor_id, actor_label, action, target_type, target_id, target_label, metadata)
SELECT NULL, 'Hệ thống', 'system.migration.applied', 'migration', '004', '004_admin.sql', '{"note":"Bật vai trò Quản trị hệ thống"}'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM audit_logs WHERE action = 'system.migration.applied' AND target_id = '004');

COMMIT;

-- Nếu ứng dụng dùng role qlda_app, cấp quyền cho các bảng mới (chạy bằng superuser):
-- GRANT SELECT, INSERT, UPDATE, DELETE ON audit_logs, system_announcements, system_settings TO qlda_app;
