# -*- coding: utf-8 -*-
"""Patch frontend/app/du-an/[projectId]/page.jsx cho Sprint 3."""
import io, sys

p = 'frontend/app/du-an/[projectId]/page.jsx'
s = io.open(p, encoding='utf-8').read()
orig = s

def rep(old, new, count=1):
    global s
    if old not in s:
        print('MISS:', old[:90].replace('\n', ' | '))
        sys.exit(1)
    s = s.replace(old, new, count)

# ---- 1. imports ----
rep(
"""import TaskBoard from '../../../components/TaskBoard.jsx';""",
"""import TaskBoard from '../../../components/TaskBoard.jsx';
import PermissionMatrix from '../../../components/PermissionMatrix.jsx';
import EvidencePanel from '../../../components/EvidencePanel.jsx';
import ReminderPanel from '../../../components/ReminderPanel.jsx';
import InviteMemberModal, { InvitationList } from '../../../components/InviteMemberModal.jsx';""")

# ---- 2. views ----
rep(
"""  { value: 'members', label: 'Thành viên', icon: 'users' },
  { value: 'github', label: 'GitHub', icon: 'link' },
];""",
"""  { value: 'members', label: 'Thành viên', icon: 'users' },
  { value: 'permissions', label: 'Phân quyền', icon: 'shield' },
  { value: 'github', label: 'GitHub', icon: 'link' },
];""")

# ---- 3. state ----
rep(
"""  const [memberPick, setMemberPick] = useState('');
  const [memberRole, setMemberRole] = useState('member');""",
"""  const [showInvite, setShowInvite] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [editProject, setEditProject] = useState(null);
  const [deleteCode, setDeleteCode] = useState('');
  const [transfer, setTransfer] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);""")

# ---- 4. load: them quyen, loi moi, khong gian ----
rep(
"""      setProject(projectDto);
      setMembers(memberRows);
      setTasks(taskRows.items);
      setSprints(sprintRows);""",
"""      setProject(projectDto);
      setMembers(memberRows);
      setTasks(taskRows.items);
      setSprints(sprintRows);

      // Danh sách không gian để chuyển dự án sang nơi khác.
      try {
        const wsRows = await api.get('/workspaces');
        setWorkspaces(Array.isArray(wsRows) ? wsRows : []);
      } catch {
        setWorkspaces([]);
      }""")

# ---- 5. mo task tu deep link ?task= ----
rep(
"""  const openTask = tasks.find((item) => item.id === openTaskId) ?? null;""",
"""  const openTask = tasks.find((item) => item.id === openTaskId) ?? null;

  // Mở công việc theo tham số ?task= trong URL (thông báo bấm vào sẽ tới đây).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('task');
    if (wanted) setOpenTaskId(wanted);
  }, []);""")

# ---- 6. cac handler ----
rep(
"""  const addMember = async () => {
    if (!memberPick) return push('Hãy chọn người dùng cần thêm.', 'warn');
    try {
      await api.post(`/projects/${projectId}/members`, { userId: memberPick, role: memberRole });
      push('Đã thêm thành viên', 'ok');
      setMemberPick('');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };""",
"""  const inviteMember = async (invitation) => {
    push(`Đã gửi lời mời tới ${invitation.email}. Người được mời sẽ thấy trong thông báo.`, 'ok');
    setShowInvite(false);
    load();
  };

  const saveProject = async () => {
    if (!editProject) return;
    if (!editProject.name.trim()) return push('Tên dự án không được để trống.', 'warn');
    try {
      const updated = await api.patch(`/projects/${projectId}`, {
        name: editProject.name.trim(),
        description: editProject.description.trim(),
      });
      setProject(updated);
      setEditProject(null);
      push('Đã cập nhật dự án', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const deleteProject = async () => {
    if (!project) return;
    try {
      await api.delete(`/projects/${projectId}`, { confirmCode: deleteCode.trim() });
      push('Đã xoá dự án', 'ok');
      router.push('/du-an');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const transferProject = async () => {
    if (!transfer) return;
    try {
      await api.post(`/projects/${projectId}/transfer`, {
        workspaceId: transfer.workspaceId,
        code: transfer.code.trim().toUpperCase(),
      });
      push('Đã chuyển dự án sang không gian mới', 'ok');
      setTransfer(null);
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };""")

