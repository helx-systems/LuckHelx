'use client';

import { useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { IconEdit, IconPlus } from '@/components/Icons';
import type { useToast } from '@/components/Toast';
import { soundFX } from '@/lib/sound';
import { XP_SCALE } from '@/lib/xp';
import type { Reward } from './types';

/** Alta y edicion. Arranca con los valores de `editing`: el padre lo remonta con otra `key`. */
export default function RewardForm({
  editing,
  submitting,
  setSubmitting,
  showToast,
  onSaved,
  onCancelEdit,
}: {
  editing: Reward | null;
  /** Del padre: remontar el formulario no puede olvidar un guardado en vuelo. */
  submitting: boolean;
  setSubmitting: (submitting: boolean) => void;
  showToast: ReturnType<typeof useToast>['showToast'];
  onSaved: () => Promise<void>;
  onCancelEdit: () => void;
}) {
  const { t, parseXp } = useI18n();
  const [name, setName] = useState(editing?.name ?? '');
  // Texto, no número: el costo se escribe en XP con decimales ("0,39") y se convierte a
  // unidades recién al enviar. Guardar el número acá obligaba a redondear mientras el
  // usuario todavía está tipeando.
  const [xpCost, setXpCost] = useState(editing ? String(editing.xp_cost / XP_SCALE) : '10');
  const [type, setType] = useState<'shop' | 'chest' | 'chest_item'>(editing?.type ?? 'shop');
  const [rarity, setRarity] = useState(editing?.rarity ?? 'common');

  async function saveReward() {
    if (!name.trim()) return;

    const xpCostUnits = parseXp(xpCost);
    if (xpCostUnits === null || xpCostUnits <= 0) {
      showToast(t('rw.costInvalid'), 'error');
      return;
    }

    soundFX.ui('confirm');
    setSubmitting(true);

    try {
      if (editing) {
        const res = await fetch(`/api/rewards/${editing.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            xpCostUnits,
            rarity: editing.type === 'chest_item' ? rarity : null,
          }),
        });
        const data = await res.json();
        if (data.error) {
          showToast(data.error, 'error');
        } else {
          showToast(t('rw.updated'), 'success');
          onCancelEdit();
          await onSaved();
        }
      } else {
        const res = await fetch('/api/rewards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            name: name.trim(),
            xpCostUnits,
            rarity: type === 'chest_item' ? rarity : null,
          }),
        });
        const data = await res.json();
        if (data.error) {
          showToast(data.error, 'error');
        } else {
          showToast(t('rw.created'), 'success');
          setName((now) => (now === name ? '' : now));
          await onSaved();
        }
      }
    } catch {
      showToast(t('rw.saveFail'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        {editing ? (
          <IconEdit size={16} color="var(--accent-primary)" />
        ) : (
          <IconPlus size={16} color="var(--accent-primary)" />
        )}
        {editing ? t('rw.editReward') : t('rw.newReward')}
      </h2>
      <div className="form-group">
        <label htmlFor="reward-name">{t('rw.name')}</label>
        <input
          id="reward-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('rw.namePlaceholder')}
        />
      </div>

      <div className="form-group">
        <label htmlFor="reward-cost">{t('rw.costXp')}</label>
        <input
          id="reward-cost"
          type="number"
          min="0.01"
          step="0.01"
          value={xpCost}
          onChange={(e) => setXpCost(e.target.value)}
        />
      </div>

      <div className="form-group">
        <label htmlFor="reward-type">{t('rw.category')}</label>
        <select
          id="reward-type"
          value={type}
          onChange={(e) => setType(e.target.value as 'shop' | 'chest' | 'chest_item')}
          disabled={!!editing}
        >
          <option value="shop">{t('rw.typeShop')}</option>
          <option value="chest">{t('rw.typeChest')}</option>
          <option value="chest_item">{t('rw.typeItem')}</option>
        </select>
      </div>

      {(type === 'chest_item' || editing?.type === 'chest_item') && (
        <div className="form-group">
          <label htmlFor="reward-rarity">{t('rw.rarityLabel')}</label>
          <select id="reward-rarity" value={rarity} onChange={(e) => setRarity(e.target.value)}>
            <option value="common">{t('rarityOpt.common')}</option>
            <option value="rare">{t('rarityOpt.rare')}</option>
            <option value="epic">{t('rarityOpt.epic')}</option>
            <option value="legendary">{t('rarityOpt.legendary')}</option>
          </select>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          marginTop: '0.75rem',
        }}
      >
        <button
          className="btn"
          onClick={saveReward}
          disabled={submitting || !name.trim()}
          style={{ width: '100%' }}
        >
          {submitting ? '...' : editing ? t('rw.saveChanges') : t('rw.saveReward')}
        </button>
        {editing && (
          <button
            className="btn btn-secondary"
            onClick={onCancelEdit}
            disabled={submitting}
            style={{ width: '100%' }}
          >
            {t('rw.cancelEdit')}
          </button>
        )}
      </div>
    </section>
  );
}
