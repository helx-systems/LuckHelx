'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  calculateFocusXp,
  formatTimer,
  getNextPomodoroState,
  POMODORO_CONFIG,
  type PomodoroMode,
} from '@/lib/pomodoro';
import { soundFX } from '@/lib/sound';
import { useAppState } from './AppStateProvider';
import { useI18n } from './I18nProvider';
import { IconCheck, IconClock } from './Icons';
import Modal from './Modal';

export default function PomodoroWidget() {
  const { t, fmtXp } = useI18n();
  const { invalidate } = useAppState();
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<PomodoroMode>('work');
  const [timeLeft, setTimeLeft] = useState(POMODORO_CONFIG.workDuration);
  const [isRunning, setIsRunning] = useState(false);
  const [completedCycles, setCompletedCycles] = useState(0);
  const [taskTitle, setTaskTitle] = useState(t('pomo.defaultTitle'));
  const [savingTask, setSavingTask] = useState(false);
  const [showCompletePrompt, setShowCompletePrompt] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Si la tarea se creo pero no se pudo acreditar, el reintento solo acredita: crearla de
  // nuevo dejaria una tarea duplicada.
  const createdTaskIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!showCompletePrompt) createdTaskIdRef.current = null;
  }, [showCompletePrompt]);

  // El widget sobrevive a la navegacion; su panel abierto taparia la pagina nueva.
  const pathname = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo importa que la ruta cambio.
  useEffect(() => setIsOpen(false), [pathname]);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isRunning) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRunning]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  useEffect(() => {
    if (isRunning && timeLeft === 0) {
      handleTimerComplete();
    }
  }, [isRunning, timeLeft]);

  function handleTimerComplete() {
    setIsRunning(false);
    soundFX.playLevelUp();

    if (mode === 'work') {
      const nextCycles = completedCycles + 1;
      setCompletedCycles(nextCycles);
      setShowCompletePrompt(true);
      const nextState = getNextPomodoroState('work', nextCycles);
      setMode(nextState.nextMode);
      setTimeLeft(nextState.durationSeconds);
    } else {
      const nextState = getNextPomodoroState(mode, completedCycles);
      setMode(nextState.nextMode);
      setTimeLeft(nextState.durationSeconds);
    }
  }

  function togglePlay() {
    soundFX.ui('toggle');
    setIsRunning(!isRunning);
  }

  function resetTimer() {
    soundFX.ui('select');
    setIsRunning(false);
    const duration =
      mode === 'work'
        ? POMODORO_CONFIG.workDuration
        : mode === 'short_break'
          ? POMODORO_CONFIG.shortBreakDuration
          : POMODORO_CONFIG.longBreakDuration;
    setTimeLeft(duration);
  }

  async function handleLogTask() {
    setSavingTask(true);
    setSaveError(null);
    soundFX.ui('confirm');
    try {
      let createdTaskId = createdTaskIdRef.current;
      if (!createdTaskId) {
        const res = await fetch('/api/tasks/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: taskTitle.trim() || t('pomo.loggedTitle'),
            category: 'trabajo',
          }),
        });
        const data = await res.json();
        createdTaskId = data.task?.id || data.id;
        if (!res.ok || !createdTaskId) {
          setSaveError(data.error ?? t('pomo.logFail'));
          return;
        }
        createdTaskIdRef.current = createdTaskId;
      }
      // Complete the task immediately with taskId
      const compRes = await fetch('/api/tasks/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: createdTaskId }),
      });
      if (!compRes.ok) {
        const compData = await compRes.json().catch(() => ({}));
        setSaveError(compData.error ?? t('pomo.creditFail'));
        return;
      }
      createdTaskIdRef.current = null;
      soundFX.playTaskComplete();
      setShowCompletePrompt(false);
      invalidate();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('pomo.connectFail'));
    } finally {
      setSavingTask(false);
    }
  }

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => {
          soundFX.ui('nav');
          setIsOpen(!isOpen);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.375rem',
          padding: '0.375rem 0.75rem',
          fontSize: 'var(--text-sm)',
          background: isRunning ? 'rgba(34, 197, 94, 0.15)' : 'var(--bg-card)',
          border: `1px solid ${isRunning ? 'var(--accent-primary)' : 'var(--border)'}`,
          borderRadius: 'var(--radius)',
          color: isRunning ? 'var(--accent-primary)' : 'var(--text-main)',
          cursor: 'pointer',
          fontWeight: 600,
        }}
        title={t('pomo.title')}
        aria-label={t('pomo.timerAria', { time: formatTimer(timeLeft) })}
        aria-expanded={isOpen}
      >
        <IconClock size={14} color={isRunning ? 'var(--accent-primary)' : 'currentColor'} />
        <span>{formatTimer(timeLeft)}</span>
      </button>

      {/* Dropdown Popup */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            zIndex: 100,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            padding: '1rem',
            width: '240px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.5rem',
            }}
          >
            <span
              style={{
                fontSize: 'var(--text-xs)',
                color: 'var(--text-muted)',
                fontWeight: 600,
              }}
            >
              {mode === 'work'
                ? t('pomo.modeWork')
                : mode === 'short_break'
                  ? t('pomo.modeShort')
                  : t('pomo.modeLong')}
            </span>
            <span
              style={{
                fontSize: 'var(--text-xs)',
                color: 'var(--text-muted)',
              }}
            >
              Ciclo {completedCycles}
            </span>
          </div>

          <div
            style={{
              fontSize: 'var(--text-xl)',
              fontWeight: 600,
              textAlign: 'center',
              margin: '0.5rem 0 1rem',
              color: isRunning ? 'var(--accent-primary)' : 'var(--text-main)',
            }}
          >
            {formatTimer(timeLeft)}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, padding: '0.375rem', fontSize: 'var(--text-sm)' }}
              onClick={togglePlay}
            >
              {isRunning ? t('pomo.pause') : t('pomo.start')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.375rem 0.5rem', fontSize: 'var(--text-sm)' }}
              onClick={resetTimer}
            >
              {t('pomo.reset')}
            </button>
          </div>
        </div>
      )}

      {/* Completion Modal Prompt */}
      {/* Portal: la cabecera queda inerte durante una apertura y el dialogo heredaria eso. */}
      {showCompletePrompt &&
        createPortal(
          <Modal
            // Mientras guarda no se cierra: la respuesta pendiente volveria a guardar el id de la tarea.
            onClose={() => {
              if (!savingTask) setShowCompletePrompt(false);
            }}
          >
            <div
              className="modal-dialog"
              style={{
                maxWidth: '420px',
                background: 'var(--bg)',
                border: '1px solid var(--accent-primary)',
                borderRadius: 'var(--radius-lg)',
                padding: '1.25rem',
              }}
            >
              <h3
                style={{
                  fontSize: 'var(--text-lg)',
                  margin: '0 0 0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <IconCheck size={20} color="var(--accent-primary)" /> {t('pomo.doneTitle')}
              </h3>
              <p
                style={{
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-muted)',
                  marginBottom: '1rem',
                }}
              >
                {t('pomo.doneBody')}
              </p>

              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label htmlFor="pomodoro-task-title">{t('pomo.activityLabel')}</label>
                <input
                  id="pomodoro-task-title"
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder={t('pomo.activityPlaceholder')}
                />
              </div>

              {saveError && (
                <p
                  role="alert"
                  className="alert error"
                  style={{ margin: '0 0 1rem', padding: '0.5rem' }}
                >
                  {saveError}
                </p>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCompletePrompt(false)}
                  disabled={savingTask}
                >
                  {t('pomo.skip')}
                </button>
                <button type="button" className="btn" onClick={handleLogTask} disabled={savingTask}>
                  {savingTask
                    ? t('pomo.logging')
                    : t('pomo.credit', { xp: fmtXp(calculateFocusXp(25)) })}
                </button>
              </div>
            </div>
          </Modal>,
          document.body
        )}
    </div>
  );
}
