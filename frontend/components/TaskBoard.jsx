'use client';

import { useMemo, useState } from 'react';
import { Icon } from './Icon.jsx';
import { allowedTransitions, dueMeta, moveLabel, priorityMeta, statusMeta, avatarClass, initials } from '../lib/constants.mjs';
import { useToast } from './ToastProvider.jsx';

const COLUMNS = ['todo', 'doing', 'review', 'done'];

/* Bảng Kanban */
export default function TaskBoard({
  tasks,
  canManage,
  canApprove,
  canChangeStatus = true,
  canCreate = true,
  onStatusChange,
  onOpen,
  onCreate,
}) {
  const { push } = useToast();
  const [dragId, setDragId] = useState(null);
  const [overColumn, setOverColumn] = useState(null);
  const effectiveApprove = canApprove ?? canManage;

  const grouped = useMemo(() => {
    const map = Object.fromEntries(COLUMNS.map((column) => [column, []]));
    for (const task of tasks) {
      if (map[task.status]) map[task.status].push(task);
    }
    return map;
  }, [tasks]);

  const drop = async (column) => {
    setOverColumn(null);
    if (!dragId) return;
    const task = tasks.find((item) => item.id === dragId);
    setDragId(null);
    if (!task || task.status === column) return;
    if (!canChangeStatus) {
      push('Bạn không có quyền đổi trạng thái công việc.', 'warn');
      return;
    }
    const result = await onStatusChange(task, column);
    if (result === 'denied') {
      push(`Không thể chuyển từ ${statusMeta(task.status).label} sang ${statusMeta(column).label}.`, 'warn');
    }
  };

  return (
    <div className="kb" aria-label="Bảng công việc dạng cột (Trello)">
      {COLUMNS.map((column) => {
        const meta = statusMeta(column);
        const list = grouped[column];
        return (
          <section
            key={column}
            className={`kcol${overColumn === column ? ' over' : ''}`}
            aria-label={meta.label}
            onDragOver={(event) => { if (canChangeStatus) { event.preventDefault(); setOverColumn(column); } }}
            onDragLeave={() => setOverColumn(null)}
            onDrop={() => drop(column)}
          >
            <div className="kcol-h">
              <span className={`dot ${dotClass(column)}`} />
              {meta.label}
              <span className="cnt">{list.length}</span>
            </div>

            {list.map((task) => {
              const due = dueMeta(task.dueAt, task.status);
              const priority = priorityMeta(task.priority);
              const targets = canChangeStatus ? allowedTransitions(task.status, effectiveApprove) : [];
              return (
                <article
                  key={task.id}
                  className={`kcard${task.status === 'done' ? '' : due.cls.includes('bad') ? ' late' : ''}${dragId === task.id ? ' dragging' : ''}`}
                  draggable={canChangeStatus && task.status !== 'done'}
                  onDragStart={() => setDragId(task.id)}
                  onDragEnd={() => { setDragId(null); setOverColumn(null); }}
                >
                  <div className="kmeta">
                    <span className={`pri ${priority.cls}`}>{priority.label}</span>
                    <span className="row g6">
                      {task.attachmentCount > 0 ? (
                        <span className="small muted num row g4" title={`${task.attachmentCount} minh chứng`}>
                          <Icon name="clip" size="sm" />{task.attachmentCount}
                        </span>
                      ) : null}
                      {task.commitCount > 0 ? (
                        <span className="small muted num row g4" title={`${task.commitCount} commit liên kết`}>
                          <Icon name="git-commit" size="sm" />{task.commitCount}
                        </span>
                      ) : null}
                      <span className="kcode">{task.code}</span>
                    </span>
                  </div>
                  <button type="button" className="kt" onClick={() => onOpen(task)}>{task.title}</button>
                  <div className="kmeta">
                    <span className="row g6">
                      {task.assigneeName ? (
                        <>
                          <span className={`av av-sm ${avatarClass(task.assigneeId)}`}>{initials(task.assigneeName)}</span>
                          <span className="small ell">{task.assigneeName}</span>
                        </>
                      ) : (
                        <span className="small muted">Chưa giao</span>
                      )}
                    </span>
                    <span className={due.cls}>
                      <Icon name={due.icon} size="sm" /> {due.text}
                    </span>
                  </div>
                  {targets.length > 0 ? (
                    <div className="moveto">
                      {targets.map((target) => (
                        <button key={target} type="button" className="btn btn-xs" onClick={() => onStatusChange(task, target)} title={`Chuyển sang ${statusMeta(target).label}`}>
                          {moveLabel(task.status, target)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}

            {list.length === 0 ? (
              <div className="kempty">
                {column === 'todo' && canCreate ? (
                  <button type="button" className="btn btn-sm" onClick={onCreate}>Thêm công việc</button>
                ) : (
                  'Chưa có công việc'
                )}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function dotClass(column) {
  return { todo: 't-muted', doing: 't-pri', review: 't-warn', done: 't-ok' }[column] ?? 't-muted';
}
