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
import GitHubPanel from '../../../components/GitHubPanel.jsx';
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
  moveLabel,
  priorityMeta,
  statusMeta,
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
  const [history, setHistory] = useState([]);
  const [taskCommits, setTaskCommits] = useState([]);
  const [projectCommits, setProjectCommits] = useState([]);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(false);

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
  const [openTaskId, setOpenTaskId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showSprint, setShowSprint] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', priority: 'medium', assigneeId: '', dueAt: '', sprintId: '' });
  const [selectedListIds, setSelectedListIds] = useState([]);
  const [batchSprintTarget, setBatchSprintTarget] = useState('');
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
    try {
      const [projectDto, memberRows, taskRows, sprintRows] = await Promise.all([
        api.get(`/projects/${projectId}`),
        api.get(`/projects/${projectId}/members`),
        api.get(`/projects/${projectId}/tasks?pageSize=100`),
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
    setConfirmDeleteTask(false);
    setEditForm(null);
    setEditError('');
    if (!openTaskId) {
      setHistory([]);
      setTaskCommits([]);
      return undefined;
    }
    let active = true;
    api.get(`/tasks/${openTaskId}/history`)
      .then((rows) => { if (active) setHistory(rows); })
      .catch(() => { if (active) setHistory([]); });
    api.get(`/tasks/${openTaskId}/commits`)
      .then((rows) => { if (active) setTaskCommits(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setTaskCommits([]); });
    api.get(`/projects/${projectId}/github/commits`)
      .then((rows) => { if (active) setProjectCommits(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setProjectCommits([]); });
    return () => { active = false; };
  }, [openTaskId, projectId]);

  const canManage = project?.role === 'manager';
  const permsLoaded = Object.keys(myPerms).length > 0;
  const can = (key) => (permsLoaded ? Boolean(myPerms[key]) : canManage);

  const canApproveTask = can('task.approve');
  const canChangeTaskStatus = can('task.changeStatus');
  const canAssignTask = can('task.assign');
  const canPriorityTask = can('task.priority');
  const canDeleteTask = can('task.delete');
  const canAssignSprint = can('sprint.assign') || can('task.sprint');
  const canEditProjectMeta = can('project.update') || can('project.rename');
  const canEditSettings = canEditProjectMeta || can('project.settings') || can('project.delete') || can('workspace.moveProject');
  const canUploadEvidence = can('attachment.upload');
  const canDeleteEvidence = can('attachment.delete');
  const canEditTask = openTask
    ? (can('task.editAll') || ((openTask.createdBy === user?.id || openTask.assigneeId === user?.id) && can('task.edit')))
    : false;

  // Trạng thái có thể chuyển
  const nextStatuses = useMemo(
    () => (openTask && canChangeTaskStatus ? allowedTransitions(openTask.status, canApproveTask) : []),
    [openTask, canChangeTaskStatus, canApproveTask],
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
      const body = { title: form.title.trim(), description: form.description.trim() };
      if (canPriorityTask) {
        body.priority = form.priority;
        body.dueAt = form.dueAt ? fromVnLocalISO(form.dueAt) : null;
      }
      if (canAssignTask) {
        body.assigneeId = form.assigneeId || null;
      }
      if (canAssignSprint && form.sprintId) {
        body.sprintId = form.sprintId;
      }
      const created = await api.post(`/projects/${projectId}/tasks`, body);
      setTasks((current) => [...current, created]);
      setForm({ title: '', description: '', priority: 'medium', assigneeId: '', dueAt: '', sprintId: '' });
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

  const updateSprint = async (sprintId, payload) => {
    if (!payload.name?.trim()) { push('Tên sprint không được để trống.', 'warn'); return false; }
    setBusy(true);
    try {
      const updated = await api.patch(`/sprints/${sprintId}`, {
        name: payload.name.trim(),
        goal: (payload.goal ?? '').trim(),
        startDate: payload.startDate,
        endDate: payload.endDate,
      });
      setSprints((current) => current.map((s) => (s.id === updated.id ? updated : s)));
      push('Đã cập nhật sprint', 'ok');
      return true;
    } catch (error) {
      push(error.message, 'err');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const deleteSprint = async (sprintId) => {
    setBusy(true);
    try {
      await api.delete(`/sprints/${sprintId}`);
      push('Đã xoá sprint và đưa công việc về Backlog', 'ok');
      await load();
      return true;
    } catch (error) {
      push(error.message, 'err');
      return false;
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

  const completeSprint = async (sprint, options = { moveUnfinishedTo: 'backlog', targetSprintId: null }) => {
    const remaining = tasks.filter((task) => task.sprintId === sprint.id && task.status !== 'done').length;
    setBusy(true);
    try {
      await api.post(`/sprints/${sprint.id}/complete`, options);
      let msg = 'Đã kết thúc sprint';
      if (remaining > 0) {
        msg = options?.moveUnfinishedTo === 'backlog'
          ? `Đã kết thúc sprint và đưa ${remaining} việc còn dở về Backlog.`
          : options?.moveUnfinishedTo === 'sprint'
            ? `Đã kết thúc sprint và chuyển ${remaining} việc còn dở sang sprint đã chọn.`
            : `Đã kết thúc sprint (${remaining} việc còn dở được giữ lại).`;
      }
      push(msg, 'ok');
      await load();
      return true;
    } catch (error) {
      push(error.message, 'err');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const batchAssignSprint = async (taskIds, sprintId) => {
    if (!taskIds?.length) return false;
    setBusy(true);
    try {
      const res = await api.post(`/projects/${projectId}/sprints/assign-tasks`, {
        taskIds,
        sprintId: sprintId || null,
      });
      push(
        sprintId ? `Đã đưa ${res.updatedCount} công việc vào sprint` : `Đã đưa ${res.updatedCount} công việc về Backlog`,
        'ok',
      );
      await load();
      return true;
    } catch (error) {
      push(error.message, 'err');
      return false;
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

  const changeMemberRole = async (member, role) => {
    try {
      const updated = await api.patch(`/projects/${projectId}/members/${member.userId}/role`, { role });
      setMembers((current) => current.map((m) => (m.userId === updated.userId ? updated : m)));
      push(`Đã đổi vai trò của ${member.fullName} thành ${role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}`, 'ok');
      if (member.userId === user?.id) load();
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
      sprintId: task.sprintId ?? '',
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
      const body = {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        version: openTask.version,
      };
      if (canPriorityTask) {
        body.priority = editForm.priority;
        body.dueAt = editForm.dueAt ? fromVnLocalISO(editForm.dueAt) : null;
        body.clearDueDate = !editForm.dueAt;
      }
      if (canAssignTask) {
        body.assigneeId = editForm.assigneeId || null;
        body.clearAssignee = !editForm.assigneeId;
      }
      if (canAssignSprint) {
        body.sprintId = editForm.sprintId || null;
        body.clearSprint = !editForm.sprintId;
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

  const deleteTask = async (task) => {
    setBusy(true);
    try {
      await api.delete(`/tasks/${task.id}`);
      setTasks((current) => current.filter((t) => t.id !== task.id));
      setOpenTaskId(null);
      setConfirmDeleteTask(false);
      push(`Đã xoá công việc ${task.code}`, 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const linkTaskCommit = async (taskId, commitId) => {
    if (!commitId) return;
    try {
      const added = await api.post(`/tasks/${taskId}/commits`, { commitId });
      setTaskCommits((current) => (current.some((c) => c.id === added.id) ? current : [added, ...current]));
      setTasks((current) => current.map((t) => (t.id === taskId ? { ...t, commitCount: (t.commitCount ?? 0) + 1 } : t)));
      push('Đã liên kết commit với công việc', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const unlinkTaskCommit = async (taskId, commitId) => {
    try {
      await api.delete(`/tasks/${taskId}/commits/${commitId}`);
      setTaskCommits((current) => current.filter((c) => c.id !== commitId));
      setTasks((current) => current.map((t) => (t.id === taskId ? { ...t, commitCount: Math.max(0, (t.commitCount ?? 1) - 1) } : t)));
      push('Đã gỡ liên kết commit', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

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

  const backlog = tasks.filter((task) => !task.sprintId && task.status !== 'done');
  const activeSprint = sprints.find((sprint) => sprint.status === 'active') ?? null;
  const reviewCount = tasks.filter((task) => task.status === 'review').length;
  const sprintName = (id) => sprints.find((sprint) => sprint.id === id)?.name ?? null;
  const assignableSprints = sprints.filter((s) => s.status !== 'completed');

  const toggleListTask = (taskId) => {
    setSelectedListIds((prev) => (prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]));
  };
  const toggleListAll = () => {
    if (selectedListIds.length === filteredTasks.length) setSelectedListIds([]);
    else setSelectedListIds(filteredTasks.map((t) => t.id));
  };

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
            {canApproveTask && reviewCount > 0 ? (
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
            {canEditSettings ? (
              <button
                className="btn btn-sm"
                onClick={() => {
                  setShowSettings((value) => {
                    const next = !value;
                    if (next) setEditProject({ name: project.name, description: project.description ?? '' });
                    return next;
                  });
                }}
              >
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
        {VIEWS.filter((item) => {
          if (item.value === 'permissions') return can('member.viewPermissions');
          if (item.value === 'github') return can('github.view');
          if (item.value === 'sprint') return can('sprint.view');
          return true;
        }).map((item) => (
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
          onOpenTask={(id) => setOpenTaskId(id)} onGo={setView} canManage={can('sprint.create') || can('sprint.start')} />
      ) : null}

      {view === 'reports' ? (
        <ProjectReports project={project} tasks={tasks} members={members} sprints={sprints} />
      ) : null}

      {showSettings && canEditSettings ? (
        <section className="card" ref={settingsRef}>
          <div className="card-h"><div className="card-t"><Icon name="settings" /> Tuỳ biến dự án</div></div>
          <div className="card-b col g16">
            {canEditProjectMeta ? (
              <>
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
                    onClick={saveProject}
                  >
                    <Icon name="check" size="sm" /> Lưu thay đổi
                  </button>
                  <button className="btn" onClick={() => setShowSettings(false)}>Đóng</button>
                </div>
              </>
            ) : null}

            {can('workspace.moveProject') ? (
              <>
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
              </>
            ) : null}

            {can('project.delete') ? (
              <>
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
              </>
            ) : null}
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
                <label className="lbl" htmlFor="t-pri">Ưu tiên</label>
                <select id="t-pri" className="select" value={form.priority} disabled={!canPriorityTask} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  {TASK_PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-assignee">Người phụ trách</label>
                <select id="t-assignee" className="select" value={form.assigneeId} disabled={!canAssignTask} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
                  <option value="">Chưa giao</option>
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>{member.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-sprint">Sprint</label>
                <select id="t-sprint" className="select" value={form.sprintId} disabled={!canAssignSprint} onChange={(e) => setForm({ ...form, sprintId: e.target.value })}>
                  <option value="">Backlog (chưa vào sprint)</option>
                  {assignableSprints.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.status === 'active' ? 'đang chạy' : 'kế hoạch'})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-due">Hạn chót</label>
                <DateTimeField
                  id="t-due"
                  value={form.dueAt}
                  disabled={!canPriorityTask}
                  onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
                />
              </div>
              {(!canPriorityTask || !canAssignTask || !canAssignSprint) ? (
                <p className="hint field full">Một số trường (ưu tiên, hạn chót, phân công, sprint) bị khoá theo quyền hiện tại của bạn.</p>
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
            canApprove={canApproveTask}
            canChangeStatus={canChangeTaskStatus}
            canCreate={can('task.create')}
            onStatusChange={changeStatus}
            onOpen={(task) => setOpenTaskId(task.id)}
            onCreate={() => setShowCreate(true)}
          />
        )
      ) : null}

      {view === 'list' ? (
        <section className="card card-flush" aria-label="Danh sách công việc">
          {canAssignSprint && selectedListIds.length > 0 ? (
            <div className="card-h wrap g8" style={{ background: 'var(--primary-50)' }}>
              <span className="small strong">Đã chọn {selectedListIds.length} công việc</span>
              <div className="row g8 wrap">
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  aria-label="Chọn sprint cần gán hàng loạt"
                  value={batchSprintTarget}
                  onChange={(e) => setBatchSprintTarget(e.target.value)}
                >
                  <option value="">Đưa về Backlog</option>
                  {assignableSprints.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.status === 'active' ? 'đang chạy' : 'kế hoạch'})</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await batchAssignSprint(selectedListIds, batchSprintTarget || null);
                    if (ok) setSelectedListIds([]);
                  }}
                >
                  Áp dụng
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setSelectedListIds([])}>Bỏ chọn</button>
              </div>
            </div>
          ) : null}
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
                    {canAssignSprint ? (
                      <th className="ck">
                        <input
                          type="checkbox"
                          checked={filteredTasks.length > 0 && selectedListIds.length === filteredTasks.length}
                          onChange={toggleListAll}
                          aria-label="Chọn tất cả công việc"
                        />
                      </th>
                    ) : null}
                    <th>Mã</th><th>Công việc</th><th>Người phụ trách</th><th>Trạng thái</th><th>Ưu tiên</th><th>Hạn</th><th>Sprint</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((task) => {
                    const meta = statusMeta(task.status);
                    const priority = priorityMeta(task.priority);
                    const due = dueMeta(task.dueAt, task.status);
                    const checked = selectedListIds.includes(task.id);
                    return (
                      <tr key={task.id} className={checked ? 'sel' : ''}>
                        {canAssignSprint ? (
                          <td className="ck">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleListTask(task.id)}
                              aria-label={`Chọn ${task.code}`}
                            />
                          </td>
                        ) : null}
                        <td className="nw"><span className="mono">{task.code}</span></td>
                        <td className="main">
                          <button type="button" className="btn btn-sm btn-g" style={{ padding: 0, justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => setOpenTaskId(task.id)}>
                            <span className="strong ell">{task.title}</span>
                          </button>
                          <div className="sub row g8 wrap">
                            <span className="clamp2">{task.description || 'Chưa có mô tả.'}</span>
                            {task.attachmentCount > 0 ? <span className="nw"><Icon name="clip" size="sm" /> {task.attachmentCount}</span> : null}
                            {task.commitCount > 0 ? <span className="nw"><Icon name="git-commit" size="sm" /> {task.commitCount}</span> : null}
                          </div>
                        </td>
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
            start: can('sprint.start'),
            complete: can('sprint.complete'),
            assign: canAssignSprint,
          }}
          busy={busy}
          sprintForm={sprintForm}
          setSprintForm={setSprintForm}
          showCreate={showSprint}
          setShowCreate={setShowSprint}
          onCreate={createSprint}
          onUpdate={updateSprint}
          onDelete={deleteSprint}
          onStart={startSprint}
          onComplete={completeSprint}
          onAssign={assignSprint}
          onBatchAssign={batchAssignSprint}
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
                      {can('member.changeRole') ? (
                        <select
                          className="select"
                          style={{ width: 'auto' }}
                          aria-label={`Vai trò của ${member.fullName}`}
                          value={member.role}
                          onChange={(e) => changeMemberRole(member, e.target.value)}
                        >
                          <option value="manager">Trưởng dự án</option>
                          <option value="member">Thành viên</option>
                        </select>
                      ) : (
                        <span className={`badge ${member.role === 'manager' ? 'b-info' : 'b-neu'}`}>
                          {member.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}
                        </span>
                      )}
                      {can('member.remove') ? (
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
            <PermissionMatrix projectId={projectId} canManage={can('member.managePermissions')} onChanged={load} />
          </div>
        </section>
      ) : null}

      {view === 'github' ? (
        <GitHubPanel
          projectId={projectId}
          projectCode={project.code}
          repository={repository}
          tasks={tasks}
          perms={{
            connect: can('github.connect'),
            linkCommit: can('github.linkCommit'),
          }}
          onRepositoryChanged={load}
          onOpenTask={(id) => setOpenTaskId(id)}
        />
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
                      : 'Bạn không có quyền chuyển trạng thái từ bước này.'}
                  </p>
                ) : (
                  <div className="moveto">
                    {nextStatuses.map((target) => (
                      <button
                        key={target}
                        type="button"
                        className="btn btn-sm btn-s"
                        onClick={() => changeStatus(openTask, target)}
                        title={`Chuyển sang ${statusMeta(target).label}`}
                      >
                        {moveLabel(openTask.status, target)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="col g8">
                <div className="row-b">
                  <div className="lbl">Chỉnh sửa công việc</div>
                  <div className="row g8">
                    {!editForm && canEditTask ? (
                      <button className="btn btn-sm" onClick={() => openEdit(openTask)}>
                        <Icon name="edit" size="sm" /> Sửa
                      </button>
                    ) : null}
                    {canDeleteTask ? (
                      <button className="btn btn-sm btn-do" onClick={() => setConfirmDeleteTask((v) => !v)}>
                        <Icon name="trash" size="sm" /> Xoá việc
                      </button>
                    ) : null}
                  </div>
                </div>

                {confirmDeleteTask ? (
                  <div className="banner" style={{ borderColor: 'var(--bad)', background: 'var(--surface-2)' }}>
                    <div className="row-b wrap g8">
                      <span className="small">Xoá vĩnh viễn công việc này kèm minh chứng, nhắc việc và lịch sử?</span>
                      <div className="row g8">
                        <button type="button" className="btn btn-sm" onClick={() => setConfirmDeleteTask(false)}>Huỷ</button>
                        <button type="button" className="btn btn-sm btn-d" disabled={busy} onClick={() => deleteTask(openTask)}>Xác nhận xoá</button>
                      </div>
                    </div>
                  </div>
                ) : null}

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
                        <label className="lbl" htmlFor="e-pri">Ưu tiên</label>
                        <select
                          id="e-pri"
                          className="select"
                          value={editForm.priority}
                          disabled={!canPriorityTask}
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
                          disabled={!canAssignTask}
                          onChange={(e) => setEditForm({ ...editForm, assigneeId: e.target.value })}
                        >
                          <option value="">Chưa giao</option>
                          {members.map((member) => (
                            <option key={member.userId} value={member.userId}>{member.fullName}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label className="lbl" htmlFor="e-sprint">Sprint</label>
                        <select
                          id="e-sprint"
                          className="select"
                          value={editForm.sprintId}
                          disabled={!canAssignSprint}
                          onChange={(e) => setEditForm({ ...editForm, sprintId: e.target.value })}
                        >
                          <option value="">Backlog (chưa vào sprint)</option>
                          {sprints.map((s) => (
                            <option key={s.id} value={s.id} disabled={s.status === 'completed' && s.id !== openTask.sprintId}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label className="lbl" htmlFor="e-due">Hạn chót</label>
                        <DateTimeField
                          id="e-due"
                          value={editForm.dueAt}
                          disabled={!canPriorityTask}
                          onChange={(e) => setEditForm({ ...editForm, dueAt: e.target.value })}
                        />
                      </div>
                    </div>
                    {(!canPriorityTask || !canAssignTask || !canAssignSprint) ? (
                      <p className="hint">Một số trường (ưu tiên, hạn chót, phân công, sprint) bị khoá theo quyền hiện tại của bạn.</p>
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
                canUpload={openTask.status !== 'done' && canUploadEvidence}
                canDelete={canDeleteEvidence}
                onChanged={load}
              />
              </div>

              <hr className="sep" />

              <div className="col g8" aria-label="Commit liên kết">
                <div className="row-b wrap g8">
                  <div className="lbl row g6"><Icon name="git-commit" size="sm" /> Commit liên kết ({taskCommits.length})</div>
                  {can('github.linkCommit') && projectCommits.length > 0 ? (
                    <select
                      className="select"
                      style={{ width: 'auto', maxWidth: 260 }}
                      aria-label="Gắn thêm commit vào công việc"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) linkTaskCommit(openTask.id, e.target.value);
                      }}
                    >
                      <option value="">+ Gắn commit từ repo…</option>
                      {projectCommits
                        .filter((pc) => !taskCommits.some((tc) => tc.id === pc.id))
                        .map((pc) => (
                          <option key={pc.id} value={pc.id}>
                            {pc.sha.slice(0, 7)} · {pc.message.split('\n')[0].slice(0, 45)}
                          </option>
                        ))}
                    </select>
                  ) : null}
                </div>
                {taskCommits.length === 0 ? (
                  <p className="small muted">Chưa có commit nào gắn với công việc này.</p>
                ) : (
                  <ul className="lst">
                    {taskCommits.map((commit) => (
                      <li key={commit.id} className="li" style={{ '--cols': 'minmax(0,1fr) auto' }}>
                        <div className="c">
                          <a className="ttl ell" href={commit.htmlUrl} target="_blank" rel="noreferrer noopener" style={{ display: 'block' }}>
                            {commit.message.split('\n')[0]}
                          </a>
                          <div className="sub row g8 wrap">
                            <span className="mono">{commit.sha.slice(0, 7)}</span>
                            <span>{commit.authorName ?? 'Không rõ'}</span>
                            <span>{formatDateTime(commit.committedAt)}</span>
                            <span className="badge b-neu">
                              {commit.linkSource === 'webhook' ? 'Webhook' : commit.linkSource === 'sync' ? 'Đồng bộ' : 'Thủ công'}
                            </span>
                          </div>
                        </div>
                        {can('github.linkCommit') ? (
                          <button
                            type="button"
                            className="btn btn-xs btn-do"
                            title="Gỡ liên kết commit"
                            onClick={() => unlinkTaskCommit(openTask.id, commit.id)}
                          >
                            <Icon name="x" size="sm" />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <hr className="sep" />

              <ReminderPanel taskId={openTask.id} disabled={openTask.status === 'done' || !can('reminder.manage')} />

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
