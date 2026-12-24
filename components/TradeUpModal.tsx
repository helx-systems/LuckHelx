'use client';

import { useCallback, useEffect, useState } from 'react';
import Confetti from '@/components/Confetti';
import { useI18n } from '@/components/I18nProvider';
import { IconClose, IconSparkles } from '@/components/Icons';
import Modal from '@/components/Modal';
import {
  CS2_GRADES,
  type Cs2GradeId,
  getCs2Grade,
  getNextGrade,
  TRADE_UP_INPUT_GRADES,
} from '@/lib/cs2-grade';
import type { RewardRow } from '@/lib/rewards-store';
import { soundFX } from '@/lib/sound';
import type { TradeUpPreviewResult } from '@/lib/trade-up';
import FloatBar from './FloatBar';
import SkinGradeBadge, { gradeTextColor } from './SkinGradeBadge';

export interface TradeUpInventoryItem {
  id: string;
  name: string;
  rarity: string | null;
  rarity_color?: string | null;
  chest_id?: string | null;
  image: string | null;
  count: number;
}

interface TradeUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  inventory: TradeUpInventoryItem[];
}

export default function TradeUpModal({ isOpen, onClose, onSuccess, inventory }: TradeUpModalProps) {
  const { t, fmtXp } = useI18n();
  const [selectedGrade, setSelectedGrade] = useState<Cs2GradeId>('milspec');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<TradeUpPreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<'select' | 'confirm' | 'reveal'>('select');
  const [wonItem, setWonItem] = useState<(RewardRow & { floatValue?: number | null }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const resetState = useCallback(() => {
    setStep('select');
    setSelectedIds([]);
    setPreview(null);
    setWonItem(null);
    setError(null);
    setShowConfetti(false);
    setSubmitting(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
      resetState();
    }
  }, [isOpen, resetState]);

  // Filtrar objetos del inventario por el grado seleccionado
  const eligibleInventory = inventory.filter((item) => {
    const grade = getCs2Grade(item);
    return grade.id === selectedGrade && item.count > 0;
  });

  // Conteo de items seleccionados por id
  const selectedCounts = selectedIds.reduce<Record<string, number>>((acc, id) => {
    acc[id] = (acc[id] ?? 0) + 1;
    return acc;
  }, {});

  // Reiniciar selecciones al cambiar de grado
  const handleGradeChange = (gradeId: Cs2GradeId) => {
    soundFX.ui('select');
    setSelectedGrade(gradeId);
    setSelectedIds([]);
    setPreview(null);
    setError(null);
  };

  // Añadir una skin al contrato
  const handleAddItem = (item: TradeUpInventoryItem) => {
    if (selectedIds.length >= 10) return;
    const currentCount = selectedCounts[item.id] ?? 0;
    if (currentCount >= item.count) return;

    soundFX.playForgeStep(selectedIds.length);
    setSelectedIds((prev) => [...prev, item.id]);
    setError(null);
  };

  // Quitar una skin del contrato por su índice en el slot
  const handleRemoveSlot = (index: number) => {
    soundFX.ui('select');
    setSelectedIds((prev) => prev.filter((_, i) => i !== index));
    setPreview(null);
  };

  // Quitar todas las instancias de un item
  const handleRemoveItem = (id: string) => {
    soundFX.ui('select');
    setSelectedIds((prev) => {
      const idx = prev.lastIndexOf(id);
      if (idx === -1) return prev;
      return prev.filter((_, i) => i !== idx);
    });
    setPreview(null);
  };

  // Cargar previsualización de probabilidades cuando hay 10 skins
  const fetchPreview = useCallback(
    async (ids: string[], signal: AbortSignal) => {
      if (ids.length !== 10) {
        setPreview(null);
        return;
      }
      setLoadingPreview(true);
      setPreview(null);
      setError(null);
      try {
        const res = await fetch('/api/inventory/trade-up', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemIds: ids, preview: true }),
          signal,
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          throw new Error(data.error ?? t('tu.errPreview'));
        }
        setPreview(data);
      } catch (err) {
        if (signal.aborted) return;
        setError(err instanceof Error ? err.message : t('tu.errPreview'));
        setPreview(null);
      } finally {
        if (!signal.aborted) setLoadingPreview(false);
      }
    },
    [t]
  );

  useEffect(() => {
    const controller = new AbortController();
    if (selectedIds.length === 10) {
      fetchPreview(selectedIds, controller.signal);
    } else {
      setPreview(null);
      setLoadingPreview(false);
    }
    return () => controller.abort();
  }, [selectedIds, fetchPreview]);

  // Ejecutar el contrato
  const handleSignContract = async () => {
    // Sin vista previa no se vio el cargo.
    if (selectedIds.length !== 10 || !preview || submitting) return;
    soundFX.ui('confirm');
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/inventory/trade-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputGrade: selectedGrade,
          itemIds: selectedIds,
          expectedFeeUnits: preview.feeUnits,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error ?? t('tu.errRun'));
      }

      setWonItem(data.wonItem);
      setStep('reveal');

      const wonGrade = getCs2Grade(data.wonItem);
      if (
        wonGrade.id === 'classified' ||
        wonGrade.id === 'covert' ||
        wonGrade.id === 'extraordinary'
      ) {
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 4500);
      }

      soundFX.playForge();
      setTimeout(() => {
        const soundRarity =
          data.wonItem.rarity === 'common' ||
          data.wonItem.rarity === 'rare' ||
          data.wonItem.rarity === 'epic' ||
          data.wonItem.rarity === 'legendary'
            ? data.wonItem.rarity
            : 'rare';
        soundFX.playReveal({
          rarity: soundRarity,
          valueUnits: data.wonValueUnits,
          costUnits: data.inputValueUnits,
        });
      }, 750);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tu.errProcess'));
      setStep('select');
      // Se descarta la seleccion: al rearmarla se pide una vista previa nueva.
      setSelectedIds([]);
    } finally {
      setSubmitting(false);
    }
  };

  // Cerrar y refrescar
  const handleFinish = () => {
    soundFX.ui('confirm');
    resetState();
    onSuccess();
    onClose();
  };

  if (!isOpen) return null;

  const currentGradeInfo = CS2_GRADES[selectedGrade];
  const targetGradeInfo = getNextGrade(selectedGrade);

  // Mapear slots ocupados con datos del inventario
  const filledSlots = selectedIds.map((id) => {
    return (
      eligibleInventory.find((it) => it.id === id) || {
        id,
        name: t('tu.skin'),
        image: null,
        rarity: null,
        rarity_color: currentGradeInfo.hex,
        count: 1,
      }
    );
  });

  return (
    <Modal onClose={step === 'reveal' ? handleFinish : onClose}>
      <div
        className="modal-dialog trade-up-dialog"
        style={{
          maxWidth: '820px',
          width: '95vw',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          borderTop: `4px solid ${currentGradeInfo.hex}`,
          overflow: 'hidden',
          padding: 0,
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="trade-up-title"
      >
        {showConfetti && <Confetti active={showConfetti} durationMs={4500} />}

        {/* Encabezado del modal */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'var(--bg-card)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span
                style={{
                  display: 'inline-block',
                  width: '10px',
                  height: '10px',
                  borderRadius: '50%',
                  background: currentGradeInfo.hex,
                }}
              />
              <h2 id="trade-up-title" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
                {t('tu.title')}
              </h2>
            </div>
            <p
              style={{
                margin: '0.25rem 0 0',
                fontSize: 'var(--text-sm)',
                color: 'var(--text-muted)',
              }}
            >
              {t('tu.subtitle', {
                from: currentGradeInfo.name,
                to: targetGradeInfo?.name ?? t('tu.higherGrade'),
              })}
            </p>
          </div>
          {step !== 'reveal' && (
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '0.375rem',
                minWidth: '44px',
                minHeight: '44px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={t('tu.closeAria')}
            >
              <IconClose size={20} />
            </button>
          )}
        </div>

        {/* Cuerpo del modal según el paso */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            overflowY: 'auto',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                background: 'color-mix(in srgb, var(--error) 15%, transparent)',
                border: '1px solid var(--error)',
                borderRadius: 'var(--radius)',
                color: 'var(--error)',
                fontSize: 'var(--text-sm)',
              }}
              role="alert"
            >
              {error}
            </div>
          )}

          {step === 'reveal' && wonItem && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                padding: '2rem 1rem',
                gap: '1.25rem',
              }}
            >
              <span
                style={{
                  fontSize: 'var(--text-sm)',
                  fontFamily: 'var(--font-mono)',
                  color: gradeTextColor(getCs2Grade(wonItem).hex),
                  fontWeight: 600,
                }}
              >
                {t('tu.signed')}
              </span>

              <div
                style={{
                  width: '240px',
                  height: '180px',
                  borderRadius: 'var(--radius-lg)',
                  background: 'var(--bg)',
                  border: `3px solid ${getCs2Grade(wonItem).hex}`,
                  boxShadow: `0 0 28px color-mix(in srgb, ${getCs2Grade(wonItem).hex} 40%, transparent)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1rem',
                  position: 'relative',
                }}
              >
                {wonItem.image ? (
                  <img
                    src={wonItem.image}
                    alt={wonItem.name}
                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <IconSparkles size={48} color={getCs2Grade(wonItem).hex} />
                )}
              </div>

              <div>
                <h3 style={{ fontSize: 'var(--text-lg)', margin: '0 0 0.5rem' }}>{wonItem.name}</h3>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <SkinGradeBadge grade={getCs2Grade(wonItem)} size="md" showDot />
                </div>
                {wonItem.floatValue !== undefined && wonItem.floatValue !== null && (
                  <div
                    style={{
                      marginTop: '0.75rem',
                      width: '100%',
                      maxWidth: '300px',
                      marginInline: 'auto',
                    }}
                  >
                    <FloatBar float={wonItem.floatValue} showLabels />
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-action"
                onClick={handleFinish}
                style={{
                  marginTop: '1rem',
                  padding: '0.75rem 2rem',
                  fontSize: 'var(--text-md)',
                  fontWeight: 600,
                  background: 'var(--accent-primary)',
                  color: 'var(--bg)',
                }}
              >
                {t('tu.toInventory')}
              </button>
            </div>
          )}

          {step === 'confirm' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '1.25rem',
                padding: '0.5rem 0',
              }}
            >
              <div
                style={{
                  padding: '1rem',
                  background: 'color-mix(in srgb, var(--accent-xp) 12%, transparent)',
                  border: '1px solid var(--accent-xp)',
                  borderRadius: 'var(--radius-lg)',
                }}
              >
                <h4 style={{ margin: '0 0 0.375rem', color: 'var(--accent-xp)' }}>
                  {t('tu.confirmTitle')}
                </h4>
                <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                  {t('tu.confirmBody')} <strong>{targetGradeInfo?.name}</strong>.
                </p>
                {preview && preview.feeUnits > 0 && (
                  <p style={{ margin: '0.375rem 0 0', fontSize: 'var(--text-sm)' }}>
                    {t('tu.fee', { xp: fmtXp(preview.feeUnits) })}
                  </p>
                )}
              </div>

              {preview && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                    {t('tu.odds')}
                  </span>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: '0.5rem',
                    }}
                  >
                    {preview.collections.map((col) => (
                      <div
                        key={col.chestId}
                        style={{
                          padding: '0.5rem 0.75rem',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius)',
                          fontSize: 'var(--text-sm)',
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>{col.chestName}</div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {t('tu.collection', {
                            n: col.inputCount,
                            pct: col.weightPercent.toFixed(1),
                            outcomes: col.outcomeCount,
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '0.75rem',
                  marginTop: '1rem',
                }}
              >
                <button
                  type="button"
                  className="btn-action"
                  onClick={() => setStep('select')}
                  disabled={submitting}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="btn-action"
                  onClick={handleSignContract}
                  disabled={submitting || !preview}
                  style={{
                    background: 'var(--accent-primary)',
                    color: 'var(--bg)',
                    fontWeight: 600,
                  }}
                >
                  {submitting ? t('tu.signing') : t('tu.sign')}
                </button>
              </div>
            </div>
          )}

          {step === 'select' && (
            <>
              {/* Selector de grado de entrada */}
              <div>
                <span
                  style={{
                    display: 'block',
                    fontSize: 'var(--text-xs)',
                    color: 'var(--text-muted)',
                    marginBottom: '0.5rem',
                  }}
                >
                  {t('tu.pickGrade')}
                </span>
                <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                  {TRADE_UP_INPUT_GRADES.map((gradeId) => {
                    const info = CS2_GRADES[gradeId];
                    const countInInv = inventory
                      .filter((it) => getCs2Grade(it).id === gradeId)
                      .reduce((sum, it) => sum + it.count, 0);
                    const isSelected = selectedGrade === gradeId;

                    return (
                      <button
                        key={gradeId}
                        type="button"
                        onClick={() => handleGradeChange(gradeId)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.375rem',
                          padding: '0.375rem 0.75rem',
                          fontSize: 'var(--text-sm)',
                          borderRadius: 'var(--radius)',
                          border: `1px solid ${isSelected ? info.hex : 'var(--border)'}`,
                          background: isSelected ? info.hex : 'transparent',
                          color: isSelected ? '#000' : 'var(--text)',
                          fontWeight: isSelected ? 600 : 400,
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            background: isSelected ? '#000' : info.hex,
                          }}
                        />
                        <span>{info.name}</span>
                        <span style={{ fontSize: 'var(--text-xs)', opacity: 0.8 }}>
                          ({countInInv})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 10 casillas superiores del contrato */}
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
                    {t('tu.inContract', { n: selectedIds.length })}
                  </span>
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      className="nav-link"
                      style={{ fontSize: 'var(--text-xs)', padding: 0 }}
                      onClick={() => {
                        soundFX.ui('select');
                        setSelectedIds([]);
                        setPreview(null);
                      }}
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
                    const item = filledSlots[index];
                    const isFilled = index < selectedIds.length;

                    return (
                      <button
                        type="button"
                        key={index}
                        disabled={!isFilled}
                        onClick={() => isFilled && handleRemoveSlot(index)}
                        style={{
                          height: '84px',
                          borderRadius: 'var(--radius)',
                          border: isFilled
                            ? `1px solid ${currentGradeInfo.hex}`
                            : '1px dashed var(--border)',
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

              {/* Vista previa de probabilidades si 10 skins están seleccionadas */}
              {loadingPreview && (
                <div
                  style={{
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 'var(--text-sm)',
                  }}
                >
                  {t('tu.calculating')}
                </div>
              )}

              {preview && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-lg)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                      {t('tu.outcomes', { n: preview.totalOutcomes })}
                    </span>
                    <span
                      style={{
                        fontSize: 'var(--text-xs)',
                        fontFamily: 'var(--font-mono)',
                        color: gradeTextColor(preview.targetGrade.hex),
                      }}
                    >
                      {preview.targetGrade.name}
                    </span>
                  </div>

                  <div
                    style={{
                      maxHeight: '130px',
                      overflowY: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.375rem',
                    }}
                  >
                    {preview.outcomes.map((out) => (
                      <div
                        key={out.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: 'var(--text-sm)',
                          padding: '0.25rem 0.375rem',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: out.grade.hex,
                            }}
                          />
                          <span>{out.name}</span>
                          <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
                            ({out.chestName})
                          </span>
                        </div>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 600,
                            color: gradeTextColor(out.grade.hex),
                          }}
                        >
                          {out.chancePercent.toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Inventario disponible para el grado elegido */}
              <div>
                <span
                  style={{
                    display: 'block',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 600,
                    marginBottom: '0.5rem',
                  }}
                >
                  {t('tu.available', { grade: currentGradeInfo.name, n: eligibleInventory.length })}
                </span>

                {eligibleInventory.length === 0 ? (
                  <p
                    style={{
                      color: 'var(--text-muted)',
                      fontSize: 'var(--text-sm)',
                      margin: '0.5rem 0',
                    }}
                  >
                    {t('tu.noSkins', { grade: currentGradeInfo.name })}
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
                    {eligibleInventory.map((item) => {
                      const selectedCount = selectedCounts[item.id] ?? 0;
                      const remainingCount = item.count - selectedCount;
                      const isFullyUsed = remainingCount <= 0;

                      return (
                        <div
                          key={item.id}
                          onClick={(e) => {
                            if ((e.target as HTMLElement).tagName !== 'BUTTON') {
                              if (!isFullyUsed && selectedIds.length < 10) {
                                handleAddItem(item);
                              }
                            }
                          }}
                          style={{
                            padding: '0.5rem',
                            borderRadius: 'var(--radius)',
                            border: `1px solid ${selectedCount > 0 ? currentGradeInfo.hex : 'var(--border)'}`,
                            background: 'var(--bg-card)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            textAlign: 'center',
                            gap: '0.25rem',
                            opacity: isFullyUsed ? 0.4 : 1,
                            cursor: isFullyUsed || selectedIds.length >= 10 ? 'default' : 'pointer',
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
                                    handleRemoveItem(item.id);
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
                                  handleAddItem(item);
                                }}
                                disabled={isFullyUsed || selectedIds.length >= 10}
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

              {/* Botón de acción */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  className="btn-action"
                  onClick={() => setStep('confirm')}
                  disabled={selectedIds.length !== 10 || !preview}
                  style={{
                    padding: '0.5rem 1.5rem',
                    fontWeight: 600,
                    background:
                      selectedIds.length === 10 ? 'var(--accent-primary)' : 'var(--bg-card)',
                    color: selectedIds.length === 10 ? 'var(--bg)' : 'var(--text-muted)',
                    borderColor:
                      selectedIds.length === 10 ? 'var(--accent-primary)' : 'var(--border)',
                  }}
                >
                  {selectedIds.length === 10
                    ? t('tu.review')
                    : t('tu.missing', { n: 10 - selectedIds.length })}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
