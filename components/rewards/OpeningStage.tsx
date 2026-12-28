'use client';

import React, { type RefObject, useEffect } from 'react';
import ChestReel from '@/components/ChestReel';
import FloatBar from '@/components/FloatBar';
import { useI18n } from '@/components/I18nProvider';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import { getCs2Grade } from '@/lib/cs2-grade';
import type { Rarity } from '@/lib/rewards';
import { soundFX } from '@/lib/sound';
import type { Opening } from './types';

/**
 * Escenario de apertura: carrete y reveal viven en la misma superficie. Antes el overlay se
 * desmontaba al frenar y el premio aparecia como tarjeta al tope de la pagina, detras de lo
 * que el usuario estaba mirando.
 */
export default function OpeningStage({
  stageRef,
  opening,
  revealed,
  skip,
  spinDurationMs,
  onSkip,
  onDone,
  onClose,
}: {
  stageRef: RefObject<HTMLDivElement>;
  opening: Opening;
  revealed: boolean;
  skip: boolean;
  spinDurationMs: number | undefined;
  onSkip: () => void;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const grade = getCs2Grade(opening.item);
  return (
    <div
      ref={stageRef}
      tabIndex={-1}
      className="reel-stage"
      role="dialog"
      aria-modal="true"
      aria-label={t('rw.opening', { name: opening.chestName })}
      onClick={() => (revealed ? onClose() : onSkip())}
    >
      <div className="reel-stage-inner" onClick={(e) => e.stopPropagation()}>
        {/* Region live dentro del escenario: el resto de la pagina quedara inert. Un solo
                  texto, sin el boton. Siempre montada: una region que aparece ya llena no se anuncia. */}
        <p id="reel-prize-announcement" className="sr-only" aria-live="polite" aria-atomic="true">
          {revealed ? t('rw.won', { item: opening.item.name, grade: grade.name }) : ''}
        </p>
        <div className="reel-stage-case">{opening.chestName}</div>

        {opening.pool.length > 0 ? (
          <ChestReel
            key={skip ? 'skip' : 'spin'}
            pool={opening.pool}
            winnerId={opening.item.id}
            chestImage={opening.chestImage}
            spinDurationMs={spinDurationMs}
            skip={skip}
            worth={opening.worth}
            onDone={onDone}
          />
        ) : (
          // El canje ya se cobro en el servidor: sin pool que animar, el premio se
          // muestra igual en vez de reventar dentro del efecto de montaje.
          <PoolMissingNotice
            onMount={() => {
              // Sin carrete no hay ChestReel que toque el revelado al frenar.
              soundFX.playReveal({ rarity: opening.item.rarity as Rarity, ...opening.worth });
              onDone();
            }}
          />
        )}

        <div>
          {revealed && (
            <>
              {opening.item.image && (
                <img className="reel-reveal-img" src={opening.item.image} alt="" />
              )}
              <h2
                className="reel-reveal-name"
                style={{
                  ['--cell-rarity' as string]: grade.hex,
                }}
              >
                {opening.item.name}
              </h2>
              <div style={{ marginTop: '0.375rem', display: 'flex', justifyContent: 'center' }}>
                <SkinGradeBadge grade={grade} size="md" showDot />
              </div>
              {opening.item.floatValue !== undefined && opening.item.floatValue !== null && (
                <div
                  style={{
                    marginTop: '0.75rem',
                    width: '100%',
                    maxWidth: '320px',
                    marginInline: 'auto',
                  }}
                >
                  <FloatBar float={opening.item.floatValue} showLabels />
                </div>
              )}
              <button
                className="btn"
                style={{ marginTop: '1.5rem' }}
                onClick={onClose}
                // El foco salta aca en el mismo cuadro en que se llena la region live: si el lector
                // corta el anuncio al mover el foco, la descripcion del boton lo repite.
                aria-describedby="reel-prize-announcement"
                // biome-ignore lint/a11y/noAutofocus: el boton aparece al revelar el premio dentro del modal; llevarle el foco es el manejo de foco del dialogo, no un salto inesperado.
                autoFocus
              >
                {t('rw.continue')}
              </button>
            </>
          )}
        </div>

        {!revealed && <div className="reel-stage-hint">{t('reel.skipHintClick')}</div>}
      </div>
    </div>
  );
}

// Un cofre sin objetos vinculados no puede animar nada, pero el XP ya se gasto. Se revela
// igual, sin carrete, en vez de dejar que buildReel tire una excepcion sin capturar.
function PoolMissingNotice({ onMount }: { onMount: () => void }) {
  const { t } = useI18n();
  const firedRef = React.useRef(false);
  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    onMount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <p style={{ color: 'var(--text-muted)' }}>{t('detail.noSkins')}</p>;
}
