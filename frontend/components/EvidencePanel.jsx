'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { formatDateTime } from '../lib/constants.mjs';
import { checkFile, DEFAULT_POLICY, fileToBase64, humanSize, loadFilePolicy } from '../lib/files.mjs';

// Minh chứng hoàn thành công việc: ảnh hoặc tệp đính kèm.
// Khi báo hoàn thành (chuyển sang chờ duyệt) phải có ít nhất một minh chứng.
// canDelete (prop) = có quyền "attachment.delete"; ngoài ra máy chủ trả canDelete cho từng tệp
// (người tải lên được xoá tệp của mình khi công việc chưa hoàn thành).
export default function EvidencePanel({ taskId, canUpload, canDelete, onChanged }) {
  const [items, setItems] = useState([]);
  const [policy, setPolicy] = useState(DEFAULT_POLICY);
  const [loading, setLoading] = useState(true);
  const [queue, setQueue] = useState([]); // [{ name, state: 'pending'|'done'|'error', message }]
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const rows = await api.get(`/tasks/${taskId}/attachments`);
      setItems(Array.isArray(rows) ? rows : []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    load();
    loadFilePolicy().then(setPolicy);
  }, [load]);

  const uploading = queue.some((item) => item.state === 'pending');
  const usedBytes = items.reduce((sum, item) => sum + (item.sizeBytes ?? 0), 0);

  const uploadMany = async (fileList) => {
    const files = Array.from(fileList ?? []);
    if (files.length === 0) return;
    setError('');

    const room = policy.maxFilesPerTask - items.length;
    if (files.length > room) {
      setError(`Mỗi công việc tối đa ${policy.maxFilesPerTask} tệp (còn chỗ cho ${Math.max(0, room)} tệp).`);
      return;
    }

    const entries = files.map((file) => ({
      file,
      name: file.name,
      state: 'pending',
      message: checkFile(file, { maxBytes: policy.maxFileBytes, extensions: policy.allowedExtensions }),
    }));
    for (const entry of entries) if (entry.message) entry.state = 'error';
    setQueue(entries.map(({ name, state, message }) => ({ name, state, message })));

    let budget = policy.maxBytesPerTask - usedBytes;
    let anyDone = false;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry.state === 'error') continue;
      if (entry.file.size > budget) {
        entry.state = 'error';
        entry.message = `Vượt tổng dung lượng ${humanSize(policy.maxBytesPerTask)} của công việc.`;
      } else {
        try {
          const contentBase64 = await fileToBase64(entry.file);
          await api.post(`/tasks/${taskId}/attachments`, {
            fileName: entry.file.name,
            contentType: entry.file.type || 'application/octet-stream',
            contentBase64,
            note: note.trim(),
          });
          entry.state = 'done';
          entry.message = '';
          budget -= entry.file.size;
          anyDone = true;
        } catch (err) {
          entry.state = 'error';
          entry.message = err.message;
        }
      }
      setQueue(entries.map(({ name, state, message }) => ({ name, state, message })));
    }

    if (inputRef.current) inputRef.current.value = '';
    if (anyDone) {
      setNote('');
      await load();
      onChanged?.();
    }
    // Tự ẩn danh sách tiến trình nếu mọi tệp đều thành công.
    if (entries.every((entry) => entry.state === 'done')) setTimeout(() => setQueue([]), 1500);
  };

  const remove = async (item) => {
    setError('');
    setConfirmId(null);
    try {
      await api.delete(`/tasks/${taskId}/attachments/${item.id}`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (!canUpload || uploading) return;
    uploadMany(event.dataTransfer?.files);
  };

  const fileUrl = (item, download = false) =>
    `/api/tasks/${taskId}/attachments/${item.id}${download ? '?download=1' : ''}`;

  return (
    <div className="col g12">
      <div className="row-b wrap g8">
        <div className="lbl">
          Minh chứng hoàn thành
          {items.length > 0 ? <span className="pmx-cnt">{items.length}</span> : null}
        </div>
        {canUpload ? (
          <button type="button" className="btn btn-sm btn-g" disabled={uploading} onClick={() => inputRef.current?.click()}>
            <Icon name="upload" size="sm" /> Thêm ảnh hoặc tệp
          </button>
        ) : null}
      </div>

      {canUpload ? (
        <div className="col g8">
          <div
            className={`ev-drop${dragging ? ' is-over' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !uploading && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click(); }}
            aria-label="Kéo thả tệp vào đây hoặc bấm để chọn tệp"
          >
            <Icon name="upload" size="sm" />
            <span>Kéo thả tệp vào đây hoặc bấm để chọn (được chọn nhiều tệp)</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            className="sr"
            multiple
            accept={policy.allowedExtensions.join(',')}
            onChange={(event) => uploadMany(event.target.files)}
          />
          <input
            className="input"
            placeholder="Ghi chú cho minh chứng (không bắt buộc)"
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
            aria-label="Ghi chú minh chứng"
          />
          <p className="hint">
            Tối đa {humanSize(policy.maxFileBytes)}/tệp, {policy.maxFilesPerTask} tệp và {humanSize(policy.maxBytesPerTask)}/công việc
            (đã dùng {humanSize(usedBytes)}). Loại tệp: {policy.allowedExtensions.join(' ')}.
          </p>
        </div>
      ) : null}

      {queue.length > 0 ? (
        <ul className="ev-queue" aria-live="polite">
          {queue.map((item, index) => (
            <li key={`${item.name}-${index}`} className={`ev-q ev-q-${item.state}`}>
              <Icon name={item.state === 'done' ? 'check' : item.state === 'error' ? 'alert' : 'refresh'} size="sm" />
              <span className="ell">{item.name}</span>
              {item.message ? <span className="small">— {item.message}</span> : null}
            </li>
          ))}
        </ul>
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
          {items.map((item) => {
            const deletable = item.canDelete ?? canDelete;
            return (
              <li key={item.id} className="ev-item">
                <a href={fileUrl(item)} target="_blank" rel="noreferrer noopener" className={`ev-thumb${item.kind === 'image' ? '' : ' ev-thumb-file'}`}>
                  {item.kind === 'image'
                    ? <img src={fileUrl(item)} alt={item.fileName} loading="lazy" />
                    : <Icon name="file" size="lg" />}
                </a>

                <div className="grow">
                  <a href={fileUrl(item)} target="_blank" rel="noreferrer noopener" className="ev-name ell">
                    {item.fileName}
                  </a>
                  <div className="small muted">
                    {humanSize(item.sizeBytes)} · {item.uploadedByName ?? 'Không rõ'} · {formatDateTime(item.createdAt)}
                  </div>
                  {item.note ? <div className="small ev-note">{item.note}</div> : null}
                </div>

                <a className="btn btn-ic btn-g btn-sm" href={fileUrl(item, true)} aria-label={`Tải về ${item.fileName}`} title="Tải về">
                  <Icon name="download" size="sm" />
                </a>
                {deletable ? (
                  confirmId === item.id ? (
                    <span className="row g4">
                      <button type="button" className="btn btn-sm btn-d" onClick={() => remove(item)}>Xoá</button>
                      <button type="button" className="btn btn-sm" onClick={() => setConfirmId(null)}>Huỷ</button>
                    </span>
                  ) : (
                    <button type="button" className="btn btn-ic btn-g btn-sm" onClick={() => setConfirmId(item.id)} aria-label={`Xoá ${item.fileName}`} title="Xoá">
                      <Icon name="trash" size="sm" />
                    </button>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
