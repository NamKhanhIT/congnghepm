-- =====================================================================
-- Dữ liệu mẫu cho bản demo CNPM.
--
-- Tạo 3 tài khoản chính, 1 không gian làm việc, 1 dự án, sprint,
-- công việc ở nhiều trạng thái, quyền ghi đè, thông báo, nhắc việc,
-- lời mời và minh chứng — đủ để mở app lên là thấy dữ liệu đầy đủ.
--
-- Mật khẩu chung cho cả 3 tài khoản: Demo@2026!
--   Nguyễn Nam Khánh  — namkhanh@cnpm.vn  — trưởng dự án
--   Nguyễn Sỹ Mao    — symao@cnpm.vn    — thành viên
--   Nguyễn Hữu Quyền — huuquyen@cnpm.vn  — thành viên
--
-- Script idempotent: xoá dữ liệu demo cũ trước khi nạp lại.
-- Chạy SAU 001_init.sql và 002_sprint3.sql.
-- =====================================================================

BEGIN;

-- ---------- 0. Dọn dữ liệu demo cũ ----------
-- Xoá theo thứ tự để không vi phạm ràng buộc khoá ngoại.
DELETE FROM task_attachments     WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM task_reminders       WHERE task_id   IN (SELECT id FROM tasks    WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM'));
DELETE FROM task_commits         WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM notifications        WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM project_invitations  WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM project_permissions  WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM task_status_history  WHERE task_id   IN (SELECT id FROM tasks    WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM'));
DELETE FROM tasks                WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM sprints              WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM project_members      WHERE project_id IN (SELECT id FROM projects WHERE code = 'CNPM');
DELETE FROM projects             WHERE code = 'CNPM';
DELETE FROM workspace_members    WHERE workspace_id IN (SELECT id FROM workspaces WHERE name = 'Nhóm CNPM - K19');
DELETE FROM workspaces           WHERE name = 'Nhóm CNPM - K19';
DELETE FROM user_settings        WHERE user_id IN ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');
DELETE FROM sessions             WHERE user_id IN ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');
DELETE FROM users                WHERE id IN ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');

-- ---------- 1. Ba tài khoản chính ----------
-- password_hash sinh bằng ASP.NET Identity PasswordHasher cho "Demo@2026!"
INSERT INTO users (id, email, full_name, password_hash, is_active, phone, email_verified_at, created_at, updated_at) VALUES
('11111111-1111-4111-8111-111111111111', 'namkhanh@cnpm.vn', 'Nguyễn Nam Khánh',
 'AQAAAAIAAYagAAAAEEBCrwl6jqtYnjuWJrgYx5miL+86xLK20UMj6VVbGZqnMm+FpX6PgjMxBHh3FYVKKA==',
 true, '0901000001', now(), now() - interval '120 days', now()),
('22222222-2222-4222-8222-222222222222', 'symao@cnpm.vn', 'Nguyễn Sỹ Mao',
 'AQAAAAIAAYagAAAAEEBCrwl6jqtYnjuWJrgYx5miL+86xLK20UMj6VVbGZqnMm+FpX6PgjMxBHh3FYVKKA==',
 true, '0901000002', now(), now() - interval '110 days', now()),
('33333333-3333-4333-8333-333333333333', 'huuquyen@cnpm.vn', 'Nguyễn Hữu Quyền',
 'AQAAAAIAAYagAAAAEEBCrwl6jqtYnjuWJrgYx5miL+86xLK20UMj6VVbGZqnMm+FpX6PgjMxBHh3FYVKKA==',
 true, '0901000003', now(), now() - interval '100 days', now());

-- ---------- 2. Cấu hình tài khoản ----------
INSERT INTO user_settings (user_id, notify_in_app, notify_email, notify_reminder, default_reminder_minutes, reminder_start_before_minutes, quiet_hours_start, quiet_hours_end, updated_at) VALUES
('11111111-1111-4111-8111-111111111111', true,  true,  true,  120, 240, '22:30', '07:00', now()),
('22222222-2222-4222-8222-222222222222', true,  false, true,   60, 180, '23:00', '06:30', now()),
('33333333-3333-4333-8333-333333333333', true,  false, true,   60, 120, NULL,  NULL,  now());

-- ---------- 3. Không gian làm việc ----------
INSERT INTO workspaces (id, name, created_by, created_at, updated_at) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Nhóm CNPM - K19',
 '11111111-1111-4111-8111-111111111111', now() - interval '120 days', now());

INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner',  now() - interval '120 days'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '22222222-2222-4222-8222-222222222222', 'member', now() - interval '115 days'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'member', now() - interval '110 days');

-- ---------- 4. Dự án ----------
INSERT INTO projects (id, workspace_id, code, name, description, next_task_number, created_by, created_at, updated_at) VALUES
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'CNPM',
 'Xây dựng web app quản lý dự án cho nhóm học tập',
 'Hệ thống quản lý không gian làm việc, dự án, công việc, sprint và tích hợp GitHub cho nhóm CNPM khoá 19.',
 13, '11111111-1111-4111-8111-111111111111', now() - interval '100 days', now());

