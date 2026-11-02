'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { DateTimeField } from '../lib/date-fields.mjs';
import { toVnLocalISO, fromVnLocalISO } from '../lib/vn-datetime.mjs';

// Nhắc việc liên tục cho một công việc của chính người đang đăng nhập.
// Mỗi người tự đặt nhắc cho mình, không áp đặt lên người khác.
const INTERVALS = [
  { value: 30, label: '30 phút' },
  { value: 60, label: '1 giờ' },
  { value: 120, label: '2 giờ' },
  { value: 240, label: '4 giờ' },
  { value: 480, label: '8 giờ' },
  { value: 1440, label: '1 ngày' },
];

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
  if (!rule) return null;

  return (
    <div className="col g12">
      <div className="row-b wrap g8">
        <div className="lbl">
          <Icon name="bell-ring" size="sm" /> Nhắc việc liên tục
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={rule.enabled}
            disabled={disabled || busy}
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
            <div className="hint">Định dạng ngày-tháng-năm, giờ Việt Nam.</div>
          </div>
        </div>
      ) : (
        <p className="hint">Bật để nhận thông báo nhắc lại công việc này theo chu kỳ đã chọn.</p>
      )}

      {rule.dueAt ? (
        <p className="hint">Hạn chót: {new Date(rule.dueAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p>
      ) : null}
    </div>
  );
}
