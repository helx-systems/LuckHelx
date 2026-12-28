'use client';

import { motion } from 'framer-motion';
import { useI18n } from '@/components/I18nProvider';
import { IconCalendar, IconRepeat, IconTrash } from '@/components/Icons';
import { formatShortDate } from '@/lib/date';
import type { MessageKey } from '@/lib/i18n';
import { isDifficulty } from '@/lib/xp';

export interface Task {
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

export const CATEGORIES: { id: string; label: MessageKey }[] = [
  { id: 'all', label: 'cat.all' },
  { id: 'general', label: 'cat.general' },
  { id: 'trabajo', label: 'cat.trabajo' },
  { id: 'estudio', label: 'cat.estudio' },
  { id: 'salud', label: 'cat.salud' },
  { id: 'personal', label: 'cat.personal' },
];

export default function TaskItem({
  task,
  completing,
  onComplete,
  onDelete,
}: {
  task: Task;
  completing: boolean;
  onComplete: () => void;
  onDelete: () => void;
}) {
  const { t, fmtXp, locale } = useI18n();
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

  return (
    <motion.li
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
          fontSize: 'var(--text-md)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.375rem',
          flexWrap: 'wrap',
        }}
      >
        {task.title}
        {task.category && task.category !== 'general' && (
          <span
            style={{
              fontSize: 'var(--text-xs)',
              padding: '0.125rem 0.375rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            {categoryLabel(task.category)}
          </span>
        )}
        {task.recurrence && task.recurrence !== 'none' && (
          <span
            style={{
              fontSize: 'var(--text-xs)',
              padding: '0.125rem 0.375rem',
              borderRadius: 'var(--radius-sm)',
              background: 'color-mix(in srgb, var(--accent-primary) 15%, transparent)',
              color: 'var(--accent-primary)',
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
          gap: '0.375rem',
          justifyContent: 'flex-end',
          alignItems: 'center',
        }}
      >
        <button
          className="btn-action"
          onClick={onComplete}
          disabled={completing}
          aria-label={t('dash.completeAria', { title: task.title })}
        >
          {completing ? '...' : t('dash.complete')}
        </button>
        <button
          className="btn-action"
          style={{
            padding: '0.5rem 0.5rem',
            display: 'inline-flex',
            alignItems: 'center',
          }}
          onClick={onDelete}
          aria-label={t('dash.deleteTaskAria', { title: task.title })}
          title={t('dash.deleteTask')}
        >
          <IconTrash size={15} />
        </button>
      </div>
    </motion.li>
  );
}
