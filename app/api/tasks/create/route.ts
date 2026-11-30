import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { DeepSeekError } from '@/lib/deepseek';
import { getDeepseekKey } from '@/lib/settings-store';
import { evaluateAndCacheXp } from '@/lib/sync';
import { insertTask } from '@/lib/tasks-store';
import { normalizeDescription, parseChosenXp } from '@/lib/xp';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'cuerpo de solicitud invalido' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'cuerpo de solicitud invalido' }, { status: 400 });
  }

  const {
    title,
    description,
    category,
    recurrence,
    dueDate,
    priority,
    estimatedMinutes,
    difficulty,
    xpValueUnits,
  } = body as {
    title: unknown;
    description: unknown;
    category?: unknown;
    recurrence?: unknown;
    dueDate?: unknown;
    priority?: unknown;
    estimatedMinutes?: unknown;
    difficulty?: unknown;
    xpValueUnits?: unknown;
  };
  if (typeof title !== 'string' || title.trim().length === 0) {
    return NextResponse.json({ error: 'title invalido' }, { status: 400 });
  }

  const validRecurrences = ['none', 'daily', 'weekly'];
  const safeRecurrence =
    typeof recurrence === 'string' && validRecurrences.includes(recurrence)
      ? (recurrence as 'none' | 'daily' | 'weekly')
      : 'none';

  const validPriorities = ['low', 'medium', 'high', 'urgent'];
  const safePriority =
    typeof priority === 'string' && validPriorities.includes(priority)
      ? (priority as 'low' | 'medium' | 'high' | 'urgent')
      : 'medium';

  const safeEstimatedMinutes =
    typeof estimatedMinutes === 'number' &&
    Number.isFinite(estimatedMinutes) &&
    estimatedMinutes > 0
      ? Math.max(1, Math.round(estimatedMinutes))
      : null;

  const safeCategory =
    typeof category === 'string' && category.trim().length > 0
      ? category.trim().toLowerCase()
      : 'general';

  const DUE_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
  let safeDueDate: string | null = null;
  if (typeof dueDate === 'string') {
    const trimmed = dueDate.trim();
    if (DUE_DATE_REGEX.test(trimmed)) {
      const d = new Date(trimmed);
      if (!Number.isNaN(d.getTime())) {
        safeDueDate = trimmed;
      }
    }
  }

  const chosen = parseChosenXp(difficulty, xpValueUnits);
  if (chosen && 'error' in chosen) {
    return NextResponse.json({ error: chosen.error }, { status: 400 });
  }

  const db = getDb();
  const apiKey = getDeepseekKey(db);
  const taskInput = {
    title: title.trim(),
    description: typeof description === 'string' ? description : '',
  };
  const baseRow = {
    title: taskInput.title,
    description: taskInput.description,
    category: safeCategory,
    recurrence: safeRecurrence,
    priority: safePriority,
    estimatedMinutes: safeEstimatedMinutes,
    dueDate: safeDueDate,
  };

  // Sin elección y sin clave (p. ej. el Pomodoro offline), la tarea vale la dificultad media.
  const offline = chosen ?? (apiKey ? null : parseChosenXp('medium', undefined));
  if (offline && !('error' in offline)) {
    const row = insertTask(db, {
      ...baseRow,
      descriptionNormalized: normalizeDescription(taskInput.description || taskInput.title),
      aiRationale: offline.reasoning,
      xpValue: offline.units,
      xpReasoning: offline.reasoning,
    });
    return NextResponse.json({ task: row });
  }

  try {
    const { xpValue, xpReasoning, normalized } = await evaluateAndCacheXp(
      db,
      apiKey as string,
      taskInput
    );

    const row = insertTask(db, {
      ...baseRow,
      descriptionNormalized: normalized,
      aiRationale: xpReasoning,
      xpValue,
      xpReasoning,
    });

    return NextResponse.json({ task: row });
  } catch (err) {
    // La tarea se inserta solo despues de evaluarla: si DeepSeek falla no queda ninguna fila.
    if (err instanceof DeepSeekError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    const message = err instanceof Error ? err.message : 'no se pudo evaluar la tarea';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
