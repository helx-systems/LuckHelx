'use client';

import { useCallback, useState } from 'react';
import { useI18n } from './I18nProvider';
import { IconCheck, IconClose, IconInfo } from './Icons';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export default function Toast({ toasts, onDismiss }: ToastProps) {
  const { t } = useI18n();
  // La region live queda montada aun vacia: un lector solo anuncia cambios en una region que ya existia.
  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item ${toast.type}`}>
          <span style={{ display: 'flex' }}>
            {toast.type === 'success' ? (
              <IconCheck size={18} color="var(--accent-primary)" />
            ) : toast.type === 'error' ? (
              <IconClose size={18} color="var(--error)" />
            ) : (
              <IconInfo size={18} />
            )}
          </span>
          <span style={{ flex: 1, fontSize: 'var(--text-sm)', fontWeight: 500 }}>{toast.text}</span>
          <button
            onClick={() => onDismiss(toast.id)}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: 'var(--text-md)',
              padding: '0 0.25rem',
            }}
            aria-label={t('toast.close')}
          >
            <IconClose size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, text }]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, showToast, dismissToast };
}