INSERT INTO project_members (project_id, workspace_id, user_id, role, joined_at) VALUES
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'manager', now() - interval '100 days'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '22222222-2222-4222-8222-222222222222', 'member',  now() - interval '95 days'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'member',  now() - interval '90 days');

-- ---------- 5. Ma trận phân quyền (ghi đè cho từng thành viên) ----------
-- Mặc định theo vai trò đã có sẵn. Ở đây chỉ ghi đè vài quyền để thấy
-- rõ trạng thái "ghi đè" trong bảng phân quyền.
INSERT INTO project_permissions (project_id, user_id, permission, granted, granted_by, granted_at) VALUES
-- Nguyễn Sỹ Mao: cho phép đổi trạng thái và gán sprint (mặc định thành viên không có)
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'task.sprint',      true,  '11111111-1111-4111-8111-111111111111', now() - interval '40 days'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'project.export',  true,  '11111111-1111-4111-8111-111111111111', now() - interval '40 days'),
-- Nguyễn Hữu Quyền: không được xoá công việc, không được mời thành viên
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '33333333-3333-4333-8333-333333333333', 'task.delete',     false, '11111111-1111-4111-8111-111111111111', now() - interval '35 days'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '33333333-3333-4333-8333-333333333333', 'member.invite',   false, '11111111-1111-4111-8111-111111111111', now() - interval '35 days'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '33333333-3333-4333-8333-333333333333', 'sprint.manage',   true,  '11111111-1111-4111-8111-111111111111', now() - interval '35 days');

-- ---------- 6. Sprint ----------
INSERT INTO sprints (id, project_id, name, goal, start_date, end_date, status, created_at, updated_at) VALUES
('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Sprint 1 · Nền tảng',
 'Dựng schema dữ liệu, đăng nhập và không gian làm việc.', '2026-09-01', '2026-09-14', 'completed', now() - interval '90 days', now() - interval '75 days'),
('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Sprint 2 · Công việc và sprint',
 'Quản lý công việc, vòng đời sprint và phân công.', '2026-09-15', '2026-09-28', 'completed', now() - interval '75 days', now() - interval '60 days'),
('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Sprint 3 · Mở rộng',
 'Phân quyền chi tiết, thông báo, nhắc việc và minh chứng.', '2026-09-29', '2026-10-12', 'active', now() - interval '60 days', now()),
('cccccccc-cccc-4ccc-8ccc-ccccccccccc4', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Sprint 4 · Hoàn thiện',
 'Trải nghiệm người dùng, báo cáo và tinh chỉnh giao diện.', '2026-10-13', '2026-10-26', 'planned', now() - interval '30 days', now());

