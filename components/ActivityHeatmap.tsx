'use client';

import { useEffect, useMemo, useRef } from 'react';
import { type ActivityHeatmapData, generateActivityHeatmap } from '@/lib/analytics';
import { useI18n } from './I18nProvider';

interface ActivityHeatmapProps {
  tasks: { completed_at: string | null }[];
  weeks?: number;
}

const LEVEL_COLORS = [
  'var(--border)', // Level 0: no tasks
  'color-mix(in srgb, var(--accent-primary) 30%, transparent)', // Level 1: 1 task
  'color-mix(in srgb, var(--accent-primary) 55%, transparent)', // Level 2: 2-3 tasks
  'color-mix(in srgb, var(--accent-primary) 80%, transparent)', // Level 3: 4-5 tasks
  'var(--accent-primary)', // Level 4: 6+ tasks
];

const CELL_SIZE = 12;
const CELL_GAP = 3;

export default function ActivityHeatmap({ tasks, weeks = 52 }: ActivityHeatmapProps) {
  const { t, locale } = useI18n();
  const daysOfWeek = t('heat.weekdays').split(',');
  const scrollRef = useRef<HTMLDivElement>(null);

  const data: ActivityHeatmapData = useMemo(() => {
    return generateActivityHeatmap(tasks, weeks);
  }, [tasks, weeks]);

  // Group days by columns (weeks)
  const columns: (typeof data.days)[] = useMemo(() => {
    const cols: (typeof data.days)[] = [];
    for (let i = 0; i < data.days.length; i += 7) {
      cols.push(data.days.slice(i, i + 7));
    }
    return cols;
  }, [data.days]);

  // Auto-scroll to current week on mobile/smaller viewports
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [data]);

  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '1rem 1.25rem',
        marginBottom: '1.5rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.75rem',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div>
          <h3 style={{ fontSize: 'var(--text-md)', margin: 0, fontWeight: 600 }}>
            {t('heat.title')}
          </h3>
          <p
            style={{
              margin: '0.125rem 0 0',
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
            }}
          >
            {data.totalCompletedInRange}{' '}
            {data.totalCompletedInRange === 1 ? t('heat.tasksOne') : t('heat.tasksOther')}{' '}
            {weeks >= 50 ? t('heat.rangeYear') : t('heat.rangeWeeks', { weeks })} (
            {data.totalActiveDays}{' '}
            {data.totalActiveDays === 1 ? t('heat.daysOne') : t('heat.daysOther')})
          </p>
        </div>

        {/* Legend */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.375rem',
            fontSize: 'var(--text-xs)',
            color: 'var(--text-muted)',
          }}
        >
          <span>{t('heat.less')}</span>
          {LEVEL_COLORS.map((color, idx) => (
            <span
              key={idx}
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '2px',
                background: color,
                display: 'inline-block',
              }}
            />
          ))}
          <span>{t('heat.more')}</span>
        </div>
      </div>

      <div
        ref={scrollRef}
        style={{
          overflowX: 'auto',
          paddingBottom: '0.5rem',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <div style={{ minWidth: 'max-content' }}>
          {/* Months header */}
          <div
            style={{
              position: 'relative',
              height: '16px',
              marginBottom: '4px',
              marginLeft: '18px',
            }}
          >
            {data.months.map((m, idx) => (
              <span
                key={idx}
                style={{
                  position: 'absolute',
                  left: `${m.weekIndex * (CELL_SIZE + CELL_GAP)}px`,
                  fontSize: 'var(--text-xs)',
                  lineHeight: '12px',
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                {new Date(Date.UTC(2000, m.month, 1)).toLocaleDateString(locale, {
                  month: 'short',
                  timeZone: 'UTC',
                })}
              </span>
            ))}
          </div>

          <div
            style={{ display: 'flex', gap: `${CELL_GAP}px`, alignItems: 'flex-start' }}
            aria-hidden="true"
          >
            {/* Days of week labels */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: `${CELL_GAP}px`,
                marginRight: '3px',
              }}
            >
              {daysOfWeek.map((day, idx) => (
                <span
                  key={idx}
                  style={{
                    height: `${CELL_SIZE}px`,
                    fontSize: 'var(--text-xs)',
                    lineHeight: `${CELL_SIZE}px`,
                    color: 'var(--text-muted)',
                    textAlign: 'center',
                    width: '12px',
                  }}
                >
                  {day}
                </span>
              ))}
            </div>

            {/* Weeks columns */}
            {columns.map((col, colIdx) => (
              <div
                key={colIdx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: `${CELL_GAP}px`,
                }}
              >
                {col.map((day) => (
                  <div
                    key={day.date}
                    title={t(day.count === 1 ? 'heat.cellOne' : 'heat.cellOther', {
                      date: day.date,
                      count: day.count,
                    })}
                    style={{
                      width: `${CELL_SIZE}px`,
                      height: `${CELL_SIZE}px`,
                      borderRadius: '2px',
                      background: LEVEL_COLORS[day.level],
                      cursor: 'default',
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
