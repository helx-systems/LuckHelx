import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getCsv } from '@/app/api/export/csv/route';
import { GET as getLedger } from '@/app/api/ledger/route';
import { exportBackup, restoreBackup } from './backup';
import { createTestDb, type Db, initSchema } from './db';
import { listQuestsWithProgress } from './quests';
import { derivePremierStatsFromTasks } from './ranks';
import { syncPremierRating } from './ranks-store';
import { getXpBalance } from './settings-store';
import { completeTask, deleteTask, insertTask, resetRecurringTasks } from './tasks-store';

let db: Db;
vi.mock('@/lib/db', async (original) => ({
  ...(await original<typeof import('@/lib/db')>()),
  getDb: () => db,
}));

const DAYS = ['2026-03-02T12:00:00.000Z', '2026-03-03T12:00:00.000Z', '2026-03-04T12:00:00.000Z'];

const newTask = (recurrence: 'none' | 'daily') =>
  insertTask(db, {
    title: 'gimnasio',
    description: '',
    descriptionNormalized: 'gimnasio',
    recurrence,
    xpValue: 2500,
    xpReasoning: 'r',
  });

// Completa la diaria tres dias seguidos y deja que el cuarto la devuelva a pendiente.
function threeDays() {
  const task = newTask('daily');
  for (const day of DAYS) {
    vi.setSystemTime(new Date(day));
    resetRecurringTasks(db);
    completeTask(db, task.id);
  }
  vi.setSystemTime(new Date('2026-03-05T12:00:00.000Z'));
  resetRecurringTasks(db);
  return task;
}

// Algunos casos escriben completados sin acreditar saldo: la linea calculada no es un credito.
const credits = async () =>
  ((await (await getLedger()).json()).entries as { id: string; xp: number }[]).filter(
    (e) => e.id !== 'unrecorded'
  );

describe('historial de tareas recurrentes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    db = createTestDb();
  });
  afterEach(() => vi.useRealTimers());

  it('el estado de cuenta y el CSV conservan cada acreditacion', async () => {
    threeDays();
    expect((await credits()).map((e) => e.xp)).toEqual([2500, 2500, 2500]);
    const lines = (await (await getCsv()).text()).split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[1].split(',').at(-1)).toBe('75');
    expect(getXpBalance(db)).toBe(7500);
  });

  it('racha, rango y mision semanal cuentan los tres dias', () => {
    threeDays();
    const expected = derivePremierStatsFromTasks(
      DAYS.map((completed_at) => ({ completed_at, status: 'credited' })),
      getXpBalance(db),
      new Date()
    );
    expect(syncPremierRating(db).rating).toBe(expected.rating);
    const weekly = listQuestsWithProgress(db).find((q) => q.type === 'weekly');
    expect(weekly?.progress).toBe(3);
  });

  it('borrar la tarea ya reseteada no borra su historia', async () => {
    deleteTask(db, threeDays().id);
    expect(await credits()).toHaveLength(3);
  });

  it('una tarea normal cuenta una sola vez, tambien tras reiniciar', async () => {
    completeTask(db, newTask('none').id);
    initSchema(db);
    initSchema(db);
    expect(await credits()).toHaveLength(1);
  });

  it('rellena lo demostrable: toda fecha de completado, aunque ya este reseteada', async () => {
    const credited = newTask('none');
    const reset = newTask('daily');
    newTask('daily');
    const set = db.prepare('UPDATE tasks SET status = ?, completed_at = ? WHERE id = ?');
    set.run('credited', DAYS[0], credited.id);
    set.run('evaluated', DAYS[1], reset.id);
    initSchema(db);
    expect(await credits()).toHaveLength(2);
  });

  it('no duplica sobre una base ya migrada ni al restaurar su respaldo', async () => {
    threeDays();
    initSchema(db);
    expect(await credits()).toHaveLength(3);
    const backup = JSON.parse(JSON.stringify(exportBackup(db)));
    restoreBackup(db, backup);
    initSchema(db);
    expect(await credits()).toHaveLength(3);
  });

  it('el respaldo lleva el historial y uno viejo sin la tabla sigue valiendo', async () => {
    threeDays();
    const backup = JSON.parse(JSON.stringify(exportBackup(db)));
    db = createTestDb();
    restoreBackup(db, backup);
    expect(await credits()).toHaveLength(3);

    const { taskCompletions: _omitted, ...old } = backup;
    old.tasks = [{ ...old.tasks[0], status: 'credited' }];
    restoreBackup(db, old);
    expect(await credits()).toHaveLength(1);
  });
});
