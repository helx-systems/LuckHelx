'use client';

import { useI18n } from './I18nProvider';
import Modal from './Modal';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  isOpen,
  title,
  message,
  confirmText,
  cancelText,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t } = useI18n();
  const confirmLabel = confirmText ?? t('confirm.confirm');
  const cancelLabel = cancelText ?? t('common.cancel');
  if (!isOpen) return null;

  return (
    <Modal onClose={onCancel}>
      <div className="modal-dialog">
        <h3 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>{title}</h3>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.75rem', lineHeight: 1.5 }}>
          {message}
        </p>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={onCancel} style={{ width: 'auto' }}>
            {cancelLabel}
          </button>
          <button className="btn" onClick={onConfirm} style={{ width: 'auto' }}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
