-- 006: Sprint 5 — story point, loại công việc, thứ tự backlog, velocity
-- Chạy sau 001 → 005, chạy lại được

BEGIN;

-- Công việc: điểm, loại, thứ tự trong backlog
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS story_points integer NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS item_type varchar(10) NOT NULL DEFAULT 'task';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS backlog_rank integer NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tasks_story_points') THEN
        ALTER TABLE tasks ADD CONSTRAINT ck_tasks_story_points
            CHECK (story_points IS NULL OR story_points IN (0, 1, 2, 3, 5, 8, 13, 21));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tasks_item_type') THEN
        ALTER TABLE tasks ADD CONSTRAINT ck_tasks_item_type
            CHECK (item_type IN ('story', 'task', 'bug'));
    END IF;
END $$;

-- Việc cũ: xếp theo số thứ tự
UPDATE tasks SET backlog_rank = number WHERE backlog_rank IS NULL;

CREATE INDEX IF NOT EXISTS ix_tasks_project_rank ON tasks (project_id, backlog_rank);

-- Sprint: điểm cam kết lúc bắt đầu, điểm làm xong lúc kết thúc
ALTER TABLE sprints ADD COLUMN IF NOT EXISTS committed_points integer NULL;
ALTER TABLE sprints ADD COLUMN IF NOT EXISTS completed_points integer NULL;

COMMIT;

-- Không có bảng mới nên không cần GRANT thêm cho qlda_app
