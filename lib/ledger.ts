import type { Db } from './db';
import { type MessageKey, type Params, translate } from './i18n';
import { listRedemptions, listSales } from './rewards-store';
import { getLanguage, getXpBalance } from './settings-store';
import { listTaskCompletions } from './tasks-store';

export interface Movement {
  id: string;
  source: 'task' | 'redemption' | 'sale' | 'upgrade' | 'spin' | 'quest' | 'unrecorded';
  label: string;
  detail: string;
  /** Unidades de XP con signo. */
  xp: number;
  /** ISO en UTC; vacio en el saldo sin movimiento, que no tiene fecha. */
  at: string;
  wonItem: { name: string; rarity: string | null; image: string | null } | null;
}

// `datetime('now')` guarda UTC sin marca y las rutas guardan ISO: sin unificarlos, el orden
// de un mismo dia (o segundo) sale mal y la fecha se lee como hora local.
const toIso = (at: string) => (at.includes('T') ? at : `${at.replace(' ', 'T')}.000Z`);

/**
 * Todo lo que movio XP, del mas nuevo al mas viejo. La suma es siempre el saldo: lo que no
 * tiene un movimiento guardado sale como una linea aparte, calculada al leer y sin escribirla.
 */
export function listMovements(db: Db): Movement[] {
  const lang = getLanguage(db);
  const tr = (key: MessageKey, params?: Params) => translate(lang, key, params);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  const tasks: Movement[] = listTaskCompletions(db).map((t) => ({
    id: t.id,
    source: 'task',
    label: t.title,
    detail: t.rationale ?? tr('csv.taskDone'),
    xp: t.xp_awarded,
    at: t.completed_at,
    wonItem: null,
  }));

  // Incluye cajas, tienda, batallas, el cargo del trade-up y los premios sin costo.
  const redemptions: Movement[] = listRedemptions(db).map((r) => ({
    id: r.id,
    source: 'redemption',
    label: r.reward_name,
    detail: r.won_item_name
      ? tr('csv.prize', {
          name: r.won_item_name,
          rarity: r.won_item_rarity ?? tr('rarity.common').toLowerCase(),
        })
      : tr('csv.directRedeem'),
    xp: 0 - r.xp_spent,
    at: r.redeemed_at,
    // Null en los canjes de tienda y en los cofres anteriores a la migracion.
    wonItem: r.won_item_name
      ? { name: r.won_item_name, rarity: r.won_item_rarity, image: r.won_item_image }
      : null,
  }));

  // Lo que quema un contrato o un upgrade descuenta inventario, no es una venta.
  const sales: Movement[] = listSales(db)
    .filter((s) => s.xp_credited > 0 || !/^\[(Trade-Up|Upgrade)\]/.test(s.item_name))
    .map((s) => ({
      id: s.id,
      source: 'sale',
      label: tr('ledger.sale', { name: s.item_name }),
      detail: s.unit_usd
        ? tr('csv.steamQuote', { usd: s.unit_usd.toFixed(2) })
        : tr('csv.inventorySale'),
      xp: s.xp_credited,
      at: s.sold_at,
      wonItem: null,
    }));

  const upgrades: Movement[] = all<{
    id: string;
    xp_spent_cents: number;
    target_item_name: string;
    created_at: string;
    outcome: string;
  }>(
    `SELECT id, xp_spent_cents, target_item_name, created_at, outcome
     FROM upgrades WHERE xp_spent_cents > 0`
  ).map((u) => ({
    id: u.id,
    source: 'upgrade',
    label: tr('ledger.upgrade', {
      name: u.target_item_name,
      outcome: tr(u.outcome === 'won' ? 'ledger.upgradeWon' : 'ledger.upgradeLost'),
    }),
    detail: '',
    xp: -u.xp_spent_cents,
    at: u.created_at,
    wonItem: null,
  }));

  const bonus = (source: 'spin' | 'quest', label: string, sql: string): Movement[] =>
    all<{ id: string; xp_awarded: number; at: string }>(sql).map((row) => ({
      id: row.id,
      source,
      label,
      detail: '',
      xp: row.xp_awarded,
      at: row.at,
      wonItem: null,
    }));

  const movements = [
    ...tasks,
    ...redemptions,
    ...sales,
    ...upgrades,
    ...bonus('spin', tr('ledger.spin'), 'SELECT id, xp_awarded, spun_at AS at FROM daily_spins'),
    ...bonus(
      'quest',
      tr('ledger.quest'),
      'SELECT id, xp_awarded, claimed_at AS at FROM quest_claims'
    ),
  ]
    .map((m) => ({ ...m, at: toIso(m.at) }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const unrecorded = getXpBalance(db) - movements.reduce((sum, m) => sum + m.xp, 0);
  if (unrecorded !== 0) {
    movements.push({
      id: 'unrecorded',
      source: 'unrecorded',
      label: tr('ledger.unrecorded'),
      detail: '',
      xp: unrecorded,
      at: '',
      wonItem: null,
    });
  }
  return movements;
}
