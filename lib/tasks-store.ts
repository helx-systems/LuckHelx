import { randomUUID } from 'crypto';
import type { Db } from './db';
import { incrementXpBalance } from './settings-store';

export interface TaskRow {
  id: string;
  title: string;
  description: string;
  description_normalized: string;
  category?: string;
  recurrence?: 'none' | 'daily' | 'weekly';
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  estimated_minutes?: number | null;
  due_date?: string | null;
  ai_rationale?: string | null;
  xp_value: number | null;
  xp_reasoning: string | null;
  status: 'evaluated' | 'credited';
  created_at: string;
  completed_at: string | null;
}

export function listTasks(db: Db): TaskRow[] {
  return db.prepare('SELECT * FROM tasks ORDER BY created_at DESC, rowid DESC').all() as TaskRow[];
}

export interface TaskCompletion {
  id: string;
  task_id: string;
  title: string;
  category: string;
  rationale: string | null;
  xp_awarded: number;
  completed_at: string;
  status: 'credited';
}

export function listTaskCompletions(db: Db): TaskCompletion[] {
  return db
    .prepare(
      "SELECT *, 'credited' AS status FROM task_completions ORDER BY completed_at DESC, rowid DESC"
    )
    .all() as TaskCompletion[];
}

export function findCachedXp(
  db: Db,
  descriptionNormalized: string
): { xp_value: number; xp_reasoning: string } | null {
  const row = db
    .prepare(
      // El XP elegido a mano (#34) no es una evaluación: no sirve de caché para DeepSeek.
      `SELECT xp_value, xp_reasoning FROM tasks
       WHERE description_normalized = ? AND xp_value IS NOT NULL
         AND xp_reasoning <> 'manual' AND xp_reasoning NOT LIKE 'difficulty:%'
       LIMIT 1`
    )
    .get(descriptionNormalized) as { xp_value: number; xp_reasoning: string } | undefined;
  return row ?? null;
}

export function insertTask(
  db: Db,
  input: {
    title: string;
    description: string;
    descriptionNormalized: string;
    category?: string;
    recurrence?: 'none' | 'daily' | 'weekly';
    priority?: 'low' | 'medium' | 'high' | 'urgent';
    estimatedMinutes?: number | null;
    dueDate?: string | null;
    aiRationale?: string | null;
    xpValue?: number;
    xpReasoning?: string;
  }
): TaskRow {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const category = input.category ?? 'general';
  const recurrence = input.recurrence ?? 'none';
  const priority = input.priority ?? 'medium';
  const estimatedMinutes = input.estimatedMinutes ?? null;
  const dueDate = input.dueDate ?? null;
  const aiRationale = input.aiRationale ?? input.xpReasoning ?? null;
  const xpValue = input.xpValue ?? 1000;
  const xpReasoning = input.xpReasoning ?? 'Evaluación inicial';

  db.prepare(
    `INSERT INTO tasks (id, title, description, description_normalized, category, recurrence, priority, estimated_minutes, due_date, ai_rationale, xp_value, xp_reasoning, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'evaluated', ?)`
  ).run(
    id,
    input.title,
    input.description,
    input.descriptionNormalized,
    category,
    recurrence,
    priority,
    estimatedMinutes,
    dueDate,
    aiRationale,
    xpValue,
    xpReasoning,
    createdAt
  );
  return getTaskById(db, id)!;
}

export function resetRecurringTasks(db: Db, nowIso: string = new Date().toISOString()): number {
  const now = new Date(nowIso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const startOfThisWeek = new Date(now.getFullYear(), now.getMonth(), diff).getTime();

  const completedRecurring = db
    .prepare("SELECT * FROM tasks WHERE status = 'credited' AND recurrence IN ('daily', 'weekly')")
    .all() as TaskRow[];

  let resetCount = 0;

  db.transaction(() => {
    for (const task of completedRecurring) {
      if (!task.completed_at) continue;
      const completedTime = new Date(task.completed_at).getTime();

      let shouldReset = false;
      if (task.recurrence === 'daily' && completedTime < startOfToday) {
        shouldReset = true;
      } else if (task.recurrence === 'weekly' && completedTime < startOfThisWeek) {
        shouldReset = true;
      }

      if (shouldReset) {
        db.prepare("UPDATE tasks SET status = 'evaluated' WHERE id = ?").run(task.id);
        resetCount++;
      }
    }
  })();

  return resetCount;
}

export function getTaskById(db: Db, id: string): TaskRow | null {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
  return row ?? null;
}

// Only pending (not yet credited) tasks can be deleted — a credited task already
// paid out XP, so removing it would need to also claw back that XP, which is a
// separate "undo" feature, not a "delete a mistake entry" one. Keep them apart.
export function deleteTask(db: Db, id: string): void {
  const task = getTaskById(db, id);
  if (!task) throw new Error('tarea no encontrada');
  if (task.status === 'credited') throw new Error('no se puede borrar una tarea ya acreditada');
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
}

export function completeTask(db: Db, id: string): TaskRow {
  const tx = db.transaction((taskId: string) => {
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as TaskRow | undefined;
    if (!task) throw new Error('tarea no encontrada');
    if (task.status === 'credited') throw new Error('esta tarea ya fue acreditada');

    const now = new Date().toISOString();
    const result = db
      .prepare(
        `UPDATE tasks SET status = 'credited', completed_at = ? WHERE id = ? AND status = 'evaluated'`
      )
      .run(now, taskId);

    if (result.changes === 0) throw new Error('esta tarea ya fue acreditada');

    db.prepare(
      `INSERT INTO task_completions
         (id, task_id, title, category, rationale, xp_awarded, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomUUID(),
      taskId,
      task.title,
      task.category ?? 'general',
      task.ai_rationale ?? task.xp_reasoning,
      task.xp_value ?? 0,
      now
    );
    incrementXpBalance(db, task.xp_value ?? 0);
  });
  tx(id);

  return getTaskById(db, id)!;
}
