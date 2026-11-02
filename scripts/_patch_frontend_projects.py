# -*- coding: utf-8 -*-
"""Thêm luong 'tao khong gian lam viec kem du an co san' vao frontend/app/du-an/page.jsx."""
import io, sys

p = 'frontend/app/du-an/page.jsx'
s = io.open(p, encoding='utf-8').read()
orig = s

def rep(old, new):
    global s
    if old not in s:
        print('MISS:', old[:100].replace('\n', ' | '))
        sys.exit(1)
    s = s.replace(old, new, 1)

# ---- state ----
rep(
"""  const [form, setForm] = useState({ name: '', code: '', description: '' });
  const [busy, setBusy] = useState(false);""",
"""  const [form, setForm] = useState({ name: '', code: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [ownedProjects, setOwnedProjects] = useState([]);
  const [picked, setPicked] = useState({});
  const [codes, setCodes] = useState({});""")

# ---- load: lay cac du an ma ban la truong ----
rep(
"""      setWorkspaces(list);
      setRows(projects);
      setWorkspaceId((current) => (list.some((ws) => ws.id === current) ? current : list[0]?.id ?? ''));""",
"""      setWorkspaces(list);
      setRows(projects);
      setWorkspaceId((current) => (list.some((ws) => ws.id === current) ? current : list[0]?.id ?? ''));

      // Cac du an ban la truong, co the dua sang khong gian moi ngay khi tao.
      const movable = projects.filter((row) => row.role === 'manager');
      setOwnedProjects(movable);
      setPicked((current) => {
        const next = {};
        for (const row of movable) if (current[row.id]) next[row.id] = true;
        return next;
      });
      setCodes((current) => {
        const next = {};
        for (const row of movable) next[row.id] = current[row.id] ?? row.code;
        return next;
      });""")

# ---- handler tao khong gian kem du an ----
rep(
"""  const createProject = async () => {""",
"""  const createWorkspaceWithProjects = async () => {
    if (!form.name.trim()) return push('Tên không gian làm việc không được để trống.', 'warn');
    const ids = Object.keys(picked);
    setBusy(true);
    try {
      await api.post('/workspaces/with-projects', {
        name: form.name.trim(),
        projectIds: ids,
        codes: Object.fromEntries(ids.map((id) => [id, (codes[id] ?? '').trim().toUpperCase()])),
      });
      setForm({ name: '', code: '', description: '' });
      setPicked({});
      setCodes({});
      setMode(null);
      push('Đã tạo không gian làm việc kèm dự án', 'ok');
      notifyWorkspacesChanged();
      load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const togglePick = (row) => {
    setPicked((current) => {
      const next = { ...current };
      if (next[row.id]) delete next[row.id];
      else next[row.id] = true;
      return next;
    });
    setCodes((current) => ({ ...current, [row.id]: current[row.id] ?? row.code }));
  };

  const createProject = async () => {""")

# ---- UI: them checkbox vao form tao khong gian ----
rep(
"""              <div className="field full">
                <label className="lbl" htmlFor="f-ws-name">Tên không gian làm việc<span className="req">*</span></label>
                <input id="f-ws-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Nhóm học tập CNPM" />
                <div className="hint">Bạn sẽ là chủ sở hữu không gian này và có thể mời người khác tham gia.</div>
              </div>
            </div>
            <div className="row g8">
              <button className="btn btn-p" disabled={busy} onClick={createWorkspace}>Tạo không gian làm việc</button>
              <button className="btn" onClick={() => setMode(null)}>Hủy</button>
            </div>""",
"""              <div className="field full">
                <label className="lbl" htmlFor="f-ws-name">Tên không gian làm việc<span className="req">*</span></label>
                <input id="f-ws-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Nhóm học tập CNPM" />
                <div className="hint">Bạn sẽ là chủ sở hữu không gian này và có thể mời người khác tham gia.</div>
              </div>
            </div>

            <div className="col g12">
              <div className="strong">Thêm dự án có sẵn vào không gian mới</div>
              <p className="hint">
                Chọn những dự án mà bạn đang là trưởng. Dự án sẽ chuyển sang không gian mới,
                kèm thành viên và toàn bộ công việc hiện có.
              </p>

              {ownedProjects.length === 0 ? (
                <p className="hint">Bạn chưa là trưởng của dự án nào nên chưa thể chuyển dự án vào.</p>
              ) : (
                <ul className="lst pick-list">
                  {ownedProjects.map((row) => (
                    <li key={row.id} className="li" style={{ '--cols': 'auto minmax(0,1fr) 150px' }}>
                      <div className="c">
                        <input
                          type="checkbox"
                          checked={Boolean(picked[row.id])}
                          onChange={() => togglePick(row)}
                          aria-label={`Chọn ${row.name}`}
                        />
                      </div>
                      <div className="c">
                        <span className="ttl ell" style={{ display: 'block' }}>{row.name}</span>
                        <span className="sub ell" style={{ display: 'block' }}>{row.code} · {row.workspaceName}</span>
                      </div>
                      <div className="c">
                        <input
                          className="input"
                          aria-label={`Mã dự án cho ${row.name}`}
                          placeholder="Mã dự án"
                          value={codes[row.id] ?? row.code}
                          disabled={!picked[row.id]}
                          onChange={(e) => setCodes({ ...codes, [row.id]: e.target.value.toUpperCase() })}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="row g8">
              <button className="btn btn-p" disabled={busy} onClick={createWorkspaceWithProjects}>
                {busy ? 'Đang tạo…' : 'Tạo không gian làm việc'}
              </button>
              <button className="btn" onClick={() => setMode(null)}>Hủy</button>
            </div>""")

io.open(p, 'w', encoding='utf-8').write(s)
print('OK, changed:', s != orig)
