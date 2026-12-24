'use client';

import { AnimatePresence, motion } from 'framer-motion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ActivityHeatmap from '@/components/ActivityHeatmap';
import Confetti from '@/components/Confetti';
import ConfirmModal from '@/components/ConfirmModal';
import DailyQuestsWidget from '@/components/DailyQuestsWidget';
import DailySpinModal from '@/components/DailySpinModal';
import Header from '@/components/Header';
import { useI18n } from '@/components/I18nProvider';
import {
  IconCalendar,
  IconChest,
  IconDashboard,
  IconDice,
  IconGift,
  IconLedger,
  IconRepeat,
  IconTrash,
  IconUpgrade,
} from '@/components/Icons';
import MobileNav from '@/components/MobileNav';
import PremierRatingBadge from '@/components/PremierRatingBadge';
import StreakBadge from '@/components/StreakBadge';
import Toast, { useToast } from '@/components/Toast';
import XpProgressBar from '@/components/XpProgressBar';
import type { MessageKey } from '@/lib/i18n';
import { derivePremierStatsFromTasks } from '@/lib/ranks';
import { soundFX } from '@/lib/sound';
import { calculateStreakFromDates } from '@/lib/streak';
import {
  DIFFICULTIES,
  DIFFICULTY_XP_UNITS,
  type Difficulty,
  isDifficulty,
  levelFromUnits,
  MAX_XP_UNITS,
  MIN_XP_UNITS,
} from '@/lib/xp';

interface Task {
  id: string;
  title: string;
  description?: string;
  category?: string;
  recurrence?: 'none' | 'daily' | 'weekly';
  due_date?: string | null;
  ai_rationale?: string | null;
  xp_value: number | null;
  status: string;
  completed_at: string | null;
  created_at: string;
}

import { formatShortDate } from '@/lib/date';

const CATEGORIES: { id: string; label: MessageKey }[] = [
  { id: 'all', label: 'cat.all' },
  { id: 'general', label: 'cat.general' },
  { id: 'trabajo', label: 'cat.trabajo' },
  { id: 'estudio', label: 'cat.estudio' },
  { id: 'salud', label: 'cat.salud' },
  { id: 'personal', label: 'cat.personal' },
];

