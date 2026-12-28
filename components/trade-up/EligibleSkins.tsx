'use client';

import { useI18n } from '@/components/I18nProvider';

export interface TradeUpInventoryItem {
  id: string;
  name: string;
  rarity: string | null;
  rarity_color?: string | null;
  chest_id?: string | null;
  image: string | null;
  count: number;
}

/** Inventario que sirve para el grado elegido. */
export default function EligibleSkins({
  items,
  selectedCounts,
  full,
  grade,
  onAdd,
  onRemove,
}: {
  items: TradeUpInventoryItem[];
  selectedCounts: Record<string, number>;
  /** El contrato ya tiene sus 10. */
  full: boolean;
  grade: { name: string; hex: string };
  onAdd: (item: TradeUpInventoryItem) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div>
      <span
        style={{
          display: 'block',
          fontSize: 'var(--text-sm)',
          fontWeight: 600,
          marginBottom: '0.5rem',
        }}
      >
        {t('tu.available', { grade: grade.name, n: items.length })}
      </span>

      {items.length === 0 ? (
        <p
          style={{
            color: 'var(--text-muted)',
            fontSize: 'var(--text-sm)',
            margin: '0.5rem 0',
          }}
        >
          {t('tu.noSkins', { grade: grade.name })}
        </p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
            gap: '0.5rem',
            maxHeight: '220px',
            overflowY: 'auto',
            padding: '0.25rem',
          }}
        >
          {items.map((item) => {
            const selectedCount = selectedCounts[item.id] ?? 0;
            const remainingCount = item.count - selectedCount;
            const isFullyUsed = remainingCount <= 0;

            return (
              <div
                key={item.id}
                onClick={(e) => {
                  if ((e.target as HTMLElement).tagName !== 'BUTTON') {
                    if (!isFullyUsed && !full) {
                      onAdd(item);
                    }
                  }
                }}
                style={{
                  padding: '0.5rem',
                  borderRadius: 'var(--radius)',
                  border: `1px solid ${selectedCount > 0 ? grade.hex : 'var(--border)'}`,
                  background: 'var(--bg-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: '0.25rem',
                  opacity: isFullyUsed ? 0.4 : 1,
                  cursor: isFullyUsed || full ? 'default' : 'pointer',
                }}
              >
                <div style={{ height: '48px', display: 'flex', alignItems: 'center' }}>
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      style={{
                        maxHeight: '44px',
                        maxWidth: '100%',
                        objectFit: 'contain',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 'var(--text-xs)' }}>{t('tu.skin')}</span>
                  )}
                </div>
                <span
                  style={{
                    fontSize: 'var(--text-xs)',
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '100%',
                  }}
                >
                  {item.name}
                </span>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    marginTop: '0.375rem',
                    fontSize: 'var(--text-xs)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>{t('tu.avail', { n: remainingCount })}</span>
                  <div style={{ display: 'flex', gap: '0.375rem' }}>
                    {selectedCount > 0 && (
                      <button
                        type="button"
                        className="btn-action"
                        style={{
                          padding: 0,
                          minWidth: '32px',
                          minHeight: '32px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 'var(--text-sm)',
                          fontWeight: 600,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(item.id);
                        }}
                        aria-label={t('tu.removeOneAria', { name: item.name })}
                        title={t('tu.removeOne')}
                      >
                        -
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-action"
                      style={{
                        padding: 0,
                        minWidth: '32px',
                        minHeight: '32px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 'var(--text-sm)',
                        fontWeight: 600,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAdd(item);
                      }}
                      disabled={isFullyUsed || full}
                      aria-label={t('tu.addAria', { name: item.name })}
                      title={t('tu.add')}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
