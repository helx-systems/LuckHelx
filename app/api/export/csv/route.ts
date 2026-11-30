import { type CsvTransactionRow, generateLedgerCsv } from '@/lib/csv-export';
import { localDayKey } from '@/lib/date';
import { getDb } from '@/lib/db';
import type { MessageKey, Params } from '@/lib/i18n';
import { translate } from '@/lib/i18n';
import { listRedemptions, listSales } from '@/lib/rewards-store';
import { getLanguage } from '@/lib/settings-store';
import { listTasks } from '@/lib/tasks-store';
import { formatXp } from '@/lib/xp';

export async function GET() {
  const db = getDb();
  const lang = getLanguage(db);
  const tr = (key: MessageKey, params?: Params) => translate(lang, key, params);

  const credits = listTasks(db)
    .filter((t) => t.status === 'credited' && t.completed_at)
    .map((t) => ({
      kind: tr('csv.credit'),
      concept: t.title,
      detail: t.ai_rationale ?? t.xp_reasoning ?? tr('csv.taskDone'),
      xpChange: t.xp_value ?? 0,
      at: t.completed_at as string,
    }));

  const debits = listRedemptions(db).map((r) => ({
    kind: tr('csv.debit'),
    concept: r.reward_name,
    detail: r.won_item_name
      ? tr('csv.prize', {
          name: r.won_item_name,
          rarity: r.won_item_rarity ?? tr('rarity.common').toLowerCase(),
        })
      : tr('csv.directRedeem'),
    xpChange: -r.xp_spent,
    at: r.redeemed_at,
  }));

  const sales = listSales(db).map((s) => ({
    kind: tr('csv.sale'),
    concept: tr('csv.skinSale', { name: s.item_name }),
    detail: s.unit_usd
      ? tr('csv.steamQuote', { usd: s.unit_usd.toFixed(2) })
      : tr('csv.inventorySale'),
    xpChange: s.xp_credited,
    at: s.sold_at,
  }));

  // Sort chronological ascending to calculate running balance
  const ascending = [...credits, ...debits, ...sales].sort((a, b) =>
    a.at > b.at ? 1 : a.at < b.at ? -1 : 0
  );

  let runningBalance = 0;
  const rowsWithBalance: { row: CsvTransactionRow; at: string }[] = [];

  for (const item of ascending) {
    runningBalance += item.xpChange;
    const formattedChange =
      item.xpChange >= 0
        ? `+${formatXp(item.xpChange, lang)}`
        : `-${formatXp(Math.abs(item.xpChange), lang)}`;
    rowsWithBalance.push({
      at: item.at,
      row: {
        date: localDayKey(new Date(item.at)),
        type: item.kind,
        concept: item.concept,
        detail: item.detail,
        xpChange: formattedChange,
        balanceAfter: formatXp(runningBalance, lang),
      },
    });
  }

  // Display newest first in the CSV output
  rowsWithBalance.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const csvContent = generateLedgerCsv(
    rowsWithBalance.map((r) => r.row),
    lang
  );

  return new Response(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${tr('csv.filename')}"`,
    },
  });
}
