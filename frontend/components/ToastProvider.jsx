'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Icon } from './Icon.jsx';

const ToastContext = createContext(null);

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast phải nằm trong ToastProvider.');
  return value;
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const remove = useCallback((id) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback((message, tone = 'ok', detail = '') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, message, tone, detail }]);
    setTimeout(() => remove(id), 5200);
  }, [remove]);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.tone}`}>
            <Icon name={iconFor(item.tone)} />
            <div>
              <div>{item.message}</div>
              {item.detail ? <small>{item.detail}</small> : null}
            </div>
            <button type="button" onClick={() => remove(item.id)} aria-label="Đóng thông báo">
              Đóng
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function iconFor(tone) {
  return { ok: 'check-c', err: 'alert', warn: 'warn', info: 'info' }[tone] ?? 'info';
}
