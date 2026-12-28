import { type CsvTransactionRow, generateLedgerCsv } from '@/lib/csv-export';
import { localDayKey } from '@/lib/date';
import { getDb } from '@/lib/db';
import { translate } from '@/lib/i18n';
import { listMovements } from '@/lib/ledger';
import { getLanguage } from '@/lib/settings-store';
import { formatXp } from '@/lib/xp';

// Sin esto `next build` congela la respuesta con los datos del dia del build.
export const dynamic = 'force-dynamic';

export async function GET() {
  const db = getDb();
  const lang = getLanguage(db);
  const typeKey = {
    task: 'csv.credit',
    spin: 'csv.credit',
    quest: 'csv.credit',
    redemption: 'csv.debit',
    upgrade: 'csv.debit',
    sale: 'csv.sale',
    unrecorded: 'csv.adjustment',
  } as const;

  // Running balance goes oldest first; the CSV shows newest first.
  let balance = 0;
  const rows: CsvTransactionRow[] = listMovements(db)
    .reverse()
    .map((m) => {
      balance += m.xp;
      return {
        date: m.at ? localDayKey(new Date(m.at)) : '',
        type: translate(lang, typeKey[m.source]),
        concept: m.label,
        detail: m.detail,
        xpChange: `${m.xp >= 0 ? '+' : '-'}${formatXp(Math.abs(m.xp), lang)}`,
        balanceAfter: formatXp(balance, lang),
      };
    })
    .reverse();

  return new Response(generateLedgerCsv(rows, lang), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${translate(lang, 'csv.filename')}"`,
    },
  });
}