export default function Home() {
  const { t, fmtXp, parseXp, locale } = useI18n();
  // El XP elegido a mano se guarda como código ('manual', 'difficulty:hard') y se traduce acá.
  const rationaleLabel = (rationale: string | null | undefined): string => {
    if (!rationale) return t('dash.aiRationale');
    if (rationale === 'manual') return t('dash.xpCustom');
    const d = rationale.startsWith('difficulty:') ? rationale.slice('difficulty:'.length) : null;
    if (d !== null) return isDifficulty(d) ? t(`diff.${d}`) : rationale;
    return rationale;
  };
  const categoryLabel = (id: string) => {
    const key = CATEGORIES.find((c) => c.id === id)?.label;
    return key ? t(key) : id;
  };
  const [xpBalance, setXpBalance] = useState<number | null>(null);
  const [streak, setStreak] = useState(1);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<string>('general');
  const [newRecurrence, setNewRecurrence] = useState<'none' | 'daily' | 'weekly'>('none');
  // '' = el valor por defecto: DeepSeek si hay clave, si no la dificultad media (#34).
  const [newXpMode, setNewXpMode] = useState<'' | 'auto' | Difficulty | 'custom'>('');
  const [newCustomXp, setNewCustomXp] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [creating, setCreating] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [deletingTask, setDeletingTask] = useState<Task | null>(null);
  const [search, setSearch] = useState('');
  const [showConfetti, setShowConfetti] = useState(false);
  const [showDailySpin, setShowDailySpin] = useState(false);
  const [canDailySpin, setCanDailySpin] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [redemptionCount, setRedemptionCount] = useState(0);
  const [hasDeepseekKey, setHasDeepseekKey] = useState<boolean | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const { toasts, showToast, dismissToast } = useToast();
  // Historial de acreditaciones: racha, rango, mapa y logros salen de aca, no de `tasks`.
  const [completions, setCompletions] = useState<{ completed_at: string; status: string }[]>([]);
  const previousXpBalanceRef = useRef<number | null>(null);
  const previousTierRef = useRef<number | null>(null);
  // Solo la carga mas reciente escribe: una respuesta vieja no pisa saldo ni tareas nuevas.
  const loadReqRef = useRef(0);

  const loadDashboard = useCallback(async () => {
    const req = ++loadReqRef.current;
    const current = () => req === loadReqRef.current;
    try {
      const res = await fetch('/api/state');
      const data = await res.json();
      if (!current()) return;
      const newXp = data.xpBalance ?? 0;
      const newTier = derivePremierStatsFromTasks(data.completions ?? [], newXp).tier.tier;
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
      setXpBalance(newXp);
      setTasks(data.tasks ?? []);
      setCompletions(data.completions ?? []);
      setStreak(
        calculateStreakFromDates((data.completions ?? []).map((task: Task) => task.completed_at))
      );
      setRedemptionCount(data.redemptionCount ?? 0);

      fetch('/api/daily-spin')
        .then((res) => (res.ok ? res.json() : null))
        .then((sData) => {
          if (current() && sData?.status) setCanDailySpin(Boolean(sData.status.canSpin));
        })
        .catch(() => {});
    } finally {
      if (current()) setLoading(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const checkSettings = useCallback(async () => {
    setSettingsError(null);
    try {
      const res = await fetch('/api/settings');
      if (!res.ok) throw new Error('settings request failed');
      const data = await res.json();
      setHasDeepseekKey(Boolean(data.hasDeepseekKey));
    } catch {
      setHasDeepseekKey(null);
      setSettingsError(t('dash.settingsCheckFail'));
    }
  }, [t]);

  useEffect(() => {
    checkSettings();
  }, [checkSettings]);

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
    soundFX.playClick();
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
        setNewTitle('');
        setNewDescription('');
        setNewCategory('general');
        setNewRecurrence('none');
        setNewCustomXp('');
        await loadDashboard();
      }
    } catch {
      showToast(t('dash.taskCreateFail'), 'error');
    } finally {
      setCreating(false);
    }
  }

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
    soundFX.playClick();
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
        <Header
          xpBalance={xpBalance ?? 0}
          tasks={completions}
          redemptionCount={redemptionCount}
          settingsOpen={showSettings}
          onSettingsOpenChange={setShowSettings}
          onSettingsSaved={() => {
            loadDashboard();
            checkSettings();
          }}
        >
          <button className="nav-link nav-page active">
            <IconDashboard size={16} /> Dashboard
          </button>
          <a href="/rewards" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconGift size={16} /> {t('nav.rewards')}
          </a>
          <a href="/inventory" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconChest size={16} /> {t('nav.inventory')}
          </a>
          <a href="/upgrade" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconUpgrade size={16} /> Upgrade
          </a>
          <a href="/ledger" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconLedger size={16} /> {t('nav.ledgerLong')}
          </a>
        </Header>

        {hasDeepseekKey === false && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.6rem 0.9rem',
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
            }}
          >
            {t('dash.noKey')}{' '}
            <button
              className="nav-link"
              style={{ display: 'inline', padding: 0, textDecoration: 'underline' }}
              onClick={() => {
                soundFX.playClick();
                setShowSettings(true);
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
              padding: '0.6rem 0.9rem',
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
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
                  soundFX.playClick();
                  setShowSettings(true);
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
            <h1 style={{ fontSize: '1.8rem', marginBottom: '0.25rem' }}>{t('dash.tasks')}</h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.95rem' }}>
              {t('dash.tasksIntro')}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              className="btn-action"
              onClick={() => {
                soundFX.playClick();
                setShowDailySpin(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.75rem',
                fontSize: '0.82rem',
                fontWeight: 700,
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
            alignItems: 'center',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ maxWidth: '380px' }}>
            <XpProgressBar xp={xpBalance ?? 0} />
          </div>
          <div>
            <PremierRatingBadge tasks={completions} xpUnits={xpBalance ?? 0} />
          </div>
        </div>

        <ActivityHeatmap tasks={completions} />

        <DailyQuestsWidget onXpAwarded={loadDashboard} />

        {/* Dense metadata line — counts and category filters */}
        <div
          className="ledger-meta"
          style={{ flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
        >
          <span>
            {t('dash.meta', { pending: activeTasks.length, done: completedCount, streak })}
          </span>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  soundFX.playClick();
                  setSelectedCategory(cat.id);
                }}
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '3px',
                  border: `1px solid ${selectedCategory === cat.id ? 'var(--accent-primary)' : 'var(--border)'}`,
                  background: selectedCategory === cat.id ? 'var(--accent-primary)' : 'transparent',
                  color: selectedCategory === cat.id ? 'var(--bg)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  fontWeight: selectedCategory === cat.id ? 700 : 400,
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
            style={{ maxWidth: '180px', padding: '0.35rem 0.65rem', fontSize: '0.85rem' }}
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
                  <motion.li
                    key={task.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      height: 0,
                      marginBottom: 0,
                      paddingTop: 0,
                      paddingBottom: 0,
                    }}
                    transition={{ duration: 0.25 }}
                    className="ledger-row"
                  >
                    <span className="ledger-date" style={{ color: 'var(--text-muted)' }}>
                      {formatShortDate(task.created_at, locale)}
                    </span>
                    <span
                      className="ledger-concept"
                      style={{
                        fontWeight: 500,
                        fontSize: '1.02rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      {task.title}
                      {task.category && task.category !== 'general' && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.1rem 0.35rem',
                            borderRadius: '3px',
                            background: 'var(--border)',
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          {categoryLabel(task.category)}
                        </span>
                      )}
                      {task.recurrence && task.recurrence !== 'none' && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.1rem 0.35rem',
                            borderRadius: '3px',
                            background:
                              'color-mix(in srgb, var(--accent-primary) 15%, transparent)',
                            color: 'var(--accent-primary)',
                            fontFamily: 'var(--font-mono)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                        >
                          {task.recurrence === 'daily' ? (
                            <>
                              <IconCalendar size={11} /> {t('recur.daily')}
                            </>
                          ) : (
                            <>
                              <IconRepeat size={11} /> {t('recur.weekly')}
                            </>
                          )}
                        </span>
                      )}
                    </span>
                    <span
                      className="ledger-value"
                      title={rationaleLabel(task.ai_rationale)}
                      style={{ cursor: task.ai_rationale ? 'help' : 'default' }}
                    >
                      +{task.xp_value == null ? '?' : fmtXp(task.xp_value)}
                    </span>
                    <span className="ledger-status" style={{ color: 'var(--text-muted)' }}>
                      {task.status}
                    </span>
                    <div
                      className="ledger-actions"
                      style={{
                        display: 'flex',
                        gap: '0.35rem',
                        justifyContent: 'flex-end',
                        alignItems: 'center',
                      }}
                    >
                      <button
                        className="btn-action"
                        onClick={() => completeTask(task.id)}
                        disabled={completingId === task.id}
                        aria-label={t('dash.completeAria', { title: task.title })}
                      >
                        {completingId === task.id ? '...' : t('dash.complete')}
                      </button>
                      <button
                        className="btn-action"
                        style={{
                          padding: '0.45rem 0.55rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                        onClick={() => {
                          soundFX.playClick();
                          setDeletingTask(task);
                        }}
                        aria-label={t('dash.deleteTaskAria', { title: task.title })}
                        title={t('dash.deleteTask')}
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}

          {/* Blank entry row — the create-task form, not a separate card */}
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
                  padding: '0.2rem 0',
                  fontSize: '1.02rem',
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
                    style={{ marginTop: '0.4rem', fontSize: '0.88rem' }}
                  />
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.75rem',
                      marginTop: '0.4rem',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {t('dash.catShort')}
                      </span>
                      <select
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.2rem 0.4rem',
                          borderRadius: '3px',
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {t('dash.repeat')}
                      </span>
                      <select
                        value={newRecurrence}
                        onChange={(e) =>
                          setNewRecurrence(e.target.value as 'none' | 'daily' | 'weekly')
                        }
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.2rem 0.4rem',
                          borderRadius: '3px',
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>XP:</span>
                      <select
                        aria-label={t('dash.xpModeAria')}
                        value={newXpMode || (hasDeepseekKey ? 'auto' : 'medium')}
                        onChange={(e) => setNewXpMode(e.target.value as typeof newXpMode)}
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.2rem 0.4rem',
                          borderRadius: '3px',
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
                          style={{ width: '4.5rem', fontSize: '0.8rem', padding: '0.2rem 0.4rem' }}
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

          <div className="ledger-foot">
            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              {t('dash.totalBalance')}
            </span>
            <span className="ledger-total">{fmtXp(xpBalance ?? 0)} XP</span>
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

      <MobileNav activeTab="dashboard" />
    </div>
  );
}
