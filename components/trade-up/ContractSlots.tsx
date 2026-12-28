'use client';

import { useI18n } from '@/components/I18nProvider';

/** Las 10 casillas del contrato. */
export default function ContractSlots({
  slots,
  gradeHex,
  onRemove,
  onClear,
}: {
  slots: { name: string; image: string | null }[];
  gradeHex: string;
  onRemove: (index: number) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.5rem',
        }}
      >
        <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
          {t('tu.inContract', { n: slots.length })}
        </span>
        {slots.length > 0 && (
          <button
            type="button"
            className="nav-link"
            style={{ fontSize: 'var(--text-xs)', padding: 0 }}
            onClick={onClear}
          >
            {t('tu.clear')}
          </button>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '0.5rem',
        }}
      >
        {Array.from({ length: 10 }).map((_, index) => {
          const item = slots[index];
          const isFilled = index < slots.length;

          return (
            <button
              type="button"
              key={index}
              disabled={!isFilled}
              onClick={() => isFilled && onRemove(index)}
              style={{
                height: '84px',
                borderRadius: 'var(--radius)',
                border: isFilled ? `1px solid ${gradeHex}` : '1px dashed var(--border)',
                background: isFilled ? 'var(--bg-card)' : 'transparent',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.25rem',
                textAlign: 'center',
                cursor: isFilled ? 'pointer' : 'default',
                position: 'relative',
                width: '100%',
                color: 'inherit',
                font: 'inherit',
              }}
              aria-label={
                isFilled
                  ? t('tu.slotFilled', { n: index + 1, name: item.name })
                  : t('tu.slotEmpty', { n: index + 1 })
              }
              title={isFilled ? t('tu.slotRemove', { name: item.name }) : undefined}
            >
              {isFilled ? (
                <>
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      style={{
                        maxHeight: '42px',
                        maxWidth: '100%',
                        objectFit: 'contain',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 'var(--text-xs)' }}>{t('tu.skin')}</span>
                  )}
                  <span
                    style={{
                      fontSize: 'var(--text-xs)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '100%',
                      marginTop: '0.25rem',
                    }}
                  >
                    {item.name}
                  </span>
                  <span
                    style={{
                      position: 'absolute',
                      top: '2px',
                      right: '2px',
                      fontSize: 'var(--text-xs)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    &times;
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                  {index + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