# ---- 7. them nut dieu huong tren dau trang du an ----
rep(
"""        <div className="pact">
          <span className={`badge ${canManage ? 'b-info' : 'b-neu'}`}>{canManage ? 'Trưởng dự án' : 'Thành viên'}</span>
          <button className="btn btn-p" onClick={() => setShowCreate((value) => !value)}>
            <Icon name="plus" size="sm" /> Công việc mới
          </button>
        </div>""",
"""        <div className="pact">
          <span className={`badge ${canManage ? 'b-info' : 'b-neu'}`}>{canManage ? 'Trưởng dự án' : 'Thành viên'}</span>
          {canManage ? (
            <button className="btn" onClick={() => setShowSettings((value) => !value)}>
              <Icon name="settings" size="sm" /> Tuỳ biến dự án
            </button>
          ) : null}
          <button className="btn btn-p" onClick={() => setShowCreate((value) => !value)}>
            <Icon name="plus" size="sm" /> Công việc mới
          </button>
        </div>""")

# ---- 8. khoi cau hinh du an ----
rep(
"""      {showCreate ? (
        <section className="card">""",
"""      {showSettings && canManage ? (
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="settings" /> Tuỳ biến dự án</div></div>
          <div className="card-b col g16">
            <div className="fgrid">
              <div className="field">
                <label className="lbl" htmlFor="pr-name">Tên dự án<span className="req">*</span></label>
                <input
                  id="pr-name"
                  className="input"
                  value={editProject?.name ?? project.name}
                  onChange={(event) => setEditProject({
                    name: event.target.value,
                    description: editProject?.description ?? project.description ?? '',
                  })}
                />
              </div>
              <div className="field">
                <label className="lbl" htmlFor="pr-code">Mã dự án</label>
                <input id="pr-code" className="input" value={project.code} disabled />
                <div className="hint">Mã dự án dùng để nhận diện, không thể đổi tại đây.</div>
              </div>
              <div className="field full">
                <label className="lbl" htmlFor="pr-desc">Mô tả</label>
                <textarea
                  id="pr-desc"
                  className="textarea"
                  value={editProject?.description ?? project.description ?? ''}
                  onChange={(event) => setEditProject({
                    name: editProject?.name ?? project.name,
                    description: event.target.value,
                  })}
                />
              </div>
            </div>
            <div className="row g8 wrap">
              <button
                className="btn btn-p"
                onClick={() => {
                  setEditProject({ name: project.name, description: project.description ?? '' });
                  saveProject();
                }}
              >
                <Icon name="check" size="sm" /> Lưu thay đổi
              </button>
              <button className="btn" onClick={() => setShowSettings(false)}>Đóng</button>
            </div>

            <hr className="sep" />

            <div className="col g12">
              <div className="strong">Chuyển dự án sang không gian khác</div>
              <p className="hint">
                Thành viên không thuộc không gian đích sẽ bị gỡ khỏi dự án và được thông báo.
              </p>
              <div className="row g8 wrap">
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  aria-label="Không gian đích"
                  value={transfer?.workspaceId ?? ''}
                  onChange={(event) => setTransfer({
                    workspaceId: event.target.value,
                    code: transfer?.code ?? project.code,
                  })}
                >
                  <option value="">— Chọn không gian —</option>
                  {workspaces
                    .filter((ws) => ws.id !== project.workspaceId)
                    .map((ws) => <option key={ws.id} value={ws.id}>{ws.name}</option>)}
                </select>
                <input
                  className="input"
                  style={{ width: 140 }}
                  aria-label="Mã dự án trong không gian mới"
                  placeholder="Mã dự án mới"
                  value={transfer?.code ?? project.code}
                  onChange={(event) => setTransfer({
                    workspaceId: transfer?.workspaceId ?? '',
                    code: event.target.value,
                  })}
                />
                <button className="btn" disabled={!transfer?.workspaceId} onClick={transferProject}>
                  <Icon name="swap" size="sm" /> Chuyển dự án
                </button>
              </div>
            </div>

            <hr className="sep" />

            <div className="col g12">
              <div className="strong t-bad">Xoá dự án</div>
              <p className="hint">
                Xoá dự án sẽ mất toàn bộ công việc, sprint, minh chứng và lịch sử. Nhập đúng mã dự án
                <span className="mono strong"> {project.code} </span>
                để xác nhận.
              </p>
              <div className="row g8 wrap">
                <input
                  className="input"
                  style={{ width: 180 }}
                  aria-label="Mã xác nhận xoá dự án"
                  placeholder={project.code}
                  value={deleteCode}
                  onChange={(event) => setDeleteCode(event.target.value)}
                />
                <button className="btn btn-d" disabled={deleteCode.trim().toUpperCase() !== project.code} onClick={deleteProject}>
                  <Icon name="trash" size="sm" /> Xoá dự án
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {showCreate ? (
        <section className="card">""")

