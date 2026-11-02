'use client';

import { useMemo, useState } from 'react';
import { Icon } from './Icon.jsx';
import { allowedTransitions, dueMeta, priorityMeta, statusMeta, avatarClass, initials } from '../lib/constants.mjs';
import { useToast } from './ToastProvider.jsx';

const COLUMNS = ['todo', 'doing', 'review', 'done'];

/** Bảng công việc dạng cột (Trello): kéo thả hoặc dùng nút chuyển trạng thái trên thẻ. */
export default function TaskBoard({ tasks, canManage, onStatusChange, onOpen, onCreate }) {
  const { push } = useToast();
  const [dragId, setDragId] = useState(null);
  const [overColumn, setOverColumn] = useState(null);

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
            onDragOver={(event) => { event.preventDefault(); setOverColumn(column); }}
            onDragLeave={() => setOverColumn(null)}
            onDrop={() => drop(column)}
          >
            <div className="kcol-h">
              <span className={`dot ${dotClass(column)}`} />
              {meta.label}
              <span className="cnt">{list.length}</span>
            </div>

            {list.map((task) => {
              const due = dueMeta(task.dueAt);
              const priority = priorityMeta(task.priority);
              // Chỉ hiện nút chuyển trạng thái mà server thực sự cho phép.
              const targets = allowedTransitions(task.status, canManage);
              return (
                <article
                  key={task.id}
                  className={`kcard${task.status === 'done' ? '' : due.cls.includes('bad') ? ' late' : ''}${dragId === task.id ? ' dragging' : ''}`}
                  draggable
                  onDragStart={() => setDragId(task.id)}
                  onDragEnd={() => { setDragId(null); setOverColumn(null); }}
                >
                  <div className="kmeta">
                    <span className={`pri ${priority.cls}`}>{priority.label}</span>
                    <span className="kcode">{task.code}</span>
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
                        <button key={target} type="button" className="btn btn-xs" onClick={() => onStatusChange(task, target)}>
                          {statusMeta(target).label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}

            {list.length === 0 ? (
              <div className="kempty">
                {column === 'todo' ? (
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
