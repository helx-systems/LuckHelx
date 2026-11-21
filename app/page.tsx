'use client';

import { AnimatePresence, motion } from 'framer-motion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import AchievementsModal from '@/components/AchievementsModal';
import ActivityHeatmap from '@/components/ActivityHeatmap';
import Confetti from '@/components/Confetti';
import ConfirmModal from '@/components/ConfirmModal';
import DailyQuestsWidget from '@/components/DailyQuestsWidget';
import DailySpinModal from '@/components/DailySpinModal';
import Header from '@/components/Header';
import HelpModal from '@/components/HelpModal';
import {
  IconCalendar,
  IconChest,
  IconDashboard,
  IconDice,
  IconGift,
  IconHelp,
  IconLedger,
  IconLightning,
  IconRepeat,
  IconTrash,
  IconTrophy,
  IconUpgrade,
} from '@/components/Icons';
import MobileNav from '@/components/MobileNav';
import PremierRatingBadge from '@/components/PremierRatingBadge';
import SettingsModal from '@/components/SettingsModal';
import StreakBadge from '@/components/StreakBadge';
import Toast, { useToast } from '@/components/Toast';
import XpProgressBar from '@/components/XpProgressBar';
import { soundFX } from '@/lib/sound';
import { calculateStreakFromDates } from '@/lib/streak';
import { formatXp, levelFromUnits } from '@/lib/xp';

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

const CATEGORIES = [
  { id: 'all', label: 'Todas' },
  { id: 'general', label: 'General' },
  { id: 'trabajo', label: 'Trabajo' },
  { id: 'estudio', label: 'Estudio' },
  { id: 'salud', label: 'Salud' },
  { id: 'personal', label: 'Personal' },
];

