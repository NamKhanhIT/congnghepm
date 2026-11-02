BEGIN;

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(254) NOT NULL CHECK (length(trim(email)) > 0),
    full_name varchar(120) NOT NULL CHECK (length(trim(full_name)) > 0),
    password_hash text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_users_email ON users (lower(trim(email)));

CREATE TABLE sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id),
    token_hash char(64) NOT NULL UNIQUE,
    csrf_hash char(64) NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);
CREATE INDEX ix_sessions_user_id ON sessions(user_id);

CREATE TABLE workspaces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
    created_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
    workspace_id uuid NOT NULL REFERENCES workspaces(id),
    user_id uuid NOT NULL REFERENCES users(id),
    role varchar(20) NOT NULL CHECK (role IN ('owner', 'member')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX ix_workspace_members_user_id ON workspace_members(user_id);

CREATE TABLE projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL REFERENCES workspaces(id),
    code varchar(10) NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9]{1,9}$'),
    name varchar(150) NOT NULL CHECK (length(trim(name)) > 0),
    description text NOT NULL DEFAULT '',
    next_task_number integer NOT NULL DEFAULT 1 CHECK (next_task_number > 0),
    created_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, code),
    UNIQUE (id, workspace_id)
);

CREATE TABLE project_members (
    project_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role varchar(20) NOT NULL CHECK (role IN ('manager', 'member')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, user_id),
    -- Hai khoá ngoại composite dưới đây tạo thành vòng khi chuyển dự án sang
    -- không gian khác. Khai báo DEFERRABLE để có thể hoãn kiểm tra tới cuối transaction.
    FOREIGN KEY (project_id, workspace_id) REFERENCES projects(id, workspace_id) DEFERRABLE INITIALLY IMMEDIATE,
    FOREIGN KEY (workspace_id, user_id) REFERENCES workspace_members(workspace_id, user_id) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX ix_project_members_user_id ON project_members(user_id);

CREATE TABLE sprints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects(id),
    name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
    goal text NOT NULL DEFAULT '',
    start_date date NOT NULL,
    end_date date NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'completed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date),
    UNIQUE (id, project_id)
);
CREATE UNIQUE INDEX ux_sprints_one_active ON sprints(project_id) WHERE status = 'active';
CREATE INDEX ix_sprints_project_id ON sprints(project_id);

CREATE TABLE tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects(id),
    sprint_id uuid,
    number integer NOT NULL CHECK (number > 0),
    title varchar(200) NOT NULL CHECK (length(trim(title)) > 0),
    description text NOT NULL DEFAULT '',
    status varchar(20) NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'review', 'done')),
    priority varchar(10) NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    assignee_id uuid,
    created_by uuid NOT NULL REFERENCES users(id),
    due_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    UNIQUE (project_id, number),
    UNIQUE (id, project_id),
    FOREIGN KEY (sprint_id, project_id) REFERENCES sprints(id, project_id),
    FOREIGN KEY (project_id, assignee_id) REFERENCES project_members(project_id, user_id)
);
CREATE INDEX ix_tasks_project_status ON tasks(project_id, status);
CREATE INDEX ix_tasks_sprint_id ON tasks(sprint_id);
CREATE INDEX ix_tasks_assignee_id ON tasks(assignee_id);

CREATE TABLE task_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks(id),
    changed_by uuid NOT NULL REFERENCES users(id),
    old_status varchar(20) NOT NULL CHECK (old_status IN ('todo', 'doing', 'review', 'done')),
    new_status varchar(20) NOT NULL CHECK (new_status IN ('todo', 'doing', 'review', 'done')),
    changed_at timestamptz NOT NULL DEFAULT now(),
    CHECK (old_status <> new_status)
);
CREATE INDEX ix_task_history_task_time ON task_status_history(task_id, changed_at DESC);

CREATE TABLE github_repositories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL UNIQUE REFERENCES projects(id),
    installation_id bigint NOT NULL CHECK (installation_id > 0),
    github_repository_id bigint NOT NULL UNIQUE CHECK (github_repository_id > 0),
    full_name varchar(250) NOT NULL,
    html_url text NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected')),
    connected_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, project_id)
);

CREATE TABLE github_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id varchar(100) NOT NULL UNIQUE,
    repository_id uuid NOT NULL REFERENCES github_repositories(id),
    event_type varchar(40) NOT NULL,
    processed_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, repository_id)
);

CREATE TABLE github_commits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    repository_id uuid NOT NULL,
    project_id uuid NOT NULL,
    sha varchar(40) NOT NULL CHECK (sha ~ '^[0-9a-f]{40}$'),
    message text NOT NULL,
    author_name varchar(200),
    committed_at timestamptz NOT NULL,
    html_url text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (repository_id, project_id) REFERENCES github_repositories(id, project_id),
    UNIQUE (repository_id, sha),
    UNIQUE (id, project_id)
);
CREATE INDEX ix_github_commits_project_time ON github_commits(project_id, committed_at DESC);

CREATE TABLE github_pushes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id uuid NOT NULL UNIQUE,
    repository_id uuid NOT NULL REFERENCES github_repositories(id),
    branch varchar(255) NOT NULL,
    before_sha varchar(40) NOT NULL,
    after_sha varchar(40) NOT NULL,
    is_forced boolean NOT NULL DEFAULT false,
    is_deleted boolean NOT NULL DEFAULT false,
    received_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (delivery_id, repository_id) REFERENCES github_deliveries(id, repository_id)
);

CREATE TABLE task_commits (
    task_id uuid NOT NULL,
    commit_id uuid NOT NULL,
    project_id uuid NOT NULL,
    linked_by uuid REFERENCES users(id),
    linked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (task_id, commit_id),
    FOREIGN KEY (task_id, project_id) REFERENCES tasks(id, project_id),
    FOREIGN KEY (commit_id, project_id) REFERENCES github_commits(id, project_id)
);
CREATE INDEX ix_task_commits_commit_id ON task_commits(commit_id);

COMMIT;
