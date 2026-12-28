'use client';

import { useI18n } from '@/components/I18nProvider';
import Modal from '@/components/Modal';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import { getCs2Grade } from '@/lib/cs2-grade';
import type { UpgradeResult } from '@/lib/upgrade';
import Approx from './Approx';

export default function UpgradeVictoryModal({
  item,
  approx,
  onClose,
}: {
  item: UpgradeResult['targetItem'];
  approx: boolean;
  onClose: () => void;
}) {
  const { t, fmtXp } = useI18n();
  return (
    <Modal
      onClose={onClose}
      closeOnBackdrop={false}
      style={{ background: 'rgba(0,0,0,0.82)', padding: '1rem' }}
    >
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '2rem 1.5rem',
          maxWidth: '420px',
          width: '100%',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontSize: 'var(--text-sm)',
            fontWeight: 600,
            color: 'var(--accent-primary)',
            marginBottom: '0.5rem',
          }}
        >
          {t('upg.victory')}
        </div>

        <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 0.5rem' }}>{item.name}</h2>

        <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center' }}>
          <SkinGradeBadge item={item} size="md" showDot />
        </div>

        {item.image && (
          <div
            className="prize-stage stage-dark"
            style={{ '--light': getCs2Grade(item).hex } as React.CSSProperties}
          >
            <div className="wheel-rays" />
            <img src={item.image} alt={item.name} />
          </div>
        )}

        <div
          style={{
            fontSize: 'var(--text-md)',
            color: 'var(--accent-xp)',
            fontWeight: 600,
            marginBottom: '1.25rem',
          }}
        >
          {approx && <Approx />}
          {fmtXp(item.valueCents)} XP
        </div>

        <p
          style={{
            fontSize: 'var(--text-sm)',
            color: 'var(--text-muted)',
            marginBottom: '1.5rem',
          }}
        >
          {t('upg.inInventory')}
        </p>

        <button
          className="btn"
          onClick={onClose}
          style={{
            width: '100%',
            padding: '0.75rem',
            fontSize: 'var(--text-md)',
            fontWeight: 600,
          }}
        >
          {t('upg.continue')}
        </button>
      </div>
    </Modal>
  );
}
