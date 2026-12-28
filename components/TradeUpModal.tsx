'use client';

import { useCallback, useEffect, useState } from 'react';
import Confetti from '@/components/Confetti';
import { useI18n } from '@/components/I18nProvider';
import { IconClose } from '@/components/Icons';
import Modal from '@/components/Modal';
import {
  CS2_GRADES,
  type Cs2GradeId,
  getCs2Grade,
  getNextGrade,
  TRADE_UP_INPUT_GRADES,
} from '@/lib/cs2-grade';
import { soundFX } from '@/lib/sound';
import type { TradeUpPreviewResult } from '@/lib/trade-up';
import ContractSlots from './trade-up/ContractSlots';
import EligibleSkins, { type TradeUpInventoryItem } from './trade-up/EligibleSkins';
import OutcomePreview from './trade-up/OutcomePreview';
import TradeUpConfirm from './trade-up/TradeUpConfirm';
import TradeUpReveal, { type TradeUpWonItem } from './trade-up/TradeUpReveal';

interface TradeUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  inventory: TradeUpInventoryItem[];
}

export default function TradeUpModal({ isOpen, onClose, onSuccess, inventory }: TradeUpModalProps) {
  const { t } = useI18n();
  const [selectedGrade, setSelectedGrade] = useState<Cs2GradeId>('milspec');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<TradeUpPreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<'select' | 'confirm' | 'reveal'>('select');
  const [wonItem, setWonItem] = useState<TradeUpWonItem | null>(null);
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

          {step === 'reveal' && wonItem && <TradeUpReveal item={wonItem} onFinish={handleFinish} />}

          {step === 'confirm' && (
            <TradeUpConfirm
              preview={preview}
              targetName={targetGradeInfo?.name}
              submitting={submitting}
              onCancel={() => setStep('select')}
              onSign={handleSignContract}
            />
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

              <ContractSlots
                slots={filledSlots}
                gradeHex={currentGradeInfo.hex}
                onRemove={handleRemoveSlot}
                onClear={() => {
                  soundFX.ui('select');
                  setSelectedIds([]);
                  setPreview(null);
                }}
              />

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

              {preview && <OutcomePreview preview={preview} />}

              <EligibleSkins
                items={eligibleInventory}
                selectedCounts={selectedCounts}
                full={selectedIds.length >= 10}
                grade={currentGradeInfo}
                onAdd={handleAddItem}
                onRemove={handleRemoveItem}
              />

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
