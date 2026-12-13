'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { DateTimeField } from '../lib/date-fields.mjs';
import { toVnLocalISO, fromVnLocalISO } from '../lib/vn-datetime.mjs';
import { formatDateTime } from '../lib/constants.mjs';

// Nhắc việc của công việc
const INTERVALS = [
  { value: 15, label: '15 phút' },
  { value: 30, label: '30 phút' },
  { value: 60, label: '1 giờ' },
  { value: 120, label: '2 giờ' },
  { value: 240, label: '4 giờ' },
  { value: 480, label: '8 giờ' },
  { value: 1440, label: '1 ngày' },
];

const vnTime = (value) => formatDateTime(value);

function beforeLabel(minutes) {
  if (minutes % 1440 === 0) return `${minutes / 1440} ngày`;
  if (minutes % 60 === 0) return `${minutes / 60} giờ`;
  return `${minutes} phút`;
}

export default function ReminderPanel({ taskId, disabled }) {
  const [rule, setRule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      setRule(await api.get(`/tasks/${taskId}/reminder`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (next) => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.put(`/tasks/${taskId}/reminder`, {
        enabled: next.enabled,
        intervalMinutes: next.intervalMinutes,
        startAt: next.startAt ?? null,
        clearStart: !next.startAt,
      });
      setRule(updated);
    } catch (err) {
      setError(err.message);
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="skel" style={{ height: 40 }} />;
  if (!rule) return error ? <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div> : null;

  const noDue = !rule.dueAt;
  const overdue = rule.dueAt && new Date(rule.dueAt) < new Date();
  const showHint = noDue || !rule.enabled;

  return (
    <div className="col g12">
      <div className="row-b wrap g8">
        <div className="lbl" id="rm-switch-label">
          <Icon name="bell-ring" size="sm" /> Nhắc việc theo chu kỳ
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={rule.enabled}
            aria-labelledby="rm-switch-label"
            aria-describedby={showHint ? 'rm-switch-hint' : undefined}
            disabled={disabled || busy || (overdue && !rule.enabled)}
            onChange={(event) => save({ ...rule, enabled: event.target.checked })}
          />
          <span className="switch-t" aria-hidden="true" />
          <span className="sr">{rule.enabled ? 'Đang bật' : 'Đang tắt'}</span>
        </label>
      </div>

      {error ? <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div> : null}

      {rule.enabled ? (
        <div className="fgrid">
          <div className="field">
            <label className="lbl" htmlFor="rm-interval">Chu kỳ nhắc</label>
            <select
              id="rm-interval"
              className="select"
              value={rule.intervalMinutes}
              disabled={busy}
              onChange={(event) => save({ ...rule, intervalMinutes: Number(event.target.value) })}
            >
              {INTERVALS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="lbl" htmlFor="rm-start">Bắt đầu nhắc từ</label>
            <DateTimeField
              id="rm-start"
              value={toVnLocalISO(rule.startAt)}
              disabled={busy}
              onChange={(event) => save({
                ...rule,
                startAt: event.target.value ? fromVnLocalISO(event.target.value) : null,
              })}
            />
            <div className="hint">Để trống = theo cài đặt tài khoản. Giờ Việt Nam.</div>
          </div>
        </div>
      ) : null}

      {showHint ? (
        <p className="hint" id="rm-switch-hint">
          {noDue
            ? 'Nhắc theo chu kỳ sẽ bắt đầu khi công việc có hạn chót.'
            : overdue
            ? 'Công việc đã quá hạn nên không nhắc theo chu kỳ nữa; nhắc quá hạn vẫn chạy tự động.'
            : 'Bật để nhận thông báo nhắc lại công việc này theo chu kỳ đã chọn cho đến hạn chót.'}
        </p>
      ) : null}

      <div className="rm-meta">
        {rule.dueAt ? <span>Hạn chót: <b>{vnTime(rule.dueAt)}</b>{overdue ? ' (đã quá hạn)' : ''}</span> : null}
        {rule.enabled && rule.nextAt ? <span>Lần nhắc tới: <b>{vnTime(rule.nextAt)}</b></span> : null}
        {rule.lastSentAt ? <span>Đã nhắc gần nhất: <b>{vnTime(rule.lastSentAt)}</b></span> : null}
      </div>

      <p className="hint">
        <Icon name="info" size="sm" />{' '}
        Tự động: {rule.autoDueSoon ? `nhắc gần hạn trước ${beforeLabel(rule.dueSoonMinutes)}` : 'tắt nhắc gần hạn'}
        {' · '}
        {rule.autoOverdue ? 'nhắc quá hạn mỗi ngày (tối đa 3 ngày)' : 'tắt nhắc quá hạn'}.{' '}
        <Link href="/tai-khoan?tab=thong-bao">Đổi trong cài đặt tài khoản</Link>
      </p>
    </div>
  );
}
