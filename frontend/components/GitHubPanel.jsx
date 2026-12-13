'use client';

// Tab GitHub: kết nối repository, webhook secret, đồng bộ commit và lịch sử push
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { useToast } from './ToastProvider.jsx';
import { formatDateTime } from '../lib/constants.mjs';

export default function GitHubPanel({
  projectId,
  projectCode,
  repository,
  tasks,
  perms,
  onRepositoryChanged,
  onOpenTask,
}) {
  const { push } = useToast();
  const canConnect = Boolean(perms?.connect);
  const canLinkCommit = Boolean(perms?.linkCommit);

  const [repoInput, setRepoInput] = useState(repository?.fullName ?? '');
  const [accessToken, setAccessToken] = useState('');
  const [showPatInput, setShowPatInput] = useState(false);
  const [clearPat, setClearPat] = useState(false);
  const [editingRepo, setEditingRepo] = useState(false);
  const [connectError, setConnectError] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncBranch, setSyncBranch] = useState(repository?.defaultBranch ?? 'main');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const [secretInfo, setSecretInfo] = useState(null);
  const [showSecret, setShowSecret] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);

  const [commits, setCommits] = useState([]);
  const [pushes, setPushes] = useState([]);
  const [unlinkedOnly, setUnlinkedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loadingCommits, setLoadingCommits] = useState(false);
  const [subTab, setSubTab] = useState('commits');

  useEffect(() => {
    setRepoInput(repository?.fullName ?? '');
    setSyncBranch(repository?.defaultBranch ?? 'main');
  }, [repository?.fullName, repository?.defaultBranch]);

  const loadCommits = useCallback(async () => {
    setLoadingCommits(true);
    try {
      const qs = new URLSearchParams();
      if (unlinkedOnly) qs.set('unlinked', 'true');
      if (search.trim()) qs.set('q', search.trim());
      const [cRows, pRows] = await Promise.all([
        api.get(`/projects/${projectId}/github/commits?${qs.toString()}`),
        api.get(`/projects/${projectId}/github/pushes`),
      ]);
      setCommits(Array.isArray(cRows) ? cRows : []);
      setPushes(Array.isArray(pRows) ? pRows : []);
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setLoadingCommits(false);
    }
  }, [projectId, unlinkedOnly, search, push]);

  useEffect(() => {
    loadCommits();
  }, [loadCommits]);

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      push(`Đã sao chép ${label}`, 'ok');
    } catch {
      push(`Không tự sao chép được ${label}`, 'warn');
    }
  };

  const connectRepo = async (e) => {
    e.preventDefault();
    setConnectError('');
    if (!repoInput.trim()) {
      setConnectError('Hãy nhập owner/repo hoặc URL GitHub.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post(`/projects/${projectId}/github`, {
        repo: repoInput.trim(),
        accessToken: accessToken.trim() || null,
        clearAccessToken: clearPat,
      });
      setAccessToken('');
      setClearPat(false);
      setEditingRepo(false);
      if (res?.webhookSecret) {
        setSecretInfo({ webhookUrl: res.repository?.webhookUrl, webhookSecret: res.webhookSecret, usingGlobalFallback: false });
        setShowSecret(true);
      }
      push(`Đã kết nối ${res?.repository?.fullName ?? repoInput.trim()}`, 'ok');
      await onRepositoryChanged?.();
      loadCommits();
    } catch (error) {
      setConnectError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const disconnectRepo = async () => {
    setBusy(true);
    try {
      await api.delete(`/projects/${projectId}/github`);
      setConfirmDisconnect(false);
      setSecretInfo(null);
      setShowSecret(false);
      push('Đã ngắt kết nối repository (lịch sử commit vẫn được giữ lại).', 'ok');
      await onRepositoryChanged?.();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const syncCommits = async () => {
    setSyncing(true);
    try {
      const res = await api.post(`/projects/${projectId}/github/sync`, {
        branch: syncBranch.trim() || null,
      });
      push(
        `Đã đồng bộ nhánh ${res.branch}: +${res.commitsAdded} commit mới, gắn tự động ${res.linksCreated} liên kết.`,
        'ok',
      );
      await onRepositoryChanged?.();
      await loadCommits();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setSyncing(false);
    }
  };

  const revealSecret = async () => {
    if (showSecret && secretInfo) {
      setShowSecret(false);
      return;
    }
    try {
      const data = await api.get(`/projects/${projectId}/github/secret`);
      setSecretInfo(data);
      setShowSecret(true);
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const rotateSecret = async () => {
    try {
      const data = await api.post(`/projects/${projectId}/github/rotate-secret`, {});
      setSecretInfo(data);
      setShowSecret(true);
      setConfirmRotate(false);
      push('Đã tạo Webhook Secret mới. Hãy cập nhật lại secret này trong GitHub.', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const linkCommit = async (taskId, commitId) => {
    try {
      await api.post(`/tasks/${taskId}/commits`, { commitId });
      push('Đã liên kết commit với công việc', 'ok');
      await onRepositoryChanged?.();
      await loadCommits();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const isConnected = repository?.status === 'connected';

  return (
    <div className="col g16">
      <section className="card">
        <div className="card-h">
          <div className="card-t"><Icon name="github" /> Repository GitHub</div>
          {repository ? (
            <span className={`badge ${isConnected ? 'b-ok' : 'b-neu'}`}>
              {isConnected ? 'Đã kết nối' : 'Đã ngắt kết nối'}
            </span>
          ) : null}
        </div>

        <div className="card-b col g16">
          {isConnected && !editingRepo ? (
            <>
              <div className="row-b wrap g12">
                <div className="col g4">
                  <div className="row g8 wrap">
                    <a className="strong" href={repository.htmlUrl} target="_blank" rel="noreferrer noopener">
                      {repository.fullName} <Icon name="external" size="sm" />
                    </a>
                    <span className="badge b-info"><Icon name="git-branch" size="sm" /> {repository.defaultBranch || 'main'}</span>
                    {repository.hasAccessToken ? <span className="badge b-neu"><Icon name="lock-key" size="sm" /> Có PAT</span> : null}
                  </div>
                  <div className="small muted">
                    {repository.totalCommits ?? 0} commit đã lưu · {repository.linkedCommits ?? 0} commit đã gắn task
                    {repository.lastSyncedAt ? ` · Đồng bộ cuối ${formatDateTime(repository.lastSyncedAt)}` : ''}
                    {repository.lastWebhookAt ? ` · Webhook cuối ${formatDateTime(repository.lastWebhookAt)}` : ''}
                  </div>
                </div>

                {canConnect ? (
                  <div className="row g8 wrap">
                    <input
                      className="input"
                      style={{ width: 150 }}
                      value={syncBranch}
                      onChange={(e) => setSyncBranch(e.target.value)}
                      aria-label="Nhánh cần đồng bộ"
                      placeholder="main"
                    />
                    <button type="button" className="btn btn-p btn-sm" disabled={syncing} onClick={syncCommits}>
                      <Icon name="refresh" size="sm" /> {syncing ? 'Đang đồng bộ…' : 'Đồng bộ commit ngay'}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditingRepo(true)}>
                      <Icon name="edit" size="sm" /> Cập nhật / PAT
                    </button>
                    <button type="button" className="btn btn-sm btn-do" onClick={() => setConfirmDisconnect(true)}>
                      <Icon name="plug" size="sm" /> Ngắt kết nối
                    </button>
                  </div>
                ) : null}
              </div>

              {confirmDisconnect ? (
                <div className="banner" style={{ borderColor: 'var(--bad)', background: 'var(--surface-2)' }}>
                  <div className="row-b wrap g12">
                    <span className="small">Ngắt kết nối sẽ dừng nhận webhook và xoá PAT đã lưu (lịch sử commit giữ nguyên).</span>
                    <div className="row g8">
                      <button type="button" className="btn btn-sm" onClick={() => setConfirmDisconnect(false)}>Huỷ</button>
                      <button type="button" className="btn btn-sm btn-d" disabled={busy} onClick={disconnectRepo}>Xác nhận ngắt</button>
                    </div>
                  </div>
                </div>
              ) : null}

              {canConnect ? (
                <div className="card" style={{ background: 'var(--surface-2)' }}>
                  <div className="card-b col g12">
                    <div className="row-b wrap g8">
                      <div className="strong small">Cấu hình Webhook GitHub (tùy chọn cho cập nhật tự động)</div>
                      <span className="small muted">Content type: <code className="mono">application/json</code> · Event: <code className="mono">push</code></span>
                    </div>
                    <div className="fgrid">
                      <div className="field">
                        <label className="lbl" htmlFor="gh-wh-url">Payload URL</label>
                        <div className="row g8">
                          <input id="gh-wh-url" className="input mono small" readOnly value={repository.webhookUrl ?? ''} />
                          <button type="button" className="btn btn-sm" onClick={() => copyText(repository.webhookUrl ?? '', 'Payload URL')}>
                            <Icon name="copy" size="sm" /> Chép
                          </button>
                        </div>
                        {/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/i.test(repository.webhookUrl ?? '') ? (
                          <span className="small muted">
                            <Icon name="alert" size="sm" /> GitHub không gửi được tới localhost. Mở tunnel public (ví dụ cloudflared) tới frontend hoặc backend rồi đặt <code className="mono">GitHub:PublicWebhookBaseUrl</code> cho máy chủ.
                          </span>
                        ) : null}
                      </div>
                      <div className="field">
                        <label className="lbl" htmlFor="gh-wh-secret">Webhook Secret</label>
                        <div className="row g8">
                          <input
                            id="gh-wh-secret"
                            className="input mono small"
                            readOnly
                            type={showSecret ? 'text' : 'password'}
                            value={
                              secretInfo?.usingGlobalFallback
                                ? '(Dùng secret chung của máy chủ)'
                                : (showSecret && secretInfo?.webhookSecret ? secretInfo.webhookSecret : '••••••••••••••••••••••••••••••••')
                            }
                          />
                          <button type="button" className="btn btn-sm" onClick={revealSecret}>
                            <Icon name={showSecret ? 'eye-off' : 'eye'} size="sm" /> {showSecret ? 'Ẩn' : 'Xem'}
                          </button>
                          {secretInfo?.webhookSecret ? (
                            <button type="button" className="btn btn-sm" onClick={() => copyText(secretInfo.webhookSecret, 'Webhook Secret')}>
                              <Icon name="copy" size="sm" /> Chép
                            </button>
                          ) : null}
                          <button type="button" className="btn btn-sm" onClick={() => setConfirmRotate((v) => !v)}>
                            <Icon name="refresh" size="sm" /> Tạo mới
                          </button>
                        </div>
                      </div>
                    </div>
                    {confirmRotate ? (
                      <div className="row-b wrap g8 small">
                        <span className="t-bad">Tạo secret mới sẽ làm vô hiệu secret cũ đang cấu hình trên GitHub.</span>
                        <div className="row g8">
                          <button type="button" className="btn btn-xs" onClick={() => setConfirmRotate(false)}>Huỷ</button>
                          <button type="button" className="btn btn-xs btn-d" onClick={rotateSecret}>Xác nhận tạo mới</button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </>
          ) : canConnect ? (
            <form className="col g12" onSubmit={connectRepo}>
              {!isConnected && repository ? (
                <div className="banner banner-i">
                  Lần kết nối trước: <span className="mono strong">{repository.fullName}</span> (đã ngắt). Bạn có thể kết nối lại kho mã này hoặc nhập kho mã khác.
                </div>
              ) : (
                <p className="small muted">
                  Nhập kho mã GitHub dạng <span className="mono">owner/repo</span> hoặc URL đầy đủ. Khi đồng bộ hoặc nhận webhook push, commit có mã <span className="mono">{projectCode}-123</span> sẽ tự gắn vào công việc (trạng thái task giữ nguyên không tự đổi).
                </p>
              )}

              {connectError ? (
                <div className="err" role="alert"><Icon name="alert" size="sm" /> {connectError}</div>
              ) : null}

              <div className="fgrid">
                <div className="field">
                  <label className="lbl" htmlFor="gh-repo">Repository<span className="req">*</span></label>
                  <input
                    id="gh-repo"
                    className="input"
                    placeholder="owner/repo hoặc https://github.com/owner/repo"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="gh-pat">Personal Access Token (tùy chọn)</label>
                  <div className="row g8">
                    <input
                      id="gh-pat"
                      className="input"
                      type={showPatInput ? 'text' : 'password'}
                      placeholder={repository?.hasAccessToken ? 'Để trống để giữ PAT hiện có' : 'Dùng cho repo private hoặc tăng hạn mức API'}
                      value={accessToken}
                      onChange={(e) => setAccessToken(e.target.value)}
                    />
                    <button type="button" className="btn btn-sm btn-ic" onClick={() => setShowPatInput((v) => !v)} aria-label="Hiện hoặc ẩn token">
                      <Icon name={showPatInput ? 'eye-off' : 'eye'} size="sm" />
                    </button>
                  </div>
                </div>
              </div>

              {repository?.hasAccessToken ? (
                <label className="row g8 small">
                  <input type="checkbox" checked={clearPat} onChange={(e) => setClearPat(e.target.checked)} />
                  <span>Xoá PAT hiện đang lưu</span>
                </label>
              ) : null}

              <div className="row g8">
                <button type="submit" className="btn btn-p" disabled={busy}>
                  <Icon name="link" size="sm" /> {busy ? 'Đang xác minh với GitHub…' : isConnected ? 'Lưu cấu hình GitHub' : 'Kết nối repository'}
                </button>
                {editingRepo ? (
                  <button type="button" className="btn" onClick={() => { setEditingRepo(false); setConnectError(''); }}>Huỷ</button>
                ) : null}
              </div>
            </form>
          ) : (
            <div className="statebox">
              <div className="ei"><Icon name="plug" size="lg" /></div>
              <h3>Chưa liên kết repository</h3>
              <p>Người có quyền kết nối GitHub cần liên kết repository cho dự án này trước.</p>
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-h wrap g12">
          <div className="row g8">
            <div className="seg" role="tablist" aria-label="Hoạt động GitHub">
              <button type="button" role="tab" aria-selected={subTab === 'commits'} className={subTab === 'commits' ? 'on' : ''} onClick={() => setSubTab('commits')}>
                Commit ({commits.length})
              </button>
              <button type="button" role="tab" aria-selected={subTab === 'pushes'} className={subTab === 'pushes' ? 'on' : ''} onClick={() => setSubTab('pushes')}>
                Đợt push webhook ({pushes.length})
              </button>
            </div>
          </div>

          <div className="row g8 wrap">
            {subTab === 'commits' ? (
              <>
                <input
                  className="input"
                  style={{ width: 220 }}
                  placeholder="Tìm SHA, nội dung, tác giả…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Tìm commit"
                />
                <label className="chip row g6" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={unlinkedOnly} onChange={(e) => setUnlinkedOnly(e.target.checked)} />
                  <span>Chưa gắn task</span>
                </label>
              </>
            ) : null}
            <button type="button" className="btn btn-sm" disabled={loadingCommits} onClick={loadCommits}>
              <Icon name="refresh" size="sm" /> Tải lại
            </button>
          </div>
        </div>

        <div className="card-b">
          {subTab === 'commits' ? (
            commits.length === 0 ? (
              <div className="statebox">
                <div className="ei"><Icon name="git-commit" size="lg" /></div>
                <h3>Chưa có commit nào khớp bộ lọc</h3>
                <p>Bấm “Đồng bộ commit ngay” sau khi kết nối repo, hoặc gửi webhook push tới máy chủ.</p>
              </div>
            ) : (
              <ul className="lst">
                {commits.map((commit) => (
                  <li key={commit.id} className="li" style={{ '--cols': 'minmax(0,1fr) auto' }}>
                    <div className="c">
                      <a className="ttl ell" href={commit.htmlUrl} target="_blank" rel="noreferrer noopener" style={{ display: 'block' }}>
                        {commit.message.split('\n')[0]}
                      </a>
                      <div className="sub row g8 wrap">
                        <span className="mono">{commit.sha.slice(0, 7)}</span>
                        <span>{commit.authorName ?? 'Không rõ'}</span>
                        <span>{formatDateTime(commit.committedAt)}</span>
                        {(commit.linkedTaskCodes ?? []).map((code) => {
                          const foundTask = tasks.find((t) => t.code === code);
                          return foundTask ? (
                            <button key={code} type="button" className="badge b-ok as-btn mono" onClick={() => onOpenTask?.(foundTask.id)}>
                              {code}
                            </button>
                          ) : (
                            <span key={code} className="badge b-ok mono">{code}</span>
                          );
                        })}
                      </div>
                    </div>
                    <div className="c">
                      {canLinkCommit ? (
                        <select
                          className="select"
                          aria-label={`Gắn commit ${commit.sha.slice(0, 7)} vào công việc`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) linkCommit(e.target.value, commit.id);
                          }}
                        >
                          <option value="">{commit.linked ? '+ Gắn thêm việc' : 'Gắn vào công việc…'}</option>
                          {tasks.map((task) => (
                            <option key={task.id} value={task.id}>{task.code}: {task.title}</option>
                          ))}
                        </select>
                      ) : commit.linked ? (
                        <span className="badge b-ok">Đã liên kết</span>
                      ) : (
                        <span className="badge b-neu">Chưa liên kết</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : pushes.length === 0 ? (
            <div className="statebox">
              <div className="ei"><Icon name="git-pull" size="lg" /></div>
              <h3>Chưa nhận đợt push webhook nào</h3>
              <p>Cấu hình Payload URL và Secret ở trên vào Settings → Webhooks của repository trên GitHub.</p>
            </div>
          ) : (
            <ul className="lst">
              {pushes.map((p) => (
                <li key={p.id} className="li" style={{ '--cols': 'minmax(0,1fr) auto' }}>
                  <div className="c">
                    <div className="row g8 wrap">
                      <span className="badge b-info"><Icon name="git-branch" size="sm" /> {p.branch || '—'}</span>
                      <span className="strong">{p.commitCount} commit</span>
                      {p.pusherName ? <span className="small">bởi <b>{p.pusherName}</b></span> : null}
                      {p.isForced ? <span className="badge b-warn">Force push</span> : null}
                      {p.isDeleted ? <span className="badge b-neu">Deleted</span> : null}
                    </div>
                    <div className="sub mono">
                      {p.beforeSha.slice(0, 7) || '0000000'} → {p.afterSha.slice(0, 7) || '0000000'}
                    </div>
                  </div>
                  <div className="c small muted nw">{formatDateTime(p.receivedAt)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
