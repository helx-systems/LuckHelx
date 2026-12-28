import { describe, expect, it } from 'vitest';
import { createTestDb, type Db } from './db';
import { listMovements } from './ledger';
import { getXpBalance, incrementXpBalance } from './settings-store';

const run = (db: Db, sql: string) => db.prepare(sql).run();
const total = (db: Db) => listMovements(db).reduce((sum, m) => sum + m.xp, 0);

// Un movimiento de cada origen, con el saldo que les corresponde.
function ledgerDb() {
  const db = createTestDb();
  run(db, "INSERT INTO rewards (id, type, name, xp_cost) VALUES ('s', 'shop', 's', 100)");
  run(
    db,
    `INSERT INTO task_completions (id, task_id, title, category, xp_awarded, completed_at)
     VALUES ('t', 't', 'task', 'personal', 1000, '2026-01-01T08:00:00.000Z')`
  );
  run(
    db,
    `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot)
     VALUES ('r', 's', 100, '2026-01-02T08:00:00.000Z', 'shop')`
  );
  const sale = (id: string, name: string, xp: number) =>
    run(
      db,
      `INSERT INTO item_sales (id, item_id, item_name, xp_credited, sold_at)
       VALUES ('${id}', 'i', '${name}', ${xp}, '2026-01-03 09:00:00')`
    );
  sale('v', 'skin', 30);
  sale('b1', '[Trade-Up] skin', 0);
  sale('b2', '[Upgrade] skin', 0);
  run(
    db,
    `INSERT INTO upgrades (id, input_items_json, input_value_cents, xp_spent_cents, total_in_cents,
       target_item_id, target_item_name, target_value_cents, edge_rate, win_probability,
       sector_start_angle, sector_end_angle, server_seed, server_seed_hash, client_seed, nonce,
       hmac_hash, roll_float, roll_angle, outcome, created_at)
     VALUES ('u', '[]', 0, 200, 200, 's', 'target', 500, 0.1, 0.4, 0, 1, 'a', 'b', 'c', 1, 'h',
       0.5, 1, 'lost', '2026-01-03T08:00:00.000Z')`
  );
  run(
    db,
    `INSERT INTO daily_spins (id, spin_date, reward_type, xp_awarded, spun_at)
     VALUES ('d', '2026-01-04', 'x', 350, '2026-01-04T08:00:00.000Z')`
  );
  run(
    db,
    `INSERT INTO quest_claims (id, quest_id, claimed_date, xp_awarded, claimed_at)
     VALUES ('q', 'q', '2026-01-05', 2500, '2026-01-05T08:00:00.000Z')`
  );
  incrementXpBalance(db, 1000 - 100 + 30 - 200 + 350 + 2500);
  return db;
}

describe('estado de cuenta', () => {
  it('lista cada origen una vez, sin las quemas, del mas nuevo al mas viejo', () => {
    const db = ledgerDb();
    // La venta guarda la hora sin zona: 09:00 va despues del upgrade de las 08:00.
    expect(listMovements(db).map((m) => m.id)).toEqual(['q', 'd', 'v', 'u', 'r', 't']);
    expect(total(db)).toBe(getXpBalance(db));
  });

  it('ordena por fraccion dos movimientos del mismo segundo', () => {
    const db = ledgerDb();
    const claim = `INSERT INTO quest_claims (id, quest_id, claimed_date, xp_awarded, claimed_at)
                   VALUES (?, ?, '2026-01-06', 0, ?)`;
    db.prepare(claim).run('tarde', 'a', '2026-01-06T09:00:00.500Z');
    db.prepare(claim).run('sqlite', 'b', '2026-01-06 09:00:00');
    expect(
      listMovements(db)
        .slice(0, 2)
        .map((m) => m.id)
    ).toEqual(['tarde', 'sqlite']);
  });

  it('declara la diferencia como saldo sin movimiento, sin escribir nada', () => {
    const db = ledgerDb();
    incrementXpBalance(db, 500);
    const before = db.prepare('SELECT total_changes() AS n').get();
    expect(listMovements(db).at(-1)).toMatchObject({ source: 'unrecorded', xp: 500, at: '' });
    expect(total(db)).toBe(getXpBalance(db));
    expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  });
});
