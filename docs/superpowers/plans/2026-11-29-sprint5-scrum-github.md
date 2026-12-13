# Sprint 5 — Scrum & GitHub Implementation Plan

> **For agentic workers:** Executing natively end-to-end as requested by user ("Làm hết 1 lần đi rồi tôi review sau"). Track each task sequentially and run verification commands before declaring completion.

**Goal:** Deliver full Sprint 5 (Scrum backlog/sprint lifecycle, real GitHub repo connect/sync/webhook/task commit linking, strict ProjectPermissions enforcement) while fixing 8 real-user bugs and maintaining 100% backward compatibility with Sprint 1–4 E2E suites.

**Architecture:** Incremental SQL migration (`006_sprint5.sql`) + ASP.NET Core Data Protection (`SecretProtector`) for encrypted GitHub PAT/webhook secrets + controller/service enhancements in ASP.NET Core 10 + modular Next.js 16 frontend updates preserving existing design tokens.

**Tech Stack:** .NET 10, EF Core 10 / Npgsql, PostgreSQL 18, Next.js 16 App Router, React 19, PowerShell E2E scripts.

**Spec:** [`docs/superpowers/specs/2026-11-29-sprint5-scrum-github-design.md`](../specs/2026-11-29-sprint5-scrum-github-design.md)

## Global Constraints
- Preserve backward compatibility with existing Sprint 1–4 endpoints and `e2e-api-test.ps1` .. `e2e-sprint4-test.ps1` contracts.
- Never return decrypted PAT or expose secrets in general project listings (`GET /github`).
- Never transition task status automatically on webhook `push` or manual sync.
- Keep comments 1-line concise Vietnamese without decorative dividers; UI copy in natural Vietnamese.
- Preserve existing uncommitted working tree changes (`RemindersController`, `TasksController`, `ReminderService`, `003_seed_demo.sql`, `du-an/[projectId]/page.jsx`, `TaskBoard.jsx`, `constants.mjs`, `case-nhac-viec-thuc-te.ps1`), restoring `.ToUniversalTime()` cleanly in `RemindersController.cs`.

## Review Focus
1. Reconnecting a previously disconnected GitHub repo (or connecting it to a different project after disconnect) must work without violating unique constraints while blocking two concurrently active connections.
2. Auto-linking `CODE-123` on webhook/sync must match only tasks whose prefix equals the current project's `Code`, preventing false links from strings like `UTF-8` or `PR-1`.
3. `POST /api/sprints/{id}/complete` called with an empty body (legacy E2E tests) must still succeed and keep open tasks, whereas `"backlog"` / `"sprint"` must move unfinished tasks transactionally without touching `"done"` tasks.
4. `fromVnLocalISO` and `RemindersController.Set` must preserve exact `+07:00` → UTC conversion so Npgsql `timestamptz` never rejects offsets or shifts hours by +7.
5. Disabling or granting permissions in `ProjectPermissions` (for either `member` or `manager`) must reflect identically in both backend `RequirePermissionAsync` and UI `can(key)`.

---

### Task 1: Database Migration (`006_sprint5.sql`) & `SecretProtector`
- Create `database/006_sprint5.sql` (idempotent ALTERs on `github_repositories`, `github_pushes`, `task_commits`, partial unique index `ux_github_repositories_active_github_id`).
- Create `backend/Services/SecretProtector.cs` and configure `AddDataProtection()` in `backend/Program.cs`.
- Update `backend/Models/GitHub.cs`, `backend/Data/AppDbContext.cs`, `backend/DTOs/ApiDtos.cs`, and `backend/Services/AccessService.cs` (`RequireAnyPermissionAsync`, `HasAnyPermissionAsync`).
- Verify `dotnet build` compiles cleanly.

### Task 2: Scrum Lifecycle, Task CRUD, Permission Alignment & Backend Bug Fixes
- Update `backend/Controllers/SprintsController.cs` (`PATCH /sprints/{id}`, `DELETE /sprints/{id}`, enhanced `Complete` with empty-body compatibility, `POST /projects/{id}/sprints/assign-tasks`, `sprint.*` permissions, completed-sprint guard).
- Update `backend/Controllers/TasksController.cs` (`SprintId` on create/update, `ClearSprint`, `DELETE /tasks/{id}` with storage cleanup, `AttachmentCount` & `CommitCount` in `TaskDto`).
- Update `backend/Controllers/ProjectsController.cs` (`ChangeRole` `.Include(m => m.User)`, `project.update`/`rename`, `member.invite`/`remove` permissions), `PermissionsController.cs` (`member.viewPermissions`), `RemindersController.cs` (`.ToUniversalTime()`).
- Verify `dotnet build` compiles cleanly.

### Task 3: GitHub Client, Controller, Manual Sync, Webhooks & Notifications
- Update `backend/Services/GitHubClient.cs` (input URL/`owner/repo` parser, public/PAT REST verify, commit history fetch, error mapping + App mode compatibility).
- Update `backend/Services/GitHubWebhookService.cs` (fix `projectCode` check, record `PusherName`/`CommitCount`, support `SyncCommitsAsync`, `link_source`, `commitLinked` notifications).
- Update `backend/Controllers/GitHubController.cs` (`github.*` permissions, connect/disconnect/secret/rotate/sync, pushes, enriched commit listing, unlink commit `DELETE /tasks/{taskId}/commits/{commitId}`).
- Update `backend/Controllers/WebhooksController.cs` (`POST /api/webhooks/github/{projectId:guid}` + legacy `POST /api/webhooks/github`, `ping` event, per-project decrypted secret + fallback, `LastWebhookAt` update).
- Update `backend/Controllers/AdminController.cs` GitHub webhook health check.
- Verify `dotnet build --configuration Release` succeeds cleanly.

### Task 4: Frontend Bug Fixes & Sprint 5 UI
- Fix `frontend/lib/vn-datetime.mjs` (`+07:00`), `frontend/app/api/[...path]/route.js` (`.csv` proxy segments), `frontend/lib/constants.mjs` (`allowedTransitions` naming/helpers).
- Fix `frontend/components/ProjectInsights.jsx` (`repository.status === 'connected'`).
- Update `frontend/components/NotificationBell.jsx` & `frontend/app/thong-bao/page.jsx` for `commitLinked`.
- Upgrade `frontend/components/SprintPlanner.jsx` (fine-grained permissions, Edit/Delete Sprint, Complete Sprint options modal, multi-select Backlog batch assign).
- Create `frontend/components/GitHubPanel.jsx` (connect/disconnect repo, optional PAT, webhook URL + secret copy/rotate, manual sync, commits search/filter + quick link, push history).
- Update `frontend/components/TaskBoard.jsx` (`canApprove`/`canChangeStatus`, attachment & commit badges).
- Update `frontend/app/du-an/[projectId]/page.jsx` (fix Settings Save bug, `can(key)` matrix accuracy, Sprint picker in create/edit, bulk-assign bar in List view, Task delete in drawer, Commit links section in drawer, Member role dropdown, integrate `GitHubPanel`).
- Verify `npm run build` in `frontend/`.

### Task 5: Schema Apply, Docs Update & E2E / UI Verification
- Apply `database/006_sprint5.sql` (checking Postgres access/notes) and update `database/README.md` + `README.md`.
- Write and run `scripts/e2e-sprint5-test.ps1` + regression runs of `e2e-api-test.ps1`, `e2e-sprint2-test.ps1`, `e2e-sprint3-test.ps1`, `e2e-sprint4-test.ps1`.
- Verify live Next.js + API UI flow in real browser.