export default function Home() {
  const [xpBalance, setXpBalance] = useState<number | null>(null);
  const [streak, setStreak] = useState(1);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<string>('general');
  const [newRecurrence, setNewRecurrence] = useState<'none' | 'daily' | 'weekly'>('none');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [creating, setCreating] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [deletingTask, setDeletingTask] = useState<Task | null>(null);
  const [search, setSearch] = useState('');
  const [showConfetti, setShowConfetti] = useState(false);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showDailySpin, setShowDailySpin] = useState(false);
  const [canDailySpin, setCanDailySpin] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [redemptionCount, setRedemptionCount] = useState(0);
  const [hasDeepseekKey, setHasDeepseekKey] = useState<boolean | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const { toasts, showToast, dismissToast } = useToast();
  const previousXpBalanceRef = useRef<number | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      const data = await res.json();
      const newXp = data.xpBalance ?? 0;

      if (
        previousXpBalanceRef.current !== null &&
        levelFromUnits(newXp) > levelFromUnits(previousXpBalanceRef.current)
      ) {
        soundFX.playLevelUp();
        showToast(`Subiste al nivel ${levelFromUnits(newXp)}`, 'success');
      }

      previousXpBalanceRef.current = newXp;
      setXpBalance(newXp);
      setTasks(data.tasks ?? []);
      setStreak(
        calculateStreakFromDates((data.tasks ?? []).map((task: Task) => task.completed_at))
      );
      setRedemptionCount(data.redemptionCount ?? 0);

      fetch('/api/daily-spin')
        .then((res) => (res.ok ? res.json() : null))
        .then((sData) => {
          if (sData?.status) setCanDailySpin(Boolean(sData.status.canSpin));
        })
        .catch(() => {});
    } finally {
      setLoading(false);
    }
  }, [showToast]);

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
      setSettingsError('No se pudo comprobar tu configuración de DeepSeek. Reintentá.');
    }
  }, []);

  useEffect(() => {
    checkSettings();
  }, [checkSettings]);

  async function createTask() {
    if (!newTitle.trim()) return;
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
        }),
      });
      const data = await res.json();
      if (data.error) {
        showToast(`Error: ${data.error}`, 'error');
      } else {
        showToast('Tarea creada exitosamente', 'success');
        setNewTitle('');
        setNewDescription('');
        setNewCategory('general');
        setNewRecurrence('none');
        await loadDashboard();
      }
    } catch {
      showToast('No se pudo crear la tarea', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function completeTask(taskId: string) {
    soundFX.playTaskComplete();
    setCompletingId(taskId);
    try {
      const res = await fetch('/api/tasks/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId }),
      });
      const data = await res.json();
      if (data.error) {
        showToast(`Error: ${data.error}`, 'error');
      } else {
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 3000);
        showToast('Tarea completada, XP acreditado', 'success');
        await loadDashboard();
      }
    } catch {
      showToast('Error al completar tarea', 'error');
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
        showToast('Tarea borrada', 'success');
        await loadDashboard();
      }
    } catch {
      showToast('Error al borrar la tarea', 'error');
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

      <AchievementsModal
        isOpen={showAchievements}
        onClose={() => {
          soundFX.playClick();
          setShowAchievements(false);
        }}
        xpBalance={xpBalance ?? 0}
        totalTasksCompleted={completedCount}
        totalRewardsRedeemed={redemptionCount}
        currentStreak={streak}
      />

      <HelpModal
        isOpen={showHelp}
        onClose={() => {
          soundFX.playClick();
          setShowHelp(false);
        }}
      />

      <SettingsModal
        isOpen={showSettings}
        onClose={() => {
          soundFX.playClick();
          setShowSettings(false);
        }}
        onSaved={() => {
          loadDashboard();
          checkSettings();
        }}
      />

      <ConfirmModal
        isOpen={!!deletingTask}
        title="¿Borrar esta tarea?"
        message={`¿Estás seguro de borrar "${deletingTask?.title}"? Esta acción no se puede deshacer.`}
        confirmText="Borrar"
        cancelText="Cancelar"
        onConfirm={() => deletingTask && deleteTask(deletingTask.id)}
        onCancel={() => setDeletingTask(null)}
      />

      <main className="container">
        <Header xpBalance={xpBalance ?? 0} tasks={tasks}>
          <button className="nav-link nav-page active">
            <IconDashboard size={16} /> Dashboard
          </button>
          <a href="/rewards" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconGift size={16} /> Recompensas
          </a>
          <a href="/inventory" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconChest size={16} /> Inventario
          </a>
          <a href="/upgrade" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconUpgrade size={16} /> Upgrade
          </a>
          <a href="/ledger" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconLedger size={16} /> Estado de cuenta
          </a>
          <button
            className="nav-link"
            onClick={() => {
              soundFX.playClick();
              setShowAchievements(true);
            }}
          >
            <IconTrophy size={16} /> Logros
          </button>
          <button
            className="nav-link"
            onClick={() => {
              soundFX.playClick();
              setShowHelp(true);
            }}
          >
            <IconHelp size={16} /> Ayuda
          </button>
          <button
            className="nav-link"
            onClick={() => {
              soundFX.playClick();
              setShowSettings(true);
            }}
          >
            <IconLightning size={16} /> Ajustes
          </button>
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
            Todavía no configuraste tu clave de DeepSeek.{' '}
            <button
              className="nav-link"
              style={{ display: 'inline', padding: 0, textDecoration: 'underline' }}
              onClick={() => {
                soundFX.playClick();
                setShowSettings(true);
              }}
            >
              Configúrala en Ajustes
            </button>{' '}
            para poder evaluar el XP de tus tareas.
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
                Reintentar
              </button>
              <button
                className="nav-link"
                style={{ padding: 0, textDecoration: 'underline' }}
                onClick={() => {
                  soundFX.playClick();
                  setShowSettings(true);
                }}
              >
                Abrir Ajustes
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
            <h1 style={{ fontSize: '1.8rem', marginBottom: '0.25rem' }}>Tareas</h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.95rem' }}>
              Crea y completa tareas para ganar XP y desbloquear recompensas.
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
              <span>{canDailySpin ? 'Giro Diario Disponible' : 'Giro Diario'}</span>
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
            <PremierRatingBadge tasks={tasks} xpUnits={xpBalance ?? 0} playSound />
          </div>
        </div>

        <ActivityHeatmap tasks={tasks} />

        <DailyQuestsWidget onXpAwarded={loadDashboard} />

        {/* Dense metadata line — counts and category filters */}
        <div
          className="ledger-meta"
          style={{ flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
        >
          <span>
            {activeTasks.length} pendientes &middot; {completedCount} completadas &middot; racha{' '}
            {streak}d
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
                {cat.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder="Buscar"
            aria-label="Buscar tarea"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '180px', padding: '0.35rem 0.65rem', fontSize: '0.85rem' }}
          />
        </div>

        {/* The ledger sheet — one continuous surface, not stacked cards */}
        <section className="ledger-sheet">
          <div className="ledger-head">
            <span>Fecha</span>
            <span>Concepto</span>
            <span style={{ textAlign: 'right' }}>XP</span>
            <span>Estado</span>
            <span style={{ textAlign: 'right' }}>Acción</span>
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
            <>
              <ul className="ledger-list">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="ledger-row ghost" aria-hidden="true">
                    <span
                      className="ledger-date"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}
                    >
                      &mdash;
                    </span>
                    <span className="ledger-concept">&mdash;</span>
                    <span className="ledger-value">&mdash;</span>
                    <span className="ledger-status">&mdash;</span>
                    <span className="ledger-actions" />
                  </li>
                ))}
              </ul>
              <p
                style={{
                  textAlign: 'center',
                  padding: '1rem 0 1.5rem',
                  color: 'var(--text-muted)',
                  margin: 0,
                }}
              >
                {search
                  ? 'No se encontraron tareas con ese término.'
                  : 'No tienes tareas activas todavía.'}
              </p>
            </>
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
                      {formatShortDate(task.created_at)}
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
                          {task.category}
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
                              <IconCalendar size={11} /> Diaria
                            </>
                          ) : (
                            <>
                              <IconRepeat size={11} /> Semanal
                            </>
                          )}
                        </span>
                      )}
                    </span>
                    <span
                      className="ledger-value"
                      title={task.ai_rationale ?? 'Evaluación DeepSeek'}
                      style={{ cursor: task.ai_rationale ? 'help' : 'default' }}
                    >
                      +{task.xp_value == null ? '?' : formatXp(task.xp_value)}
                    </span>
                    <span
                      className="ledger-status"
                      style={{ color: 'var(--text-muted)', textTransform: 'uppercase' }}
                    >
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
                        aria-label={`Completar: ${task.title}`}
                      >
                        {completingId === task.id ? '...' : 'Completar'}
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
                        aria-label={`Borrar tarea: ${task.title}`}
                        title="Borrar tarea"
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
                aria-label="Título de la nueva tarea"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="¿Qué necesitas hacer hoy?"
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
                    aria-label="Descripción de la tarea"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Detalles adicionales o notas (opcional)"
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
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Cat:</span>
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
                        <option value="general">General</option>
                        <option value="trabajo">Trabajo</option>
                        <option value="estudio">Estudio</option>
                        <option value="salud">Salud</option>
                        <option value="personal">Personal</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Repetir:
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
                        <option value="none">Única</option>
                        <option value="daily">Diaria</option>
                        <option value="weekly">Semanal</option>
                      </select>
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
                {creating ? '...' : 'Guardar'}
              </button>
            )}
          </div>

          <div className="ledger-foot">
            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Saldo total</span>
            <span className="ledger-total">{formatXp(xpBalance ?? 0)} XP</span>
          </div>
        </section>
      </main>

      <DailySpinModal
        isOpen={showDailySpin}
        canSpin={canDailySpin}
        onClose={() => setShowDailySpin(false)}
        onSpinCompleted={() => {
          setCanDailySpin(false);
          loadDashboard();
        }}
      />

      <MobileNav activeTab="dashboard" />
    </div>
  );
}