-- ---------- 7. Công việc ----------
INSERT INTO tasks (id, project_id, sprint_id, number, title, description, status, priority, assignee_id, created_by, due_at, completed_at, created_at, updated_at, version) VALUES
-- Sprint 1 (đã xong)
('dddddddd-dddd-4ddd-8ddd-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',  1, 'Thiết kế schema PostgreSQL',
 'Mô hình hoá 14 bảng gốc: users, workspaces, projects, tasks, sprints...', 'done', 'high',
 '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', '2026-09-05 17:00+07', '2026-09-04 16:20+07', now() - interval '90 days', now() - interval '88 days', 3),
('dddddddd-dddd-4ddd-8ddd-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',  2, 'Đăng nhập và phiên cookie',
 'Cookie phiên HttpOnly, CSRF token và kiểm tra Origin cho mọi request ghi.', 'done', 'high',
 '22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', '2026-09-08 17:00+07', '2026-09-07 15:10+07', now() - interval '89 days', now() - interval '87 days', 4),
('dddddddd-dddd-4ddd-8ddd-000000000003', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',  3, 'Không gian làm việc và thành viên',
 'Tạo không gian, thêm thành viên, gán vai trò chủ/member.', 'done', 'medium',
 '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '2026-09-12 17:00+07', '2026-09-11 10:45+07', now() - interval '88 days', now() - interval '85 days', 2),
-- Sprint 2 (đã xong)
('dddddddd-dddd-4ddd-8ddd-000000000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',  4, 'Bảng công việc kéo thả',
 'Chuyển trạng thái bằng kéo thả hoặc nút, có kiểm tra luồng hợp lệ.', 'done', 'high',
 '22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', '2026-09-19 17:00+07', '2026-09-18 11:30+07', now() - interval '75 days', now() - interval '73 days', 5),
('dddddddd-dddd-4ddd-8ddd-000000000005', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',  5, 'Vòng đời sprint',
 'Lập kế hoạch, bắt đầu, kết thúc sprint và theo dõi tiến độ.', 'done', 'medium',
 '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '2026-09-24 17:00+07', '2026-09-23 09:15+07', now() - interval '73 days', now() - interval '70 days', 3),
('dddddddd-dddd-4ddd-8ddd-000000000006', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',  6, 'Tích hợp webhook GitHub',
 'Nhận push, commit và liên kết commit với công việc.', 'done', 'low',
 '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', '2026-09-27 17:00+07', '2026-09-26 14:00+07', now() - interval '70 days', now() - interval '66 days', 2),
-- Sprint 3 (đang chạy)
('dddddddd-dddd-4ddd-8ddd-000000000007', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',  7, 'Ma trận phân quyền chi tiết',
 'Quyền theo vai trò kế thừa, cho phép ghi đè từng quyền cho từng thành viên.', 'done', 'high',
 '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', '2026-10-02 17:00+07', '2026-10-01 16:40+07', now() - interval '60 days', now() - interval '57 days', 6),
('dddddddd-dddd-4ddd-8ddd-000000000008', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',  8, 'Module thông báo trong ứng dụng',
 'Chuông thông báo, badge chưa đọc, deep-link mở thẳng công việc.', 'done', 'high',
 '22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', '2026-10-06 17:00+07', '2026-10-05 10:05+07', now() - interval '57 days', now() - interval '54 days', 4),
('dddddddd-dddd-4ddd-8ddd-000000000009', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',  9, 'Nhắc việc liên tục',
 'Tiến trình nền quét mỗi phút, sinh thông báo theo chu kỳ và tôn trọng giờ im lặng.', 'done', 'high',
 '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '2026-10-09 17:00+07', '2026-10-08 15:25+07', now() - interval '54 days', now() - interval '51 days', 5),
('dddddddd-dddd-4ddd-8ddd-000000000010','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 10, 'Minh chứng hoàn thành',
 'Upload ảnh/tệp kèm công việc; bắt buộc có minh chứng khi chuyển sang chờ duyệt.', 'review', 'high',
 '22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', (now() + interval '2 days')::timestamptz, NULL, now() - interval '51 days', now() - interval '2 days', 3),
('dddddddd-dddd-4ddd-8ddd-000000000011','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 11, 'Mời thành viên bằng email',
 'Gõ email hoặc tên đăng nhập, gửi lời mời qua module thông báo, người được mời phản hồi ở trang cá nhân.', 'doing', 'medium',
 '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', (now() + interval '3 days')::timestamptz, NULL, now() - interval '45 days', now() - interval '1 day', 2),
('dddddddd-dddd-4ddd-8ddd-000000000012','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 12, 'Trang cá nhân và cấu hình tài khoản',
 'Đổi avatar, số điện thoại, xác thực email và cấu hình nhắc việc, giờ im lặng.', 'doing', 'medium',
 '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', (now() + interval '5 days')::timestamptz, NULL, now() - interval '40 days', now() - interval '4 hours', 4),
-- Sprint 4 (mới lập kế hoạch)
('dddddddd-dddd-4ddd-8ddd-000000000013','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4', 13, 'Báo cáo tiến độ dự án',
 'Xuất báo cáo tiến độ theo sprint và thành viên ra tệp.', 'todo', 'low',
 '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', (now() + interval '12 days')::timestamptz, NULL, now() - interval '5 days', now() - interval '5 days', 1);

-- ---------- 8. Lịch sử trạng thái ----------
INSERT INTO task_status_history (task_id, changed_by, old_status, new_status, changed_at) VALUES
('dddddddd-dddd-4ddd-8ddd-000000000007',  '11111111-1111-4111-8111-111111111111', 'todo',   'doing',  now() - interval '60 days'),
('dddddddd-dddd-4ddd-8ddd-000000000007',  '11111111-1111-4111-8111-111111111111', 'doing',  'review', now() - interval '58 days'),
('dddddddd-dddd-4ddd-8ddd-000000000007',  '11111111-1111-4111-8111-111111111111', 'review', 'done',   now() - interval '57 days'),
('dddddddd-dddd-4ddd-8ddd-000000000008',  '22222222-2222-4222-8222-222222222222', 'todo',   'doing',  now() - interval '57 days'),
('dddddddd-dddd-4ddd-8ddd-000000000008',  '11111111-1111-4111-8111-111111111111', 'doing',  'review', now() - interval '55 days'),
('dddddddd-dddd-4ddd-8ddd-000000000008',  '11111111-1111-4111-8111-111111111111', 'review', 'done',   now() - interval '54 days'),
('dddddddd-dddd-4ddd-8ddd-000000000009',  '33333333-3333-4333-8333-333333333333', 'todo',   'doing',  now() - interval '54 days'),
('dddddddd-dddd-4ddd-8ddd-000000000009',  '11111111-1111-4111-8111-111111111111', 'doing',  'review', now() - interval '52 days'),
('dddddddd-dddd-4ddd-8ddd-000000000009',  '11111111-1111-4111-8111-111111111111', 'review', 'done',   now() - interval '51 days'),
('dddddddd-dddd-4ddd-8ddd-000000000010', '22222222-2222-4222-8222-222222222222', 'todo',   'doing',  now() - interval '20 days'),
('dddddddd-dddd-4ddd-8ddd-000000000010', '22222222-2222-4222-8222-222222222222', 'doing',  'review', now() - interval '2 days'),
('dddddddd-dddd-4ddd-8ddd-000000000011', '33333333-3333-4333-8333-333333333333', 'todo',   'doing',  now() - interval '10 days'),
('dddddddd-dddd-4ddd-8ddd-000000000012', '11111111-1111-4111-8111-111111111111', 'todo',   'doing',  now() - interval '12 days');

-- ---------- 9. Nhắc việc liên tục ----------
INSERT INTO task_reminders (task_id, user_id, enabled, interval_minutes, start_at, last_slot, created_at, updated_at) VALUES
('dddddddd-dddd-4ddd-8ddd-000000000011', '33333333-3333-4333-8333-333333333333', true,  60, now() - interval '1 day',  -1, now() - interval '10 days', now()),
('dddddddd-dddd-4ddd-8ddd-000000000012', '11111111-1111-4111-8111-111111111111', true, 120, now() - interval '2 hours',-1, now() - interval '12 days', now()),
('dddddddd-dddd-4ddd-8ddd-000000000010', '22222222-2222-4222-8222-222222222222', true,  30, now() - interval '5 hours',-1, now() - interval '20 days', now()),
('dddddddd-dddd-4ddd-8ddd-000000000013', '33333333-3333-4333-8333-333333333333', true, 240, NULL,               -1, now() - interval '5 days',  now());

-- ---------- 10. Thông báo ----------
INSERT INTO notifications (user_id, kind, title, body, target_kind, target_id, project_id, actor_id, is_read, read_at, created_at) VALUES
-- Giao việc
('22222222-2222-4222-8222-222222222222', 'taskAssigned', 'Công việc mới: Minh chứng hoàn thành',
 'Bạn được giao công việc “Minh chứng hoàn thành” trong dự án Xây dựng web app quản lý dự án cho nhóm học tập (mã CNPM-10).',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', false, NULL, now() - interval '20 days'),
('33333333-3333-4333-8333-333333333333', 'taskAssigned', 'Công việc mới: Mời thành viên bằng email',
 'Bạn được giao công việc “Mời thành viên bằng email” trong dự án Xây dựng web app quản lý dự án cho nhóm học tập (mã CNPM-11).',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000011', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', false, NULL, now() - interval '10 days'),
('11111111-1111-4111-8111-111111111111', 'taskAssigned', 'Công việc mới: Trang cá nhân và cấu hình tài khoản',
 'Bạn được giao công việc “Trang cá nhân và cấu hình tài khoản” trong dự án Xây dựng web app quản lý dự án cho nhóm học tập (mã CNPM-12).',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000012', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', true, now() - interval '11 days', now() - interval '12 days'),
-- Đổi trạng thái
('22222222-2222-4222-8222-222222222222', 'taskStatus', 'CNPM-10 · Chờ duyệt',
 'Công việc “Minh chứng hoàn thành” chuyển từ Đang làm sang Chờ duyệt.',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', false, NULL, now() - interval '2 days'),
('33333333-3333-4333-8333-333333333333', 'taskStatus', 'CNPM-10 · Chờ duyệt',
 'Công việc “Minh chứng hoàn thành” chuyển từ Đang làm sang Chờ duyệt.',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', false, NULL, now() - interval '2 days'),
('11111111-1111-4111-8111-111111111111', 'taskStatus', 'CNPM-11 · Đang làm',
 'Công việc “Mời thành viên bằng email” chuyển từ Chưa làm sang Đang làm.',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000011', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '33333333-3333-4333-8333-333333333333', true, now() - interval '9 days', now() - interval '10 days'),
('11111111-1111-4111-8111-111111111111', 'taskStatus', 'CNPM-12 · Đang làm',
 'Công việc “Trang cá nhân và cấu hình tài khoản” chuyển từ Chưa làm sang Đang làm.',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000012', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', true, now() - interval '11 days', now() - interval '12 days'),
-- Nhắc việc
('33333333-3333-4333-8333-333333333333', 'taskReminder', 'Nhắc việc: Mời thành viên bằng email',
 'Hạn chót: ' || to_char((now() + interval '3 days'), 'DD/MM/YYYY HH24:MI') || ' (giờ Việt Nam).',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000011', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL, false, NULL, now() - interval '3 hours'),
('11111111-1111-4111-8111-111111111111', 'taskReminder', 'Nhắc việc: Trang cá nhân và cấu hình tài khoản',
 'Hạn chót: ' || to_char((now() + interval '5 days'), 'DD/MM/YYYY HH24:MI') || ' (giờ Việt Nam).',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000012', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL, false, NULL, now() - interval '90 minutes'),
('22222222-2222-4222-8222-222222222222', 'taskReminder', 'Nhắc việc: Minh chứng hoàn thành',
 'Hạn chót: ' || to_char((now() + interval '2 days'), 'DD/MM/YYYY HH24:MI') || ' (giờ Việt Nam).',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL, false, NULL, now() - interval '25 minutes'),
-- Người được giao nhận thông báo trực tiếp
('22222222-2222-4222-8222-222222222222', 'taskAssigned', 'Công việc được giao: Trang cá nhân và cấu hình tài khoản',
 'Bạn được giao công việc “Trang cá nhân và cấu hình tài khoản”.',
 'task', 'dddddddd-dddd-4ddd-8ddd-000000000012', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', true, now() - interval '11 days', now() - interval '11 days'),
-- Thông báo dự án
('33333333-3333-4333-8333-333333333333', 'projectUpdated', 'Dự án CNPM đã được cập nhật',
 'Nguyễn Nam Khánh đã cập nhật mô tả và tiến độ dự án.',
 'project', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', false, NULL, now() - interval '6 hours'),
('22222222-2222-4222-8222-222222222222', 'projectUpdated', 'Dự án CNPM đã được cập nhật',
 'Nguyễn Nam Khánh đã cập nhật mô tả và tiến độ dự án.',
 'project', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', false, NULL, now() - interval '6 hours');

-- ---------- 11. Lời mời dự án ----------
-- token_hash = sha256("demo-token-quyen") = 304043e7...37e1
-- Người được mời phản hồi trong trang cá nhân.
INSERT INTO project_invitations (id, project_id, email, role, token_hash, status, invited_by, created_at, expires_at, responded_at, responded_by) VALUES
('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'huuquyen@cnpm.vn', 'member',
 '304043e7b52561057693c324abdbc1f6fde0f35c9959c7f66c423b61a1bb37e1', 'accepted', '11111111-1111-4111-8111-111111111111',
 now() - interval '92 days', now() - interval '85 days', now() - interval '90 days', '33333333-3333-4333-8333-333333333333');

-- ---------- 12. Minh chứng hoàn thành ----------
INSERT INTO task_attachments (id, task_id, project_id, file_name, content_type, size_bytes, storage_path, kind, url, note, uploaded_by, created_at) VALUES
('ffffffff-ffff-4fff-8fff-fffffffffff1', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
 'anh-minh-chung-hoan-thanh.png', 'image/png', 184320, 'demo/cnpm/CNPM-10/anh-minh-chung-hoan-thanh.png', 'image', '/api/attachments/ffffffff-ffff-4fff-8fff-fffffffffff1',
 'Ảnh chụp màn hình sau khi tải lên minh chứng.', '22222222-2222-4222-8222-222222222222', now() - interval '3 days'),
('ffffffff-ffff-4fff-8fff-fffffffffff2', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
 'bieu-do-tien-do-sprint.pdf', 'application/pdf', 524288, 'demo/cnpm/CNPM-10/bieu-do-tien-do-sprint.pdf', 'file', '/api/attachments/ffffffff-ffff-4fff-8fff-fffffffffff2',
 'Biểu đồ tiến độ sprint 3.', '22222222-2222-4222-8222-222222222222', now() - interval '2 days'),
('ffffffff-ffff-4fff-8fff-fffffffffff3', 'dddddddd-dddd-4ddd-8ddd-000000000011', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
 'luu-do-moi-luoi-mo.png', 'image/png', 96256, 'demo/cnpm/CNPM-11/luu-do-moi-luoi-mo.png', 'image', '/api/attachments/ffffffff-ffff-4fff-8fff-fffffffffff3',
 'Luồng gửi lời mời trong module thông báo.', '33333333-3333-4333-8333-333333333333', now() - interval '1 day');

COMMIT;






