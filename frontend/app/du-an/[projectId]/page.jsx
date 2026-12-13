'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import Shell from '../../../components/Shell.jsx';
import TaskBoard from '../../../components/TaskBoard.jsx';
import PermissionMatrix from '../../../components/PermissionMatrix.jsx';
import EvidencePanel from '../../../components/EvidencePanel.jsx';
import ReminderPanel from '../../../components/ReminderPanel.jsx';
import InviteMemberModal, { InvitationList } from '../../../components/InviteMemberModal.jsx';
import { useSession } from '../../../components/SessionProvider.jsx';
import { Drawer } from '../../../components/Bits.jsx';
import SprintPlanner from '../../../components/SprintPlanner.jsx';
import { ProjectOverview, ProjectReports } from '../../../components/ProjectInsights.jsx';
import { readStars, sprintRemaining, toggleStar } from '../../../lib/ui.mjs';
import { useToast } from '../../../components/ToastProvider.jsx';
import { DateTimeField } from '../../../lib/date-fields.mjs';
import { toVnLocalISO, fromVnLocalISO, formatVnDate } from '../../../lib/vn-datetime.mjs';
import {
  allowedTransitions,
  avatarClass,
  dueMeta,
  formatDateTime,
  initials,
  priorityMeta,
  statusMeta,
  itemTypeMeta,
  ITEM_TYPES,
  STORY_POINTS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../../lib/constants.mjs';

// Tab trong dự án
const VIEWS = [
  { value: 'overview', label: 'Tổng quan', icon: 'squares' },
  { value: 'kanban', label: 'Bảng', icon: 'kanban', param: 'board' },
  { value: 'list', label: 'Backlog & danh sách', icon: 'rows' },
  { value: 'sprint', label: 'Sprint', icon: 'timer' },
  { value: 'reports', label: 'Báo cáo', icon: 'chart-line' },
  { value: 'members', label: 'Thành viên', icon: 'users' },
  { value: 'permissions', label: 'Phân quyền', icon: 'shield' },
  { value: 'github', label: 'GitHub', icon: 'github' },
];
const viewFromParam = (value) => VIEWS.find((v) => v.param === value || v.value === value)?.value ?? null;

const EMPTY_FILTERS = { status: '', assignee: '', priority: '', sprint: '', q: '' };
const EMPTY_TASK_FORM = { title: '', description: '', priority: 'medium', assigneeId: '', dueAt: '', itemType: 'task', storyPoints: '', sprintId: '' };

export default function ProjectPage({ params }) {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();

  // Lấy params
  const { projectId } = use(params);

  const [project, setProject] = useState(null);
  const [members, setMembers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [repository, setRepository] = useState(null);
  const [commits, setCommits] = useState([]);
  const [history, setHistory] = useState([]);

  const [view, setViewState] = useState('overview');
  const [myPerms, setMyPerms] = useState({});
  const [starred, setStarred] = useState(false);

  // Đổi tab và cập nhật URL
  const setView = useCallback((next) => {
    setViewState(next);
    const params = new URLSearchParams(window.location.search);
    params.set('tab', VIEWS.find((v) => v.value === next)?.param ?? next);
    params.delete('new');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = viewFromParam(params.get('tab'));
    if (wanted) setViewState(wanted);
    if (params.get('new') === '1') { setViewState(wanted ?? 'kanban'); setShowCreate(true); }
    setStarred(readStars().includes(projectId));
  }, [projectId]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [openTaskId, setOpenTaskId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showSprint, setShowSprint] = useState(false);
  const [form, setForm] = useState(EMPTY_TASK_FORM);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sprintForm, setSprintForm] = useState({ name: '', goal: '', startDate: '', endDate: '' });
  const [showInvite, setShowInvite] = useState(false);
  const [inviteKey, setInviteKey] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const settingsRef = useRef(null);

  // Cuộn tới khung cài đặt khi mở
  useEffect(() => {
    if (!showSettings || !settingsRef.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    settingsRef.current.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [showSettings]);
  const [editProject, setEditProject] = useState(null);
  const [deleteCode, setDeleteCode] = useState('');
  const [transfer, setTransfer] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  // Form sửa task
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState('');

  const load = useCallback(async () => {
    setLoadingData(true);
    setLoadError('');
    try {
      const [projectDto, memberRows, taskRows, sprintRows] = await Promise.all([
        api.get(`/projects/${projectId}`),
        api.get(`/projects/${projectId}/members`),
        api.get(`/projects/${projectId}/tasks?pageSize=500`),
        api.get(`/projects/${projectId}/sprints`),
      ]);
      setProject(projectDto);
      setMembers(memberRows);
      setTasks(taskRows.items);
      setSprints(sprintRows);

      // Danh sách không gian
      try {
        const wsRows = await api.get('/workspaces');
        setWorkspaces(Array.isArray(wsRows) ? wsRows : []);
      } catch {
        setWorkspaces([]);
      }

      try {
        setRepository(await api.get(`/projects/${projectId}/github`));
      } catch {
        setRepository(null);
      }

      // Quyền của mình trong dự án
      if (user?.id) {
        try {
          const cells = await api.get(`/projects/${projectId}/permissions/${user.id}`);
          setMyPerms(Object.fromEntries((cells ?? []).map((c) => [c.permission, c.granted])));
        } catch {
          setMyPerms({});
        }
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/dang-nhap');
        return;
      }
      setLoadError(error.message || 'Không tải được dữ liệu dự án.');
      push(error.message, 'err');
    } finally {
      setLoadingData(false);
    }
  }, [projectId, router, push, user?.id]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    load();
  }, [user, sessionLoading, load]);

  const openTask = tasks.find((item) => item.id === openTaskId) ?? null;

  // Mở task theo ?task=
  // Cuộn tới minh chứng theo ?panel=evidence
  const evidenceRef = useRef(null);
  const [focusPanel, setFocusPanel] = useState(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get('task');
    if (wanted) setOpenTaskId(wanted);
    if (wanted && params.get('panel') === 'evidence') setFocusPanel('evidence');
  }, []);

  useEffect(() => {
    if (focusPanel !== 'evidence' || !openTaskId || !tasks.some((item) => item.id === openTaskId)) return;
    const timer = setTimeout(() => {
      const node = evidenceRef.current;
      if (!node) return;
      node.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      node.focus({ preventScroll: true });
      setFocusPanel(null);
    }, 120);
    return () => clearTimeout(timer);
  }, [focusPanel, openTaskId, tasks]);

  useEffect(() => {
    if (!openTaskId) return;
    let active = true;
    api.get(`/tasks/${openTaskId}/history`)
      .then((rows) => { if (active) setHistory(rows); })
      .catch(() => { if (active) setHistory([]); });
    return () => { active = false; };
  }, [openTaskId, tasks]);

  // Đổi task thì bỏ hộp xác nhận xoá
  useEffect(() => { setConfirmDelete(false); }, [openTaskId]);

  const canManage = project?.role === 'manager';
  // Quyền lấy từ ma trận phân quyền; chưa tải được thì dựa theo vai trò
  const permsLoaded = Object.keys(myPerms).length > 0;
  const can = (key) => (permsLoaded ? Boolean(myPerms[key]) : canManage);
  const canApprove = can('task.approve');
  const canRename = can('project.rename') || can('project.update');
  const canOpenSettings = canRename || can('workspace.moveProject') || can('project.delete');
  const canPlanSprint = can('sprint.assign') || can('task.sprint');
  const canConnectGitHub = can('github.connect') || can('project.github');

  // Trạng thái có thể chuyển
  const nextStatuses = useMemo(
    () => (openTask ? allowedTransitions(openTask.status, canApprove) : []),
    [openTask, canApprove],
  );

  // Lọc công việc
  const filteredTasks = useMemo(() => {
    const keyword = filters.q.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filters.status && task.status !== filters.status) return false;
      if (filters.priority && task.priority !== filters.priority) return false;
      if (filters.assignee === 'none' && task.assigneeId) return false;
      if (filters.assignee && filters.assignee !== 'none' && task.assigneeId !== filters.assignee) return false;
      if (filters.sprint === 'none' && task.sprintId) return false;
      if (filters.sprint && filters.sprint !== 'none' && task.sprintId !== filters.sprint) return false;
      if (keyword) {
        const haystack = `${task.code} ${task.title} ${task.description ?? ''}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
  }, [tasks, filters]);

  const hasFilters = Object.values(filters).some((value) => value !== '');

  const changeStatus = async (task, next) => {
    try {
      const updated = await api.post(`/tasks/${task.id}/status`, { status: next, version: task.version });
      setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      return 'ok';
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        push(error.message, 'warn');
        await load();
        return 'denied';
      }
      push(error.message, 'err');
      return 'denied';
    }
  };

  const createTask = async () => {
    if (!form.title.trim()) return push('Tiêu đề công việc không được để trống.', 'warn');
    setBusy(true);
    try {
      const body = {
        title: form.title.trim(),
        description: form.description.trim(),
        itemType: form.itemType,
        storyPoints: form.storyPoints === '' ? null : Number(form.storyPoints),
      };
      // Chỉ gửi những trường mình có quyền đặt
      if (can('task.priority')) {
        body.priority = form.priority;
        body.dueAt = form.dueAt ? fromVnLocalISO(form.dueAt) : null;
      }
      if (can('task.assign')) body.assigneeId = form.assigneeId || null;
      if (canPlanSprint && form.sprintId) body.sprintId = form.sprintId;
      const created = await api.post(`/projects/${projectId}/tasks`, body);
      setTasks((current) => [...current, created]);
      setForm(EMPTY_TASK_FORM);
      setShowCreate(false);
      push(`Đã tạo ${created.code}`, 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const createSprint = async () => {
    if (!sprintForm.name.trim()) return push('Tên sprint không được để trống.', 'warn');
    if (!sprintForm.startDate || !sprintForm.endDate) return push('Cần nhập ngày bắt đầu và kết thúc.', 'warn');
    setBusy(true);
    try {
      const created = await api.post(`/projects/${projectId}/sprints`, {
        name: sprintForm.name.trim(),
        goal: sprintForm.goal.trim(),
        startDate: sprintForm.startDate,
        endDate: sprintForm.endDate,
      });
      setSprints((current) => [...current, created]);
      setSprintForm({ name: '', goal: '', startDate: '', endDate: '' });
      setShowSprint(false);
      push('Đã tạo sprint', 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const startSprint = async (sprint) => {
    try {
      await api.post(`/sprints/${sprint.id}/start`);
      push('Đã bắt đầu sprint', 'ok');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  // Kết thúc sprint, việc chưa xong chuyển sang sprint khác hoặc về backlog
  const completeSprint = async (sprint, moveToSprintId) => {
    const remaining = tasks.filter((task) => task.sprintId === sprint.id && task.status !== 'done');
    try {
      await api.post(`/sprints/${sprint.id}/complete`, { moveToSprintId: moveToSprintId || null });
      const target = moveToSprintId ? (sprints.find((item) => item.id === moveToSprintId)?.name ?? 'sprint mới') : 'Backlog';
      push(
        remaining.length > 0
          ? `Đã kết thúc sprint. ${remaining.length} việc chưa xong đã chuyển sang ${target}.`
          : 'Đã kết thúc sprint',
        'ok',
      );
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const updateSprint = async (sprint, values) => {
    try {
      const updated = await api.patch(`/sprints/${sprint.id}`, values);
      setSprints((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      push('Đã lưu sprint', 'ok');
      return true;
    } catch (error) {
      push(error.message, 'err');
      return false;
    }
  };

  const deleteSprint = async (sprint) => {
    try {
      await api.delete(`/sprints/${sprint.id}`);
      push(`Đã xoá ${sprint.name}, công việc trong sprint đã về Backlog`, 'ok');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  // Đổi thứ tự backlog: gửi lại toàn bộ danh sách id theo thứ tự mới
  const reorderBacklog = async (orderedIds) => {
    const rank = new Map(orderedIds.map((id, index) => [id, index]));
    setTasks((current) => [...current].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)));
    try {
      await api.put(`/projects/${projectId}/backlog/order`, { taskIds: orderedIds });
      load();
    } catch (error) {
      push(error.message, 'err');
      load();
    }
  };

  const deleteTask = async (task) => {
    setBusy(true);
    try {
      await api.delete(`/tasks/${task.id}`);
      setTasks((current) => current.filter((item) => item.id !== task.id));
      setOpenTaskId(null);
      setConfirmDelete(false);
      push(`Đã xoá ${task.code}`, 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const assignSprint = async (task, sprintId) => {
    try {
      const updated = await api.put(`/tasks/${task.id}/sprint`, { sprintId: sprintId || null, version: task.version });
      setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      push(sprintId ? 'Đã gán task vào sprint' : 'Đã gỡ task khỏi sprint', 'ok');
    } catch (error) {
      push(error.message, 'err');
      load();
    }
  };

  const inviteMember = async (invitation) => {
    push(`Đã gửi lời mời tới ${invitation.email}. Người được mời sẽ thấy trong thông báo.`, 'ok');
    setShowInvite(false);
    setInviteKey((value) => value + 1);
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
  };

  const removeMember = async (member) => {
    try {
      await api.delete(`/projects/${projectId}/members/${member.userId}`);
      push(`Đã gỡ ${member.fullName} khỏi dự án`, 'ok');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const openEdit = (task) => {
    setEditError('');
    setEditForm({
      title: task.title,
      description: task.description ?? '',
      priority: task.priority,
      assigneeId: task.assigneeId ?? '',
      dueAt: task.dueAt ? toVnLocalISO(task.dueAt) : '',
      itemType: task.itemType ?? 'task',
      storyPoints: task.storyPoints ?? '',
    });
  };

  const saveEdit = async () => {
    if (!editForm || !openTask) return;
    if (!editForm.title.trim()) {
      setEditError('Tiêu đề công việc không được để trống.');
      return;
    }
    setBusy(true);
    setEditError('');
    try {
      // Chỉ gửi trường nào thật sự thay đổi, để không bị chặn quyền ở trường mình không sửa
      const body = { version: openTask.version };
      const title = editForm.title.trim();
      const description = editForm.description.trim();
      if (title !== openTask.title) body.title = title;
      if (description !== (openTask.description ?? '')) body.description = description;
      if (editForm.itemType !== (openTask.itemType ?? 'task')) body.itemType = editForm.itemType;
      const points = editForm.storyPoints === '' ? null : Number(editForm.storyPoints);
      if (points !== (openTask.storyPoints ?? null)) {
        if (points === null) body.clearStoryPoints = true;
        else body.storyPoints = points;
      }
      if (editForm.priority !== openTask.priority) body.priority = editForm.priority;
      if ((editForm.assigneeId || null) !== (openTask.assigneeId ?? null)) {
        if (editForm.assigneeId) body.assigneeId = editForm.assigneeId;
        else body.clearAssignee = true;
      }
      const oldDue = openTask.dueAt ? toVnLocalISO(openTask.dueAt) : '';
      if (editForm.dueAt !== oldDue) {
        if (editForm.dueAt) body.dueAt = fromVnLocalISO(editForm.dueAt);
        else body.clearDueDate = true;
      }
      if (Object.keys(body).length === 1) {
        setEditForm(null);
        return;
      }
      const updated = await api.patch(`/tasks/${openTask.id}`, body);
      setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setEditForm(null);
      push('Đã lưu công việc', 'ok');
    } catch (error) {
      // Giữ dữ liệu khi lỗi
      setEditError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const [repoForm, setRepoForm] = useState({ installationId: '', repositoryId: '' });

  const connectRepo = async () => {
    const installationId = Number(repoForm.installationId);
    const repositoryId = Number(repoForm.repositoryId);
    if (!installationId || !repositoryId) return push('Cần nhập Installation ID và Repository ID.', 'warn');
    setBusy(true);
    try {
      setRepository(await api.post(`/projects/${projectId}/github`, { installationId, repositoryId }));
      setRepoForm({ installationId: '', repositoryId: '' });
      push('Đã kết nối repository', 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const disconnectRepo = async () => {
    try {
      await api.delete(`/projects/${projectId}/github`);
      setRepository((current) => (current ? { ...current, status: 'disconnected' } : current));
      push('Đã ngắt kết nối repository', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const loadCommits = async () => {
    try {
      setCommits(await api.get(`/projects/${projectId}/github/commits?unlinked=true`));
    } catch (error) {
      push(error.message, 'err');
    }
  };

  // Mở tab GitHub thì tự tải commit
  useEffect(() => {
    if (view !== 'github' || !repository) return;
    api.get(`/projects/${projectId}/github/commits?unlinked=true`).then(setCommits).catch(() => setCommits([]));
  }, [view, repository, projectId]);

  const linkCommit = async (taskId, commitId) => {
    try {
      await api.post(`/tasks/${taskId}/commits`, { commitId });
      push('Đã liên kết commit với công việc', 'ok');
      loadCommits();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  if (!sessionLoading && !loadingData && !project && loadError) {
    return (
      <Shell crumbs={[{ label: 'Dự án', href: '/du-an' }]} createVariant="secondary">
        <section className="card">
          <div className="statebox">
            <div className="ei"><Icon name="alert" size="lg" /></div>
            <h3>Không tải được dự án</h3>
            <p>{loadError}</p>
            <button className="btn btn-p" onClick={load}><Icon name="refresh" size="sm" /> Thử lại</button>
          </div>
        </section>
      </Shell>
    );
  }

  if (sessionLoading || loadingData || !project) {
    return (
      <Shell crumbs={[{ label: 'Dự án' }]} createVariant="secondary">
        <div className="col g16" aria-busy="true">
          <div className="skel" style={{ height: 30, width: 300 }} />
          <div className="card"><div className="card-b col g12"><div className="skel" /><div className="skel" style={{ width: '80%' }} /></div></div>
        </div>
      </Shell>
    );
  }

  const backlog = tasks.filter((task) => !task.sprintId);
  const activeSprint = sprints.find((sprint) => sprint.status === 'active') ?? null;
  const reviewCount = tasks.filter((task) => task.status === 'review').length;
  const sprintName = (id) => sprints.find((sprint) => sprint.id === id)?.name ?? null;

  return (
    <Shell crumbs={[
      { label: 'Dự án', href: '/du-an' },
      ...(workspaces.find((ws) => ws.id === project.workspaceId) ? [{ label: workspaces.find((ws) => ws.id === project.workspaceId).name, href: `/khong-gian/${project.workspaceId}` }] : []),
      { label: project.name },
    ]} createVariant="secondary">
      <div className="pj-head">
        <div className="pj-title">
          <div className="row g8 wrap">
            <span className="tagp">{project.code}</span>
            <span className={`badge ${canManage ? 'b-acc' : 'b-neu'}`}>{canManage ? 'Trưởng dự án' : 'Thành viên'}</span>
            {activeSprint ? (
              <span className="badge b-ok" title={activeSprint.goal || ''}><span className="dot" /> {activeSprint.name} · {sprintRemaining(activeSprint.endDate)}</span>
            ) : <span className="badge b-neu">Chưa có sprint đang chạy</span>}
            {canApprove && reviewCount > 0 ? (
              <button type="button" className="badge b-warn as-btn" onClick={() => { setView('kanban'); setFilters({ ...EMPTY_FILTERS, status: 'review' }); }}>
                Chờ duyệt ({reviewCount})
              </button>
            ) : null}
          </div>
          <h1 className="ptitle">{project.name}</h1>
          <p className="psub clamp2">{project.description || 'Chưa có mô tả dự án.'}</p>
        </div>
        <div className="pj-side">
          <div className="pj-prog">
            <div className="row-b small"><span className="muted">Tiến độ dự án</span><b className="num">{tasks.filter((t) => t.status === 'done').length}/{tasks.length} việc</b></div>
            <div className="stk" aria-hidden="true">
              {['todo', 'doing', 'review', 'done'].map((st) => {
                const n = tasks.filter((t) => t.status === st).length;
                return n ? <i key={st} className={`s-${st}`} style={{ width: `${(n / Math.max(1, tasks.length)) * 100}%` }} /> : null;
              })}
            </div>
          </div>
          <div className="pact">
            <button type="button" className={`btn btn-sm btn-ic star${starred ? ' on' : ''}`} aria-pressed={starred} aria-label={starred ? 'Bỏ gắn sao' : 'Gắn sao dự án'}
              title={starred ? 'Bỏ gắn sao' : 'Gắn sao để hiện ở thanh bên'} onClick={() => setStarred(toggleStar(projectId).includes(projectId))}>
              <Icon name={starred ? 'star-fill' : 'star'} size="sm" />
            </button>
            {canOpenSettings ? (
              <button className="btn btn-sm" onClick={() => setShowSettings((value) => !value)}>
                <Icon name="settings" size="sm" /> Cài đặt dự án
              </button>
            ) : null}
            {can('task.create') ? (
              <button className="btn btn-sm btn-p" onClick={() => setShowCreate(true)}>
                <Icon name="plus" size="sm" /> Công việc
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {VIEWS.filter((item) => item.value !== 'permissions' || can('member.viewPermissions')).map((item) => (
          <button key={item.value} role="tab" aria-selected={view === item.value} className={`tab${view === item.value ? ' on' : ''}`} onClick={() => setView(item.value)}>
            <Icon name={item.icon} size="sm" /> {item.label}
            {item.value === 'kanban' ? <span className="cnt" title="Việc chưa xong">{tasks.filter((t) => t.status !== 'done').length}</span> : null}
            {item.value === 'list' ? <span className="cnt" title="Việc chưa vào sprint">{backlog.length}</span> : null}
            {item.value === 'sprint' ? <span className="cnt">{sprints.length}</span> : null}
            {item.value === 'members' ? <span className="cnt">{members.length}</span> : null}
          </button>
        ))}
      </div>

      {view === 'overview' ? (
        <ProjectOverview project={project} tasks={tasks} members={members} sprints={sprints} repository={repository}
          onOpenTask={(id) => setOpenTaskId(id)} onGo={setView} canManage={canManage} />
      ) : null}

      {view === 'reports' ? (
        <ProjectReports project={project} tasks={tasks} members={members} sprints={sprints} />
      ) : null}

      {showSettings && canOpenSettings ? (
        <section className="card" ref={settingsRef}>
          <div className="card-h"><div className="card-t"><Icon name="settings" /> Tuỳ biến dự án</div></div>
          <div className="card-b col g16">
            {canRename ? (<>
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
              <button className="btn btn-p" disabled={!editProject} onClick={saveProject}>
                <Icon name="check" size="sm" /> Lưu thay đổi
              </button>
              <button className="btn" onClick={() => setShowSettings(false)}>Đóng</button>
            </div>
            </>) : null}

            {can('workspace.moveProject') ? (<>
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
                  <option value="">Chọn không gian</option>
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
            </>) : null}

            {can('project.delete') ? (<>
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
            </>) : null}
          </div>
        </section>
      ) : null}

      <Drawer open={showCreate} title="Tạo công việc" subtitle={`${project.code} · ${project.name}${activeSprint ? '' : ' · công việc mới nằm trong Backlog'}`}
        onClose={() => setShowCreate(false)} width={540}
        footer={<><button className="btn" onClick={() => setShowCreate(false)}>Huỷ</button><button className="btn btn-p" disabled={busy} onClick={createTask}>{busy ? 'Đang tạo…' : 'Tạo công việc'}</button></>}>
          <div className="col g16">
            <div className="fgrid">
              <div className="field full">
                <label className="lbl" htmlFor="t-title">Tiêu đề<span className="req">*</span></label>
                <input id="t-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="field full">
                <label className="lbl" htmlFor="t-desc">Mô tả</label>
                <textarea id="t-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-type">Loại</label>
                <select id="t-type" className="select" value={form.itemType} onChange={(e) => setForm({ ...form, itemType: e.target.value })}>
                  {ITEM_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-points">Story point</label>
                <select id="t-points" className="select" value={form.storyPoints} onChange={(e) => setForm({ ...form, storyPoints: e.target.value })}>
                  <option value="">Chưa ước lượng</option>
                  {STORY_POINTS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-pri">Ưu tiên</label>
                <select id="t-pri" className="select" value={form.priority} disabled={!can('task.priority')} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  {TASK_PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-assignee">Người phụ trách</label>
                <select id="t-assignee" className="select" value={form.assigneeId} disabled={!can('task.assign')} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
                  <option value="">Chưa giao</option>
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>{member.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label className="lbl" htmlFor="t-due">Hạn chót</label>
                <DateTimeField
                  id="t-due"
                  value={form.dueAt}
                  disabled={!can('task.priority')}
                  onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
                />
              </div>
              {canPlanSprint ? (
                <div className="field full">
                  <label className="lbl" htmlFor="t-sprint">Đưa vào sprint</label>
                  <select id="t-sprint" className="select" value={form.sprintId} onChange={(e) => setForm({ ...form, sprintId: e.target.value })}>
                    <option value="">Để trong Backlog</option>
                    {sprints.filter((sprint) => sprint.status !== 'completed').map((sprint) => (
                      <option key={sprint.id} value={sprint.id}>{sprint.name}{sprint.status === 'active' ? ' (đang chạy)' : ''}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              {!can('task.priority') || !can('task.assign') ? (
                <p className="hint field full">Bạn chưa được cấp quyền đặt ưu tiên, hạn chót hoặc người phụ trách. Các ô đó để mặc định.</p>
              ) : null}
            </div>
          </div>
      </Drawer>

      {view === 'kanban' || view === 'list' ? (
        <div className="fbar">
          <div className="fsearch">
            <Icon name="search" />
            <input
              className="input"
              placeholder="Tìm theo mã hoặc tên công việc"
              value={filters.q}
              onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              aria-label="Tìm công việc"
            />
          </div>
          <select className="select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Lọc theo trạng thái">
            <option value="">Mọi trạng thái</option>
            {TASK_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <select className="select" value={filters.assignee} onChange={(e) => setFilters({ ...filters, assignee: e.target.value })} aria-label="Lọc theo người phụ trách">
            <option value="">Mọi người phụ trách</option>
            <option value="none">Chưa giao</option>
            {members.map((member) => <option key={member.userId} value={member.userId}>{member.fullName}</option>)}
          </select>
          <select className="select" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} aria-label="Lọc theo ưu tiên">
            <option value="">Mọi ưu tiên</option>
            {TASK_PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <select className="select" value={filters.sprint} onChange={(e) => setFilters({ ...filters, sprint: e.target.value })} aria-label="Lọc theo sprint">
            <option value="">Mọi sprint</option>
            <option value="none">Chưa vào sprint</option>
            {sprints.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}
          </select>
          {hasFilters ? (
            <button className="btn btn-sm btn-g" onClick={() => setFilters(EMPTY_FILTERS)}>
              <Icon name="x" size="sm" /> Xoá lọc
            </button>
          ) : null}
          <span className="fcount">{filteredTasks.length}/{tasks.length} công việc</span>
        </div>
      ) : null}

      {view === 'kanban' ? (
        filteredTasks.length === 0 ? (
          <section className="card">
            <div className="statebox">
              <div className="ei"><Icon name="filter" size="lg" /></div>
              <h3>Không có công việc khớp bộ lọc</h3>
              <p>Thử bỏ bớt điều kiện lọc hoặc xoá lọc để xem toàn bộ công việc.</p>
              <button className="btn btn-p" onClick={() => setFilters(EMPTY_FILTERS)}>Xoá bộ lọc</button>
            </div>
          </section>
        ) : (
          <TaskBoard
            tasks={filteredTasks}
            canApprove={canApprove}
            onStatusChange={changeStatus}
            onOpen={(task) => setOpenTaskId(task.id)}
            onCreate={() => setShowCreate(true)}
          />
        )
      ) : null}

      {view === 'list' ? (
        <section className="card card-flush" aria-label="Danh sách công việc">
          {filteredTasks.length === 0 ? (
            <div className="statebox">
              <div className="ei"><Icon name="filter" size="lg" /></div>
              <h3>Không có công việc khớp bộ lọc</h3>
              <p>Thử bỏ bớt điều kiện lọc hoặc xoá lọc để xem toàn bộ công việc.</p>
              <button className="btn btn-p" onClick={() => setFilters(EMPTY_FILTERS)}>Xoá bộ lọc</button>
            </div>
          ) : (
            <div className="dt-wrap">
              <table className="dt">
                <thead>
                  <tr>
                    <th>Mã</th><th>Loại</th><th>Công việc</th><th>Điểm</th><th>Người phụ trách</th><th>Trạng thái</th><th>Ưu tiên</th><th>Hạn</th><th>Sprint</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((task) => {
                    const meta = statusMeta(task.status);
                    const priority = priorityMeta(task.priority);
                    const due = dueMeta(task.dueAt, task.status);
                    const type = itemTypeMeta(task.itemType);
                    return (
                      <tr key={task.id}>
                        <td className="nw"><span className="mono">{task.code}</span></td>
                        <td className="nw"><span className={`badge ${type.badge}`}><Icon name={type.icon} size="sm" /> {type.label}</span></td>
                        <td className="main">
                          <button type="button" className="btn btn-sm btn-g" style={{ padding: 0, justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => setOpenTaskId(task.id)}>
                            <span className="strong ell">{task.title}</span>
                          </button>
                          <div className="sub clamp2">{task.description || 'Chưa có mô tả.'}</div>
                        </td>
                        <td className="nw num">{task.storyPoints ?? <span className="muted">—</span>}</td>
                        <td className="nw">
                          {task.assigneeName ? (
                            <span className="person">
                              <span className={`av av-sm ${avatarClass(task.assigneeId)}`}>{initials(task.assigneeName)}</span>
                              <span className="nm">{task.assigneeName}</span>
                            </span>
                          ) : <span className="muted">Chưa giao</span>}
                        </td>
                        <td className="nw"><span className={`badge ${meta.badge}`}><Icon name={meta.icon} size="sm" /> {meta.label}</span></td>
                        <td className="nw"><span className={`pri ${priority.cls}`}>{priority.label}</span></td>
                        <td className="nw"><span className={due.cls}>{due.text}</span></td>
                        <td className="nw"><span className="muted">{sprintName(task.sprintId) ?? '—'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {view === 'sprint' ? (
        <SprintPlanner
          sprints={sprints}
          tasks={tasks}
          perms={{
            create: can('sprint.create'),
            edit: can('sprint.edit'),
            remove: can('sprint.delete'),
            start: can('sprint.start'),
            complete: can('sprint.complete'),
            assign: canPlanSprint,
            reorder: canPlanSprint || can('task.priority'),
          }}
          busy={busy}
          sprintForm={sprintForm}
          setSprintForm={setSprintForm}
          showCreate={showSprint}
          setShowCreate={setShowSprint}
          onCreate={createSprint}
          onStart={startSprint}
          onComplete={completeSprint}
          onUpdate={updateSprint}
          onDelete={deleteSprint}
          onReorder={reorderBacklog}
          onAssign={assignSprint}
          onOpenTask={setOpenTaskId}
        />
      ) : null}

      {view === 'members' ? (
        <div className="grid2">
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="users" /> Thành viên dự án</div></div>
            <div className="card-b">
              <ul className="lst">
                {members.map((member) => (
                  <li key={member.userId} className="li" style={{ '--cols': 'minmax(0,1fr) auto' }}>
                    <div className="c row g8">
                      <span className={`av ${avatarClass(member.userId)}`}>{initials(member.fullName)}</span>
                      <span className="grow">
                        <span className="ttl ell" style={{ display: 'block' }}>{member.fullName}</span>
                        <span className="sub ell" style={{ display: 'block' }}>{member.email}</span>
                      </span>
                    </div>
                    <div className="c row g8">
                      <span className={`badge ${member.role === 'manager' ? 'b-info' : 'b-neu'}`}>
                        {member.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}
                      </span>
                      {can('member.remove') && member.userId !== user?.id ? (
                        <button className="btn btn-sm btn-do" onClick={() => removeMember(member)}>Gỡ</button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {can('member.invite') ? (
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

          {can('member.invite') ? (
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="mail" /> Lời mời đã gửi</div></div>
              <div className="card-b">
                <InvitationList projectId={projectId} onChanged={load} reloadKey={inviteKey} />
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {view === 'permissions' ? (
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="shield" /> Phân quyền thành viên</div></div>
          <div className="card-b">
            <PermissionMatrix projectId={projectId} canManage={can('member.managePermissions')} />
          </div>
        </section>
      ) : null}

      {view === 'github' ? (
        <div className="col g16">
          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="link" /> Repository GitHub</div>
              {repository ? <span className={`badge ${repository.status === 'connected' ? 'b-ok' : 'b-neu'}`}>{repository.status === 'connected' ? 'Đã kết nối' : 'Đã ngắt kết nối'}</span> : null}
            </div>
            <div className="card-b col g12">
              {repository ? (
                <>
                  <a className="strong" href={repository.htmlUrl} target="_blank" rel="noreferrer noopener">{repository.fullName}</a>
                  <div className="small muted">Installation #{repository.installationId} · Repository #{repository.githubRepositoryId}</div>
                  {canConnectGitHub && repository.status === 'connected' ? (
                    <div><button className="btn btn-sm btn-do" onClick={disconnectRepo}>Ngắt kết nối</button></div>
                  ) : null}
                </>
              ) : (
                <div className="statebox">
                  <div className="ei"><Icon name="plug" size="lg" /></div>
                  <h3>Chưa liên kết repository</h3>
                  <p>Liên kết để commit có mã task (ví dụ {project.code}-7) được tự động gắn vào công việc.</p>
                </div>
              )}
              {canConnectGitHub && (!repository || repository.status !== 'connected') ? (
                <div className="col g8">
                  <p className="hint">
                    Cài GitHub App vào repository, rồi nhập Installation ID và Repository ID. Máy chủ sẽ hỏi GitHub để kiểm tra trước khi lưu.
                  </p>
                  <div className="row g8 wrap">
                    <input className="input" style={{ width: 180 }} inputMode="numeric" aria-label="Installation ID" placeholder="Installation ID"
                      value={repoForm.installationId} onChange={(e) => setRepoForm({ ...repoForm, installationId: e.target.value.replace(/\D/g, '') })} />
                    <input className="input" style={{ width: 180 }} inputMode="numeric" aria-label="Repository ID" placeholder="Repository ID"
                      value={repoForm.repositoryId} onChange={(e) => setRepoForm({ ...repoForm, repositoryId: e.target.value.replace(/\D/g, '') })} />
                    <button className="btn btn-p" disabled={busy} onClick={connectRepo}><Icon name="link" size="sm" /> Kết nối</button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="history" /> Commit chưa liên kết</div>
              <button className="btn btn-sm" onClick={loadCommits}>
                <Icon name="refresh" size="sm" /> Tải lại
              </button>
            </div>
            <div className="card-b">
              {commits.length === 0 ? (
                <div className="statebox">
                  <div className="ei"><Icon name="history" size="lg" /></div>
                  <h3>Chưa có commit</h3>
                  <p>Commit sẽ xuất hiện sau khi webhook push được gửi tới máy chủ.</p>
                </div>
              ) : (
                <ul className="lst">
                  {commits.map((commit) => (
                    <li key={commit.id} className="li" style={{ '--cols': 'minmax(0,1fr) 220px' }}>
                      <div className="c">
                        <a className="ttl ell" href={commit.htmlUrl} target="_blank" rel="noreferrer noopener" style={{ display: 'block' }}>{commit.message.split('\n')[0]}</a>
                        <div className="sub mono ell">{commit.sha.slice(0, 10)} · {commit.authorName ?? 'Không rõ'} · {formatDateTime(commit.committedAt)}</div>
                      </div>
                      <div className="c">
                        {commit.linked ? (
                          <span className="badge b-ok">Đã liên kết</span>
                        ) : !can('github.linkCommit') ? (
                          <span className="badge b-neu">Chưa liên kết</span>
                        ) : (
                          <select
                            className="select"
                            aria-label="Liên kết commit với công việc"
                            defaultValue=""
                            onChange={(event) => {
                              if (event.target.value) linkCommit(event.target.value, commit.id);
                            }}
                          >
                            <option value="">Chọn công việc</option>
                            {tasks.map((task) => <option key={task.id} value={task.id}>{task.code}: {task.title}</option>)}
                          </select>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {showInvite ? (
        <InviteMemberModal
          projectId={projectId}
          onClose={() => setShowInvite(false)}
          onSent={inviteMember}
        />
      ) : null}

      {openTask ? (
        // Chặn sự kiện để không đóng drawer
        <div className="ov" onClick={() => setOpenTaskId(null)}>
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Chi tiết công việc" onClick={(event) => event.stopPropagation()}>
            <div className="drawer-h">
              <div className="drawer-t"><span className="mono">{openTask.code}</span> {openTask.title}</div>
              <button className="btn btn-ic btn-g btn-sm" onClick={() => setOpenTaskId(null)} aria-label="Đóng">
                <Icon name="x" size="sm" />
              </button>
            </div>
            <div className="drawer-b">
              <div className="kv">
                <dt>Loại</dt>
                <dd><span className={`badge ${itemTypeMeta(openTask.itemType).badge}`}><Icon name={itemTypeMeta(openTask.itemType).icon} size="sm" /> {itemTypeMeta(openTask.itemType).label}</span></dd>
                <dt>Story point</dt>
                <dd className="num">{openTask.storyPoints ?? 'Chưa ước lượng'}</dd>
                <dt>Trạng thái</dt>
                <dd><span className={`badge ${statusMeta(openTask.status).badge}`}>{statusMeta(openTask.status).label}</span></dd>
                <dt>Ưu tiên</dt>
                <dd><span className={`pri ${priorityMeta(openTask.priority).cls}`}>{priorityMeta(openTask.priority).label}</span></dd>
                <dt>Người phụ trách</dt>
                <dd>{openTask.assigneeName ?? 'Chưa giao'}</dd>
                <dt>Hạn chót</dt>
                <dd>{openTask.dueAt ? formatDateTime(openTask.dueAt) : 'Chưa có'}</dd>
                <dt>Sprint</dt>
                <dd>{sprintName(openTask.sprintId) ?? 'Chưa có'}</dd>
                <dt>Cập nhật lần cuối</dt>
                <dd>{formatDateTime(openTask.updatedAt)}</dd>
                <dt>Phiên bản</dt>
                <dd className="num">v{openTask.version}</dd>
              </div>

              <div className="col g8">
                <div className="lbl">Mô tả</div>
                <p className="small">{openTask.description || 'Chưa có mô tả.'}</p>
              </div>

              <div className="col g8">
                <div className="lbl">Chuyển trạng thái</div>
                {nextStatuses.length === 0 ? (
                  <p className="hint">
                    {openTask.status === 'done'
                      ? 'Công việc đã hoàn thành, không mở lại được trong phạm vi MVP.'
                      : 'Bạn không có quyền chuyển trạng thái từ bước này. Chỉ người có quyền duyệt mới xác nhận hoàn thành hoặc trả lại.'}
                  </p>
                ) : (
                  <div className="moveto">
                    {nextStatuses.map((target) => (
                      <button
                        key={target}
                        type="button"
                        className="btn btn-sm btn-s"
                        onClick={() => changeStatus(openTask, target)}
                      >
                        {statusMeta(target).label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="col g8">
                <div className="row-b">
                  <div className="lbl">Chỉnh sửa công việc</div>
                  {editForm ? null : (
                    <button className="btn btn-sm" onClick={() => openEdit(openTask)}>
                      <Icon name="edit" size="sm" /> Sửa
                    </button>
                  )}
                </div>

                {editForm ? (
                  <div className="col g12">
                    {editError ? (
                      <div className="err" role="alert"><Icon name="alert" size="sm" /> {editError}</div>
                    ) : null}
                    <div className="field">
                      <label className="lbl" htmlFor="e-title">Tiêu đề<span className="req">*</span></label>
                      <input id="e-title" className="input" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} />
                    </div>
                    <div className="field">
                      <label className="lbl" htmlFor="e-desc">Mô tả</label>
                      <textarea id="e-desc" className="textarea" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />
                    </div>
                    <div className="fgrid">
                      <div className="field">
                        <label className="lbl" htmlFor="e-type">Loại</label>
                        <select id="e-type" className="select" value={editForm.itemType} onChange={(e) => setEditForm({ ...editForm, itemType: e.target.value })}>
                          {ITEM_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label className="lbl" htmlFor="e-points">Story point</label>
                        <select id="e-points" className="select" value={editForm.storyPoints} onChange={(e) => setEditForm({ ...editForm, storyPoints: e.target.value })}>
                          <option value="">Chưa ước lượng</option>
                          {STORY_POINTS.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label className="lbl" htmlFor="e-pri">Ưu tiên</label>
                        <select
                          id="e-pri"
                          className="select"
                          value={editForm.priority}
                          disabled={!can('task.priority')}
                          onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                        >
                          {TASK_PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label className="lbl" htmlFor="e-assignee">Người phụ trách</label>
                        <select
                          id="e-assignee"
                          className="select"
                          value={editForm.assigneeId}
                          disabled={!can('task.assign')}
                          onChange={(e) => setEditForm({ ...editForm, assigneeId: e.target.value })}
                        >
                          <option value="">Chưa giao</option>
                          {members.map((member) => (
                            <option key={member.userId} value={member.userId}>{member.fullName}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field full">
                        <label className="lbl" htmlFor="e-due">Hạn chót</label>
                        <DateTimeField
                          id="e-due"
                          value={editForm.dueAt}
                          disabled={!can('task.priority')}
                          onChange={(e) => setEditForm({ ...editForm, dueAt: e.target.value })}
                        />
                      </div>
                    </div>
                    {!can('task.priority') || !can('task.assign') ? (
                      <p className="hint">Bạn chưa được cấp quyền đổi ưu tiên, hạn chót hoặc người phụ trách.</p>
                    ) : null}
                    <div className="row g8">
                      <button className="btn btn-p" disabled={busy} onClick={saveEdit}>Lưu thay đổi</button>
                      <button className="btn" onClick={() => { setEditForm(null); setEditError(''); }}>Hủy</button>
                    </div>
                  </div>
                ) : null}
              </div>

              <hr className="sep" />

              <div ref={evidenceRef} tabIndex={-1} className="ev-anchor" aria-label="Minh chứng">
              <EvidencePanel
                taskId={openTask.id}
                canUpload={openTask.status !== 'done' && can('attachment.upload')}
                canDelete={can('attachment.delete')}
                onChanged={load}
              />
              </div>

              <hr className="sep" />

              <ReminderPanel taskId={openTask.id} disabled={openTask.status === 'done'} />

              {can('task.delete') ? (
                <>
                  <hr className="sep" />
                  <div className="col g8">
                    <div className="lbl">Xoá công việc</div>
                    {confirmDelete ? (
                      <div className="col g8">
                        <p className="small">
                          Xoá <span className="mono strong">{openTask.code}</span> sẽ xoá luôn minh chứng, nhắc việc, lịch sử và liên kết commit của nó. Không khôi phục được.
                        </p>
                        <div className="row g8">
                          <button className="btn btn-d" disabled={busy} onClick={() => deleteTask(openTask)}>
                            <Icon name="trash" size="sm" /> Xoá hẳn
                          </button>
                          <button className="btn" onClick={() => setConfirmDelete(false)}>Hủy</button>
                        </div>
                      </div>
                    ) : (
                      <div><button className="btn btn-sm btn-do" onClick={() => setConfirmDelete(true)}>
                        <Icon name="trash" size="sm" /> Xoá công việc
                      </button></div>
                    )}
                  </div>
                </>
              ) : null}

              <hr className="sep" />

              <div className="col g8">
                <div className="lbl">Lịch sử trạng thái</div>
                <div className="tl">
                  {history.length === 0 ? <p className="small muted">Chưa có thay đổi nào.</p> : null}
                  {history.map((item) => (
                    <div key={item.id} className="tli">
                      <div className="tdot"><Icon name="swap" size="sm" /></div>
                      <div className="tb">
                        <div className="tt">{statusMeta(item.oldStatus).label} → {statusMeta(item.newStatus).label}</div>
                        <div className="tm">{item.changedByName} · {formatDateTime(item.changedAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </Shell>
  );
}