# ---- 9. tab phan quyen ----
rep(
"""      {view === 'github' ? (""",
"""      {view === 'permissions' ? (
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="shield" /> Phân quyền thành viên</div></div>
          <div className="card-b">
            <PermissionMatrix projectId={projectId} canManage={canManage} />
          </div>
        </section>
      ) : null}

      {view === 'github' ? (""")

# ---- 10. thanh vien: thay bang loi moi ----
rep(
"""          {canManage ? (
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="user-plus" /> Thêm thành viên</div></div>
              <div className="card-b col g12">
                <p className="hint">Chỉ thêm được người đã thuộc không gian làm việc chứa dự án này.</p>
                <div className="field">
                  <label className="lbl" htmlFor="m-user">Người dùng</label>
                  <select id="m-user" className="select" value={memberPick} onChange={(e) => setMemberPick(e.target.value)}>
                    <option value="">— Chọn —</option>
                    {candidates.map((row) => (
                      <option key={row.userId} value={row.userId}>{row.fullName} ({row.email})</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="m-role">Vai trò</label>
                  <select id="m-role" className="select" value={memberRole} onChange={(e) => setMemberRole(e.target.value)}>
                    {PROJECT_ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                  </select>
                </div>
                <div><button className="btn btn-p" onClick={addMember}>Thêm vào dự án</button></div>
              </div>
            </section>
          ) : null}""",
"""          {canManage ? (
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="user-plus" /> Mời thành viên</div></div>
              <div className="card-b col g12">
                <p className="hint">
                  Nhập email hoặc tên đăng nhập của người cần mời. Lời mời được gửi qua module thông báo
                  và người được mời chấp nhận trong trang cá nhân.
                </p>
                <div><button className="btn btn-p" onClick={() => setShowInvite(true)}>
                  <Icon name="send" size="sm" /> Gửi lời mời
                </button></div>
              </div>
            </section>
          ) : null}

          {canManage ? (
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="mail" /> Lời mời đã gửi</div></div>
              <div className="card-b">
                <InvitationList projectId={projectId} onChanged={load} />
              </div>
            </section>
          ) : null}""")

# ---- 11. drawer: minh chung + nha ----
rep(
"""              <div className="col g8">
                <div className="lbl">Lịch sử trạng thái</div>""",
"""              <hr className="sep" />

              <EvidencePanel
                taskId={openTask.id}
                canUpload={openTask.status !== 'done' && canUploadEvidence}
                canDelete={canManage}
                onChanged={load}
              />

              <hr className="sep" />

              <ReminderPanel taskId={openTask.id} disabled={openTask.status === 'done'} />

              <hr className="sep" />

              <div className="col g8">
                <div className="lbl">Lịch sử trạng thái</div>""")

# ---- 12. modal loi moi ----
rep(
"""      {openTask ? (""",
"""      {showInvite ? (
        <InviteMemberModal
          projectId={projectId}
          onClose={() => setShowInvite(false)}
          onSent={inviteMember}
        />
      ) : null}

      {openTask ? (""")

# ---- 13. quyen upload minh chung ----
rep(
"""  const canManage = project?.role === 'manager';""",
"""  const canManage = project?.role === 'manager';

  // Minh chứng: mọi thành viên đều đính kèm được, trừ trưởng thì xoá được.
  const canUploadEvidence = project?.role === 'manager' || project?.role === 'member';""")

io.open(p, 'w', encoding='utf-8').write(s)
print('OK, changed:', s != orig)
