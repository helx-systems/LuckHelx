'use client';

import React from 'react';
import { useI18n } from './I18nProvider';
import { IconClose, IconLogo } from './Icons';
import Modal from './Modal';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function HelpModal({ isOpen, onClose }: HelpModalProps) {
  const { t } = useI18n();
  if (!isOpen) return null;

  return (
    <Modal onClose={onClose}>
      <div className="modal-dialog" style={{ maxWidth: '580px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <IconLogo size={26} />
            <h2 style={{ fontSize: 'var(--text-xl)', margin: 0 }}>{t('help.title')}</h2>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.25rem',
            }}
            aria-label={t('help.close')}
          >
            <IconClose size={20} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            color: 'var(--text-main)',
            fontSize: 'var(--text-md)',
            lineHeight: 1.6,
          }}
        >
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <div
              style={{
                background: 'var(--accent-primary)',
                color: 'var(--on-accent)',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              1
            </div>
            <div>
              <strong
                style={{ fontSize: 'var(--text-md)', display: 'block', marginBottom: '0.25rem' }}
              >
                {t('help.s1.title')}
              </strong>
              {t('help.s1.body')}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <div
              style={{
                background: 'var(--accent-primary)',
                color: 'var(--on-accent)',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              2
            </div>
            <div>
              <strong
                style={{ fontSize: 'var(--text-md)', display: 'block', marginBottom: '0.25rem' }}
              >
                {t('help.s2.title')}
              </strong>
              {t('help.s2.body')} <strong>XP</strong> {t('help.s2.tail')}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <div
              style={{
                background: 'var(--accent-primary)',
                color: 'var(--on-accent)',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              3
            </div>
            <div>
              <strong
                style={{ fontSize: 'var(--text-md)', display: 'block', marginBottom: '0.25rem' }}
              >
                {t('help.s3.title')}
              </strong>
              {t('help.s3.body')} <strong>{t('help.s3.shop')}</strong> {t('help.s3.mid')}{' '}
              <strong>{t('help.s3.chests')}</strong>.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <div
              style={{
                background: 'var(--accent-primary)',
                color: 'var(--on-accent)',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              4
            </div>
            <div>
              <strong
                style={{ fontSize: 'var(--text-md)', display: 'block', marginBottom: '0.25rem' }}
              >
                {t('help.s4.title')}
              </strong>
              {t('help.s4.body')} <strong>{t('help.s4.streak')}</strong> {t('help.s4.mid')}{' '}
              <strong>{t('help.s4.ach')}</strong> {t('help.s4.tail')}
            </div>
          </div>
        </div>

        <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose} style={{ width: 'auto' }}>
            {t('help.ok')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
