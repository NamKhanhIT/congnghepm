-- 006: Sprint 5 — Scrum & tích hợp GitHub thực tế
-- Chạy sau 001..005 bằng superuser; có thể chạy lại an toàn (idempotent)

BEGIN;

-- 1. Cho phép kết nối GitHub qua URL + PAT tuỳ chọn, lưu secret riêng cho từng dự án
ALTER TABLE github_repositories ALTER COLUMN installation_id DROP NOT NULL;

ALTER TABLE github_repositories
    ADD COLUMN IF NOT EXISTS default_branch varchar(255) NOT NULL DEFAULT 'main',
    ADD COLUMN IF NOT EXISTS access_token_encrypted text,
    ADD COLUMN IF NOT EXISTS webhook_secret_encrypted text,
    ADD COLUMN IF NOT EXISTS last_synced_at timestamptz,
    ADD COLUMN IF NOT EXISTS last_webhook_at timestamptz;

-- Gỡ ràng buộc UNIQUE vô điều kiện trên github_repository_id để kết nối lại sau khi ngắt
DO $$
DECLARE
    con_name text;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'github_repositories'::regclass
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND a.attname = 'github_repository_id'
    LIMIT 1;

    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE github_repositories DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

DROP INDEX IF EXISTS ux_github_repositories_github_repository_id;

CREATE UNIQUE INDEX IF NOT EXISTS ux_github_repositories_active_github_id
    ON github_repositories(github_repository_id)
    WHERE status = 'connected';

-- 2. Mở rộng lịch sử push và nguồn liên kết commit
ALTER TABLE github_pushes
    ADD COLUMN IF NOT EXISTS pusher_name varchar(200),
    ADD COLUMN IF NOT EXISTS commit_count integer NOT NULL DEFAULT 0;

ALTER TABLE task_commits
    ADD COLUMN IF NOT EXISTS link_source varchar(20) NOT NULL DEFAULT 'manual';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_task_commits_link_source') THEN
        ALTER TABLE task_commits ADD CONSTRAINT ck_task_commits_link_source
            CHECK (link_source IN ('webhook', 'sync', 'manual'));
    END IF;
END $$;

COMMIT;

-- Đảm bảo qlda_app có đủ quyền trên các bảng liên quan (chạy bằng superuser nếu cần)
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO qlda_app;
