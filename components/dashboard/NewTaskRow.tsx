'use client';

import { useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import type { useToast } from '@/components/Toast';
import { soundFX } from '@/lib/sound';
import {
  DIFFICULTIES,
  DIFFICULTY_XP_UNITS,
  type Difficulty,
  MAX_XP_UNITS,
  MIN_XP_UNITS,
} from '@/lib/xp';

/** Fila en blanco al pie de la hoja: el alta de tareas, no una tarjeta aparte. */
export default function NewTaskRow({
  hasDeepseekKey,
  showToast,
  onCreated,
}: {
  hasDeepseekKey: boolean | null;
  showToast: ReturnType<typeof useToast>['showToast'];
  onCreated: () => Promise<void>;
}) {
  const { t, fmtXp, parseXp } = useI18n();
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<string>('general');
  const [newRecurrence, setNewRecurrence] = useState<'none' | 'daily' | 'weekly'>('none');
  // '' = el valor por defecto: DeepSeek si hay clave, si no la dificultad media (#34).
  const [newXpMode, setNewXpMode] = useState<'' | 'auto' | Difficulty | 'custom'>('');
  const [newCustomXp, setNewCustomXp] = useState('');
  const [creating, setCreating] = useState(false);

  async function createTask() {
    if (!newTitle.trim()) return;
    const xpMode = newXpMode || (hasDeepseekKey ? 'auto' : 'medium');
    let chosenXp: { difficulty?: Difficulty; xpValueUnits?: number } = {};
    if (xpMode === 'custom') {
      const units = parseXp(newCustomXp);
      if (units === null || units < MIN_XP_UNITS || units > MAX_XP_UNITS) {
        showToast(t('dash.customXpInvalid'), 'error');
        return;
      }
      chosenXp = { xpValueUnits: units };
    } else if (xpMode !== 'auto') {
      chosenXp = { difficulty: xpMode };
    }
    soundFX.ui('confirm');
    setCreating(true);
    try {
      const res = await fetch('/api/tasks/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle,
          description: newDescription,
          category: newCategory,
          recurrence: newRecurrence,
          ...chosenXp,
        }),
      });
      const data = await res.json();
      if (data.error) {
        showToast(t('dash.errorPrefix', { message: data.error }), 'error');
      } else {
        showToast(t('dash.taskCreated'), 'success');
        // Se limpia lo enviado, no lo que se haya escrito mientras se guardaba.
        setNewTitle((now) => (now === newTitle ? '' : now));
        setNewDescription((now) => (now === newDescription ? '' : now));
        setNewCategory((now) => (now === newCategory ? 'general' : now));
        setNewRecurrence((now) => (now === newRecurrence ? 'none' : now));
        setNewCustomXp((now) => (now === newCustomXp ? '' : now));
        await onCreated();
      }
    } catch {
      showToast(t('dash.taskCreateFail'), 'error');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="ledger-row-new">
      <span className="ledger-gutter">+</span>
      <div>
        <input
          aria-label={t('dash.newTitleAria')}
          data-new-task-input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={t('dash.newTitlePlaceholder')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newTitle.trim() && !creating) createTask();
          }}
          style={{
            border: 'none',
            background: 'transparent',
            padding: '0.25rem 0',
            fontSize: 'var(--text-md)',
          }}
        />
        {newTitle.trim() && (
          <>
            <input
              aria-label={t('dash.newDescAria')}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder={t('dash.newDescPlaceholder')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newTitle.trim() && !creating) createTask();
              }}
              style={{ marginTop: '0.375rem', fontSize: 'var(--text-sm)' }}
            />
            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                marginTop: '0.375rem',
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                  {t('dash.catShort')}
                </span>
                <select
                  aria-label={t('rw.category')}
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  style={{
                    fontSize: 'var(--text-sm)',
                    padding: '0.25rem 0.375rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <option value="general">{t('cat.general')}</option>
                  <option value="trabajo">{t('cat.trabajo')}</option>
                  <option value="estudio">{t('cat.estudio')}</option>
                  <option value="salud">{t('cat.salud')}</option>
                  <option value="personal">{t('cat.personal')}</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                  {t('dash.repeat')}
                </span>
                <select
                  aria-label={t('dash.repeat')}
                  value={newRecurrence}
                  onChange={(e) => setNewRecurrence(e.target.value as 'none' | 'daily' | 'weekly')}
                  style={{
                    fontSize: 'var(--text-sm)',
                    padding: '0.25rem 0.375rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <option value="none">{t('recur.none')}</option>
                  <option value="daily">{t('recur.daily')}</option>
                  <option value="weekly">{t('recur.weekly')}</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>XP:</span>
                <select
                  aria-label={t('dash.xpModeAria')}
                  value={newXpMode || (hasDeepseekKey ? 'auto' : 'medium')}
                  onChange={(e) => setNewXpMode(e.target.value as typeof newXpMode)}
                  style={{
                    fontSize: 'var(--text-sm)',
                    padding: '0.25rem 0.375rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {hasDeepseekKey && <option value="auto">{t('dash.xpAuto')}</option>}
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {t(`diff.${d}`)} · {fmtXp(DIFFICULTY_XP_UNITS[d])}
                    </option>
                  ))}
                  <option value="custom">{t('dash.xpCustom')}</option>
                </select>
                {newXpMode === 'custom' && (
                  <input
                    aria-label={t('dash.customXpAria')}
                    inputMode="decimal"
                    value={newCustomXp}
                    onChange={(e) => setNewCustomXp(e.target.value)}
                    placeholder="5–100"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newTitle.trim() && !creating) createTask();
                    }}
                    style={{
                      width: '4.5rem',
                      fontSize: 'var(--text-sm)',
                      padding: '0.25rem 0.375rem',
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>
      <span className="ledger-value" style={{ color: 'var(--text-muted)' }}>
        &mdash;
      </span>
      <span className="ledger-status" style={{ color: 'var(--text-muted)' }}>
        &mdash;
      </span>
      {newTitle.trim() && (
        <button className="btn-action" onClick={createTask} disabled={creating}>
          {creating ? '...' : t('dash.save')}
        </button>
      )}
    </div>
  );
}
