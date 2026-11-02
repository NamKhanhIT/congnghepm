'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { formatDateTime } from '../lib/constants.mjs';

// Minh chứng hoàn thành công việc: ảnh hoặc tệp đính kèm.
// Khi báo hoàn thành (chuyển sang chờ duyệt) phải có ít nhất một minh chứng.
const MAX_BYTES = 8 * 1024 * 1024;

function humanSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function EvidencePanel({ taskId, canUpload, canDelete, onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const rows = await api.get(`/tasks/${taskId}/attachments`);
      setItems(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (file) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_BYTES) {
      setError(`Tệp vượt quá giới hạn ${humanSize(MAX_BYTES)}.`);
      return;
    }

    setUploading(true);
    try {
      const buffer = await file.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buffer);
      // Chuyển sang base64 theo lô để không tràn stack với tệp lớn.
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      const contentBase64 = btoa(binary);

      await api.post(`/tasks/${taskId}/attachments`, {
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        contentBase64,
        note: note.trim(),
      });
      setNote('');
      if (inputRef.current) inputRef.current.value = '';
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const remove = async (item) => {
    setError('');
    try {
      await api.delete(`/tasks/${taskId}/attachments/${item.id}`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="col g12">
      <div className="row-b wrap g8">
        <div className="lbl">
          Minh chứng hoàn thành
          {items.length > 0 ? <span className="pmx-cnt">{items.length}</span> : null}
        </div>
        {canUpload ? (
          <button type="button" className="btn btn-sm btn-g" onClick={() => inputRef.current?.click()}>
            <Icon name="upload" size="sm" /> Thêm ảnh hoặc tệp
          </button>
        ) : null}
      </div>

      {canUpload ? (
        <div className="col g8">
          <input
            ref={inputRef}
            type="file"
            className="sr"
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.txt"
            onChange={(event) => upload(event.target.files?.[0])}
          />
          <input
            className="input"
            placeholder="Ghi chú cho minh chứng (không bắt buộc)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            aria-label="Ghi chú minh chứng"
          />
          {uploading ? <p className="hint"><Icon name="refresh" size="sm" /> Đang tải lên…</p> : null}
        </div>
      ) : null}

      {error ? <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div> : null}

      {loading ? <div className="skel" style={{ height: 60 }} /> : null}

      {!loading && items.length === 0 ? (
        <p className="hint">
          {canUpload
            ? 'Chưa có minh chứng. Báo hoàn thành cần đính kèm ít nhất một ảnh hoặc tệp.'
            : 'Chưa có minh chứng nào cho công việc này.'}
        </p>
      ) : null}

      {items.length > 0 ? (
        <ul className="ev-list">
          {items.map((item) => (
            <li key={item.id} className="ev-item">
              {item.kind === 'image' ? (
                <a href={`/api/tasks/${taskId}/attachments/${item.id}`} target="_blank" rel="noreferrer noopener" className="ev-thumb">
                  <img src={`/api/tasks/${taskId}/attachments/${item.id}`} alt={item.fileName} loading="lazy" />
                </a>
              ) : (
                <a href={`/api/tasks/${taskId}/attachments/${item.id}`} target="_blank" rel="noreferrer noopener" className="ev-thumb ev-thumb-file">
                  <Icon name="file" size="lg" />
                </a>
              )}

              <div className="grow">
                <a
                  href={`/api/tasks/${taskId}/attachments/${item.id}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="ev-name ell"
                >
                  {item.fileName}
                </a>
                <div className="small muted">
                  {humanSize(item.sizeBytes)} · {item.uploadedByName ?? 'Không rõ'} · {formatDateTime(item.createdAt)}
                </div>
                {item.note ? <div className="small ev-note">{item.note}</div> : null}
              </div>

              {canDelete ? (
                <button type="button" className="btn btn-ic btn-g btn-sm" onClick={() => remove(item)} aria-label={`Xoá ${item.fileName}`}>
                  <Icon name="trash" size="sm" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
