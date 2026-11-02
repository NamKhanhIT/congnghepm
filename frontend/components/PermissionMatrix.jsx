'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { avatarClass, initials } from '../lib/constants.mjs';

// Ma trận phân quyền chi tiết của dự án.
//
// Bố cục theo ảnh mẫu: mỗi nhóm quyền là một khối, mỗi thành viên là một cột,
// mỗi ô là một quyền có thể bật/tắt riêng cho thành viên đó.
//
// Mỗi ô có ba trạng thái:
//   - có ghi đè  → người dùng đã bật/tắt riêng, hiển thị theo giá trị đó
//   - không ghi đè → kế thừa quyền mặc định của vai trò (manager/member)
//   - quyền nền tảng → luôn bật, không thể tắt
export default function PermissionMatrix({ projectId, canManage, onChanged }) {
  const [matrix, setMatrix] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMatrix(await api.get(`/projects/${projectId}/permissions`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  // Nhóm quyền theo đúng thứ tự backend trả về.
  const grouped = useMemo(() => {
    if (!matrix) return [];
    const map = new Map();
    for (const definition of matrix.definitions) {
      if (!map.has(definition.group)) map.set(definition.group, []);
      map.get(definition.group).push(definition);
    }
    return matrix.groups
      .filter((group) => map.has(group))
      .map((group) => ({ group, items: map.get(group) }));
  }, [matrix]);

  const alwaysGranted = useMemo(
    () => new Set((matrix?.alwaysGranted ?? []).map((key) => key.toLowerCase())),
    [matrix],
  );

  const cellOf = (row, key) => row.permissions.find((cell) => cell.permission === key);

  const toggle = async (row, definition) => {
    const key = `${row.userId}:${definition.key}`;
    const current = cellOf(row, definition.key);
    if (!current || alwaysGranted.has(definition.key.toLowerCase())) return;

    const next = !current.granted;
    setBusyKey(key);

    // Cập nhật ngay để giao diện phản hồi tức thì, hoàn tác nếu server từ chối.
    setMatrix((prev) => ({
      ...prev,
      rows: prev.rows.map((item) =>
        item.userId === row.userId
          ? {
              ...item,
              permissions: item.permissions.map((cell) =>
                cell.permission === definition.key ? { ...cell, granted: next } : cell,
              ),
            }
          : item,
      ),
    }));

    try {
      const granted = [];
      const denied = [];
      // Gửi lại toàn bộ quyền của thành viên sau khi đổi một ô.
      const updated = matrix.rows
        .find((item) => item.userId === row.userId)
        .permissions.map((cell) =>
          cell.permission === definition.key ? { ...cell, granted: next } : cell,
        );
      for (const cell of updated) {
        if (alwaysGranted.has(cell.permission.toLowerCase())) continue;
        (cell.granted ? granted : denied).push(cell.permission);
      }
      await api.put(`/projects/${projectId}/permissions/${row.userId}`, { granted, denied });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
      await load();
    } finally {
      setBusyKey('');
    }
  };

  const resetMember = async (row) => {
    setBusyKey(`${row.userId}:*`);
    try {
      await api.post(`/projects/${projectId}/permissions/reset/${row.userId}`, {});
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  if (loading) {
    return (
      <div className="col g12" aria-busy="true">
        <div className="skel" style={{ height: 28, width: 320 }} />
        <div className="skel" style={{ height: 220 }} />
      </div>
    );
  }

  if (error && !matrix) {
    return (
      <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div>
    );
  }

  const rows = matrix?.rows ?? [];

  return (
    <div className="col g16">
      <div className="row-b wrap g12">
        <div>
          <div className="strong lg">Ma trận phân quyền</div>
          <p className="small muted mt4">
            Quyền mặc định theo vai trò. Bấm vào ô để bật hoặc tắt riêng cho từng thành viên.
          </p>
        </div>
        <div className="row g8 wrap">
          <span className="pmx-legend"><i className="pmx-sw pmx-on" /> Được cấp</span>
          <span className="pmx-legend"><i className="pmx-sw pmx-off" /> Không được cấp</span>
          <span className="pmx-legend"><i className="pmx-sw pmx-inh" /> Theo vai trò</span>
          <span className="pmx-legend"><i className="pmx-sw pmx-lock" /> Không thể tắt</span>
        </div>
      </div>

      {error ? <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div> : null}

      {rows.length === 0 ? (
        <div className="statebox">
          <div className="ei"><Icon name="shield" size="lg" /></div>
          <h3>Chưa có thành viên nào</h3>
          <p>Mời thành viên vào dự án trước khi phân quyền.</p>
        </div>
      ) : (
        <div className="pmx-wrap">
          <table className="pmx">
            <thead>
              <tr>
                <th className="pmx-perm">Quyền</th>
                {rows.map((row) => (
                  <th key={row.userId} className="pmx-user">
                    <span className="pmx-user-h">
                      <span className={`av av-sm ${avatarClass(row.userId)}`}>{initials(row.fullName)}</span>
                      <span className="pmx-user-t">
                        <span className="ell" style={{ display: 'block' }}>{row.fullName}</span>
                        <span className={`pmx-role ${row.role === 'manager' ? 'is-mgr' : ''}`}>
                          {row.role === 'manager' ? 'Trưởng' : 'Thành viên'}
                        </span>
                      </span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grouped.map((group) => (
                <Fragment key={`g-${group.group}`}>
                  <tr className="pmx-grouprow">
                    <th colSpan={rows.length + 1} scope="colgroup">
                      <span className="pmx-group">
                        <Icon name="folder" size="sm" /> {group.group}
                      </span>
                    </th>
                  </tr>
                  {group.items.map((definition) => {
                    const locked = alwaysGranted.has(definition.key.toLowerCase());
                    return (
                      <tr key={definition.key}>
                        <th className="pmx-perm" scope="row">
                          <span className="pmx-plabel">{definition.label}</span>
                          <span className="pmx-pdesc">{definition.description}</span>
                        </th>
                        {rows.map((row) => {
                          const cell = cellOf(row, definition.key);
                          const granted = Boolean(cell?.granted);
                          const key = `${row.userId}:${definition.key}`;
                          const busy = busyKey === key;
                          return (
                            <td key={row.userId} className="pmx-cell">
                              <button
                                type="button"
                                className={`pmx-box${granted ? ' on' : ''}${locked ? ' lock' : ''}`}
                                disabled={!canManage || locked || busy}
                                aria-pressed={granted}
                                title={`${definition.label} — ${row.fullName}${locked ? ' (luôn được cấp)' : ''}`}
                                onClick={() => toggle(row, definition)}
                              >
                                {granted ? <Icon name="check" size="sm" /> : null}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </Fragment>
              ))}

              {canManage ? (
                <tr className="pmx-resetrow">
                  <th className="pmx-perm" scope="row">
                    <span className="pmx-plabel">Đặt lại về mặc định</span>
                    <span className="pmx-pdesc">Xoá toàn bộ ghi đè của một thành viên.</span>
                  </th>
                  {rows.map((row) => (
                    <td key={row.userId} className="pmx-cell">
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={busyKey === `${row.userId}:*`}
                        onClick={() => resetMember(row)}
                      >
                        <Icon name="undo" size="sm" /> Đặt lại
                      </button>
                    </td>
                  ))}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
