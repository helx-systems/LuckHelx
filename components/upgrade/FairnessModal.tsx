'use client';

import { useI18n } from '@/components/I18nProvider';
import { IconShield } from '@/components/Icons';
import Modal from '@/components/Modal';
import type { RevealedSeed } from '@/lib/upgrade';

export interface ActiveSeed {
  serverSeedHash: string;
  clientSeed: string;
  currentNonce: number;
}

export default function FairnessModal({
  activeSeed,
  lastRevealed,
  rotating,
  isSpinning,
  onRotate,
  onClose,
}: {
  activeSeed: ActiveSeed | null;
  lastRevealed: RevealedSeed | null;
  rotating: boolean;
  isSpinning: boolean;
  onRotate: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal onClose={onClose} style={{ background: 'rgba(0,0,0,0.75)', padding: '1rem' }}>
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '1.5rem',
          maxWidth: '500px',
          width: '100%',
        }}
      >
        <h3
          style={{
            fontSize: 'var(--text-lg)',
            marginBottom: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.375rem',
          }}
        >
          <IconShield size={18} /> {t('upg.fairTitle')}
        </h3>
        <p
          style={{
            fontSize: 'var(--text-sm)',
            color: 'var(--text-muted)',
            marginBottom: '1rem',
          }}
        >
          {t('upg.fairIntro')}
        </p>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            fontSize: 'var(--text-sm)',
          }}
        >
          <div>
            <span style={{ color: 'var(--text-muted)' }}>{t('upg.serverSeed')}</span>
            <div
              style={{
                wordBreak: 'break-all',
                background: 'var(--bg)',
                padding: '0.375rem',
                borderRadius: 'var(--radius)',
              }}
            >
              {activeSeed?.serverSeedHash || t('settings.loading')}
            </div>
          </div>

          <div>
            <span style={{ color: 'var(--text-muted)' }}>{t('upg.clientSeed')}</span>
            <div
              style={{
                background: 'var(--bg)',
                padding: '0.375rem',
                borderRadius: 'var(--radius)',
              }}
            >
              {activeSeed?.clientSeed || 'luckhelx_client'}
            </div>
          </div>

          <div>
            <span style={{ color: 'var(--text-muted)' }}>{t('upg.nonce')}</span>
            <div
              style={{
                background: 'var(--bg)',
                padding: '0.375rem',
                borderRadius: 'var(--radius)',
              }}
            >
              {activeSeed?.currentNonce ?? 0}
            </div>
          </div>
        </div>

        {lastRevealed && (
          <div style={{ marginTop: '1rem', fontSize: 'var(--text-sm)' }}>
            <span style={{ color: 'var(--text-muted)' }}>
              {t('upg.lastRevealed', { n: lastRevealed.finalNonce })}
            </span>
            <div
              style={{
                wordBreak: 'break-all',
                background: 'var(--bg)',
                padding: '0.375rem',
                borderRadius: 'var(--radius)',
              }}
            >
              {lastRevealed.serverSeed}
            </div>
            <p style={{ color: 'var(--text-muted)', marginTop: '0.375rem' }}>
              {t('upg.revealedHash', { hash: lastRevealed.serverSeedHash.slice(0, 16) })}
            </p>
          </div>
        )}

        <div
          style={{
            marginTop: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className="btn-action"
            onClick={onRotate}
            disabled={rotating || isSpinning}
            style={{ padding: '0.375rem 1rem' }}
          >
            {rotating ? t('upg.revealing') : t('upg.reveal')}
          </button>
          <button className="btn-action" onClick={onClose} style={{ padding: '0.375rem 1rem' }}>
            {t('upg.close')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
