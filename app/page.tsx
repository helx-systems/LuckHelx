'use client';

import { AnimatePresence } from 'framer-motion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ActivityHeatmap from '@/components/ActivityHeatmap';
import { useAppState } from '@/components/AppStateProvider';
import Confetti from '@/components/Confetti';
import ConfirmModal from '@/components/ConfirmModal';
import DailyQuestsWidget from '@/components/DailyQuestsWidget';
import DailySpinModal from '@/components/DailySpinModal';
import NewTaskRow from '@/components/dashboard/NewTaskRow';
import TaskItem, { CATEGORIES, type Task } from '@/components/dashboard/TaskItem';
import { useI18n } from '@/components/I18nProvider';
import { IconDice } from '@/components/Icons';
import PremierRatingBadge from '@/components/PremierRatingBadge';
import StreakBadge from '@/components/StreakBadge';
import Toast, { useToast } from '@/components/Toast';
import XpProgressBar from '@/components/XpProgressBar';
import { derivePremierStatsFromTasks } from '@/lib/ranks';
import { soundFX } from '@/lib/sound';
import { levelFromUnits } from '@/lib/xp';

export default function Home() {
  const { t, fmtXp } = useI18n();
  const { state, failed, streak, refresh, dataVersion, setSettingsOpen } = useAppState();
  const xpBalance = state?.xpBalance ?? 0;
  const tasks: Task[] = state?.tasks ?? [];
  // Historial de acreditaciones: racha, rango, mapa y logros salen de aca, no de `tasks`.
  const completions = state?.completions ?? [];
  const loading = !state && !failed;
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [deletingTask, setDeletingTask] = useState<Task | null>(null);
  const [search, setSearch] = useState('');
  const [showConfetti, setShowConfetti] = useState(false);
  const [showDailySpin, setShowDailySpin] = useState(false);
  const [canDailySpin, setCanDailySpin] = useState(true);
  const [hasDeepseekKey, setHasDeepseekKey] = useState<boolean | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const { toasts, showToast, dismissToast } = useToast();
  const previousXpBalanceRef = useRef<number | null>(null);
  const previousTierRef = useRef<number | null>(null);
  // Solo la carga mas reciente escribe: una respuesta vieja no reabre la ruleta ya girada.
  const loadReqRef = useRef(0);

  useEffect(() => {
    if (!state) return;
    const newXp = state.xpBalance;
    const newTier = derivePremierStatsFromTasks(state.completions, newXp).tier.tier;
    // El ascenso de rango suena al ascender; si coincide con un nivel, manda el rango.
    const rankedUp = previousTierRef.current !== null && newTier > previousTierRef.current;
    previousTierRef.current = newTier;
    if (rankedUp) soundFX.playRankUp();

    if (
      previousXpBalanceRef.current !== null &&
      levelFromUnits(newXp) > levelFromUnits(previousXpBalanceRef.current)
    ) {
      if (!rankedUp) soundFX.playLevelUp();
      showToast(t('dash.levelUp', { level: levelFromUnits(newXp) }), 'success');
    }
    previousXpBalanceRef.current = newXp;
  }, [state, showToast, t]);

  const loadDashboard = useCallback(async () => {
    const req = ++loadReqRef.current;
    fetch('/api/daily-spin')
      .then((res) => (res.ok ? res.json() : null))
      .then((sData) => {
        if (req === loadReqRef.current && sData?.status) {
          setCanDailySpin(Boolean(sData.status.canSpin));
        }
      })
      .catch(() => {});
    await refresh();
  }, [refresh]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `dataVersion` repite la carga cuando Ajustes o el Pomodoro cambian los datos.
  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, dataVersion]);

  const settingsReqRef = useRef(0);
  const checkSettings = useCallback(async () => {
    const req = ++settingsReqRef.current;
    setSettingsError(null);
    try {
      const res = await fetch('/api/settings');
      if (!res.ok) throw new Error('settings request failed');
      const data = await res.json();
      if (req === settingsReqRef.current) setHasDeepseekKey(Boolean(data.hasDeepseekKey));
    } catch {
      if (req !== settingsReqRef.current) return;
      setHasDeepseekKey(null);
      setSettingsError(t('dash.settingsCheckFail'));
    }
  }, [t]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `dataVersion` avisa que Ajustes guardo la clave.
  useEffect(() => {
    checkSettings();
  }, [checkSettings, dataVersion]);

  async function completeTask(taskId: string) {
    soundFX.playTaskComplete(tasks.find((task) => task.id === taskId)?.xp_value ?? 0);
    setCompletingId(taskId);
    try {
      const res = await fetch('/api/tasks/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId }),
      });
      const data = await res.json();
      if (data.error) {
        showToast(t('dash.errorPrefix', { message: data.error }), 'error');
      } else {
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 3000);
        showToast(t('dash.taskCompleted'), 'success');
        await loadDashboard();
      }
    } catch {
      showToast(t('dash.taskCompleteFail'), 'error');
    } finally {
      setCompletingId(null);
    }
  }

  async function deleteTask(taskId: string) {
    soundFX.ui('confirm');
    setDeletingTask(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.error) {
        showToast(data.error, 'error');
      } else {
        showToast(t('dash.taskDeleted'), 'success');
        await loadDashboard();
      }
    } catch {
      showToast(t('dash.taskDeleteFail'), 'error');
    }
  }

  const activeTasks = tasks.filter((t) => t.status !== 'credited');

  const filteredTasks = activeTasks.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      (t.description && t.description.toLowerCase().includes(search.toLowerCase()));
    const matchesCategory =
      selectedCategory === 'all' ||
      (t.category ?? 'general').toLowerCase() === selectedCategory.toLowerCase();
    return matchesSearch && matchesCategory;
  });

  const completedCount = tasks.filter((t) => t.status === 'credited').length;

  return (
    <div className="fade-in">
      <Confetti active={showConfetti} />
      <Toast toasts={toasts} onDismiss={dismissToast} />

      <ConfirmModal
        isOpen={!!deletingTask}
        title={t('dash.deleteTitle')}
        message={t('dash.deleteMessage', { title: deletingTask?.title ?? '' })}
        confirmText={t('dash.delete')}
        cancelText={t('common.cancel')}
        onConfirm={() => deletingTask && deleteTask(deletingTask.id)}
        onCancel={() => setDeletingTask(null)}
      />

      <main className="container">
        {hasDeepseekKey === false && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.5rem 1rem',
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
            }}
          >
            {t('dash.noKey')}{' '}
            <button
              className="nav-link"
              style={{ display: 'inline', padding: 0, textDecoration: 'underline' }}
              onClick={() => {
                soundFX.ui('nav');
                setSettingsOpen(true);
              }}
            >
              {t('dash.noKeyLink')}
            </button>{' '}
            {t('dash.noKeyTail')}
          </div>
        )}

        {settingsError && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.5rem 1rem',
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <span>{settingsError}</span>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="nav-link"
                style={{ padding: 0, textDecoration: 'underline' }}
                onClick={checkSettings}
              >
                {t('common.retry')}
              </button>
              <button
                className="nav-link"
                style={{ padding: 0, textDecoration: 'underline' }}
                onClick={() => {
                  soundFX.ui('nav');
                  setSettingsOpen(true);
                }}
              >
                {t('dash.openSettings')}
              </button>
            </div>
          </div>
        )}

        {/* Masthead — unboxed, sits on the page background */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.25rem' }}>
              {t('dash.tasks')}
            </h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 'var(--text-md)' }}>
              {t('dash.tasksIntro')}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              className="btn-action"
              onClick={() => {
                soundFX.ui('nav');
                setShowDailySpin(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
                padding: '0.375rem 0.75rem',
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
                background: canDailySpin ? 'var(--accent-xp)' : 'var(--bg-card)',
                color: canDailySpin ? 'var(--bg)' : 'var(--text-muted)',
                borderColor: canDailySpin ? 'var(--accent-xp)' : 'var(--border)',
              }}
            >
              <IconDice size={15} />
              <span>{canDailySpin ? t('dash.dailySpinReady') : t('dash.dailySpin')}</span>
            </button>
            <StreakBadge streak={streak} />
          </div>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div className="card level-card">
            <XpProgressBar xp={xpBalance} />
          </div>
          <div>
            <PremierRatingBadge tasks={completions} xpUnits={xpBalance} />
          </div>
        </div>

        <ActivityHeatmap tasks={completions} />

        <DailyQuestsWidget key={dataVersion} onXpAwarded={loadDashboard} />

        {/* Dense metadata line — counts and category filters */}
        <div className="filter-bar">
          <span
            style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', marginRight: '1rem' }}
          >
            {t('dash.meta', {
              pending: activeTasks.length,
              done: completedCount,
              streak: streak ?? '—',
            })}
          </span>
          <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                className="filter-chip"
                aria-pressed={selectedCategory === cat.id}
                onClick={() => {
                  soundFX.ui('select');
                  setSelectedCategory(cat.id);
                }}
              >
                {t(cat.label)}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder={t('dash.search')}
            aria-label={t('dash.searchTask')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* The ledger sheet — one continuous surface, not stacked cards */}
        <section className="ledger-sheet">
          <div className="ledger-head">
            <span>{t('dash.colDate')}</span>
            <span>{t('dash.colConcept')}</span>
            <span style={{ textAlign: 'right' }}>XP</span>
            <span>{t('dash.colStatus')}</span>
            <span style={{ textAlign: 'right' }}>{t('dash.colAction')}</span>
          </div>

          {loading ? (
            <ul className="ledger-list">
              {[0, 1, 2].map((i) => (
                <li key={i} className="ledger-row ghost" aria-hidden="true">
                  <span className="ledger-date">&mdash;</span>
                  <span className="ledger-concept">&mdash;</span>
                  <span className="ledger-value">&mdash;</span>
                  <span className="ledger-status">&mdash;</span>
                  <span className="ledger-actions" />
                </li>
              ))}
            </ul>
          ) : filteredTasks.length === 0 ? (
            <p
              style={{
                textAlign: 'center',
                padding: '1.5rem 0',
                color: 'var(--text-muted)',
                margin: 0,
              }}
            >
              {search ? t('dash.emptySearch') : t('dash.emptyTasks')}
            </p>
          ) : (
            <ul className="ledger-list">
              <AnimatePresence initial={false}>
                {filteredTasks.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    completing={completingId === task.id}
                    onComplete={() => completeTask(task.id)}
                    onDelete={() => {
                      soundFX.ui('select');
                      setDeletingTask(task);
                    }}
                  />
                ))}
              </AnimatePresence>
            </ul>
          )}

          <NewTaskRow
            hasDeepseekKey={hasDeepseekKey}
            showToast={showToast}
            onCreated={loadDashboard}
          />

          <div className="ledger-foot">
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
              {t('dash.totalBalance')}
            </span>
            <span className="ledger-total">{state ? fmtXp(xpBalance) : '—'} XP</span>
          </div>
        </section>
      </main>

      {showDailySpin && (
        <DailySpinModal
          isOpen={showDailySpin}
          canSpin={canDailySpin}
          onClose={() => setShowDailySpin(false)}
          onSpinCompleted={() => {
            setCanDailySpin(false);
            loadDashboard();
          }}
        />
      )}
    </div>
  );
}
