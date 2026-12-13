'use client';

import { useMemo, useState } from 'react';
import { Icon } from './Icon.jsx';
import { allowedTransitions, dueMeta, itemTypeMeta, priorityMeta, statusMeta, avatarClass, initials } from '../lib/constants.mjs';
import { useToast } from './ToastProvider.jsx';

const COLUMNS = ['todo', 'doing', 'review', 'done'];

/* Bảng Kanban */
export default function TaskBoard({ tasks, canApprove, onStatusChange, onOpen, onCreate }) {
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
              const due = dueMeta(task.dueAt, task.status);
              const priority = priorityMeta(task.priority);
              // Trạng thái có thể chuyển
              const targets = allowedTransitions(task.status, canApprove);
              const type = itemTypeMeta(task.itemType);
              return (
                <article
                  key={task.id}
                  className={`kcard${task.status === 'done' ? '' : due.cls.includes('bad') ? ' late' : ''}${dragId === task.id ? ' dragging' : ''}`}
                  draggable
                  onDragStart={(event) => {
                    // Firefox chỉ cho kéo khi có dữ liệu trong dataTransfer
                    event.dataTransfer.setData('text/plain', task.id);
                    event.dataTransfer.effectAllowed = 'move';
                    setDragId(task.id);
                  }}
                  onDragEnd={() => { setDragId(null); setOverColumn(null); }}
                >
                  <div className="kmeta">
                    <span className="row g6">
                      <span className={`pri ${priority.cls}`}>{priority.label}</span>
                      <span className={`badge ${type.badge}`} title={type.label}><Icon name={type.icon} size="sm" /></span>
                      {task.storyPoints != null ? <span className="badge b-neu num" title="Story point">{task.storyPoints} điểm</span> : null}
                    </span>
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

// Nhãn hành động khi chuyển trạng thái
function moveLabel(from, to) {
  if (from === 'todo' && to === 'doing') return 'Bắt đầu';
  if (to === 'review') return 'Gửi duyệt';
  if (to === 'done') return 'Duyệt xong';
  if (from === 'review' && to === 'doing') return 'Trả lại';
  if (to === 'todo') return 'Về chưa làm';
  return `Chuyển sang ${statusMeta(to).label}`;
}

function dotClass(column) {
  return { todo: 't-muted', doing: 't-pri', review: 't-warn', done: 't-ok' }[column] ?? 't-muted';
}
