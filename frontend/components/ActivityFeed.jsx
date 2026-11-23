'use client';

// Danh sách hoạt động gần đây dùng chung
import { Avatar, StatusPill } from './Bits.jsx';
import { formatDateTime } from '../lib/constants.mjs';
import { relativeTime } from '../lib/ui.mjs';

export default function ActivityFeed({ items, onOpenTask, showProject = false }) {
  return (
    <ol className="afeed">
      {items.map((a) => (
        <li key={a.id} className="afeed-i">
          <Avatar id={a.actorId} name={a.actorName} />
          <div className="afeed-c">
            <p className="afeed-t">
              <b>{a.actorName}</b> chuyển{' '}
              <button type="button" className="afeed-code mono" onClick={() => onOpenTask(a)}>{a.projectCode}-{a.number}</button>
              {' '}sang <StatusPill status={a.newStatus} />
            </p>
            <p className="afeed-s">
              <span className="afeed-n">{showProject ? `${a.projectName}: ` : ''}{a.title}</span>
              <time className="afeed-w" dateTime={a.changedAt} title={formatDateTime(a.changedAt)}>{relativeTime(a.changedAt)}</time>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
