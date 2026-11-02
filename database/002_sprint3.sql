-- Sprint 3: ma tran phan quyen chi tiet, module thong bao, nhac viec lien tuc,
-- loi moi du an, minh chung hoan thanh va ho so tai khoan.
-- File nay bo sung cho 001_init.sql, khong tao lai cac bang da co.

BEGIN;

-- ---------- 1. Ho so tai khoan va cau hinh thong bao ----------
ALTER TABLE users
    ADD COLUMN phone varchar(20),
    ADD COLUMN avatar_url text,
    ADD COLUMN avatar_storage_path text,
    ADD COLUMN email_verified_at timestamptz,
    ADD COLUMN email_verification_code_hash char(64),
    ADD COLUMN email_verification_expires_at timestamptz;

-- Cau hinh nhanh viec theo tung tai khoan. Mac dinh khi rong: dung cau hinh chung.
-- notify_in_app / notify_email / notify_reminder: booleans
-- default_reminder_minutes: chu ky nhac mac dinh (phut)
-- reminder_start_before_minutes: bat dau nhac truoc han bao lau
-- quiet_hours_start / quiet_hours_end: khung gio im lang (null = khong co)
CREATE TABLE user_settings (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    notify_in_app boolean NOT NULL DEFAULT true,
    notify_email boolean NOT NULL DEFAULT false,
    notify_reminder boolean NOT NULL DEFAULT true,
    default_reminder_minutes integer NOT NULL DEFAULT 120 CHECK (default_reminder_minutes BETWEEN 15 AND 10080),
    reminder_start_before_minutes integer NOT NULL DEFAULT 240 CHECK (reminder_start_before_minutes BETWEEN 0 AND 20160),
    quiet_hours_start time,
    quiet_hours_end time,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- 2. Ma tran phan quyen chi tiet trong du an ----------
-- Moi quyen la mot hang, moi thanh vien/nguoi duyet la mot cot.
-- Quyen gan theo vai tro mac dinh cua project_members.role, sau do
-- project_permissions co the ghi de tung quyen cho tung thanh vien.
CREATE TABLE project_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    permission varchar(60) NOT NULL,
    granted boolean NOT NULL DEFAULT true,
    granted_by uuid REFERENCES users(id),
    granted_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (project_id, user_id, permission),
    FOREIGN KEY (project_id, user_id) REFERENCES project_members(project_id, user_id) ON DELETE CASCADE
);
CREATE INDEX ix_project_permissions_project ON project_permissions(project_id);
CREATE INDEX ix_project_permissions_user ON project_permissions(user_id);

-- ---------- 3. Thong bao trong ung dung ----------
CREATE TABLE notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind varchar(40) NOT NULL,
    title varchar(200) NOT NULL,
    body text NOT NULL DEFAULT '',
    target_kind varchar(30),
    target_id uuid,
    project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
    actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
    is_read boolean NOT NULL DEFAULT false,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_notifications_user_time ON notifications(user_id, created_at DESC);
CREATE INDEX ix_notifications_unread ON notifications(user_id) WHERE is_read = false;

-- ---------- 4. Nhac viec lien tuc ----------
-- rule bat cho mot task cua mot nguoi dung. engine quet moi phut.
CREATE TABLE task_reminders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    enabled boolean NOT NULL DEFAULT true,
    interval_minutes integer NOT NULL DEFAULT 120 CHECK (interval_minutes BETWEEN 15 AND 10080),
    start_at timestamptz,
    last_slot bigint NOT NULL DEFAULT -1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (task_id, user_id)
);
CREATE INDEX ix_task_reminders_due ON task_reminders(enabled, user_id);

-- ---------- 5. Loi moi vao du an ----------
CREATE TABLE project_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    email varchar(254) NOT NULL,
    role varchar(20) NOT NULL CHECK (role IN ('manager', 'member')),
    token_hash char(64) NOT NULL UNIQUE,
    status varchar(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired')),
    invited_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    responded_at timestamptz,
    responded_by uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX ix_project_invitations_project ON project_invitations(project_id);
CREATE INDEX ix_project_invitations_email ON project_invitations(email);

-- ---------- 6. Minh chung hoan thanh ----------
CREATE TABLE task_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    file_name varchar(200) NOT NULL,
    content_type varchar(120) NOT NULL DEFAULT 'application/octet-stream',
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    storage_path text NOT NULL,
    kind varchar(20) NOT NULL DEFAULT 'file' CHECK (kind IN ('image', 'file')),
    url text,
    note varchar(500) NOT NULL DEFAULT '',
    uploaded_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_task_attachments_task ON task_attachments(task_id);
CREATE INDEX ix_task_attachments_project ON task_attachments(project_id);

COMMIT;
