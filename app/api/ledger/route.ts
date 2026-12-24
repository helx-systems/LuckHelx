import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { listMovements } from '@/lib/ledger';
import { getXpBalance } from '@/lib/settings-store';

// Read-only: this endpoint never mutates state, it just re-presents what the
// stores already recorded (see lib/ledger.ts).
export async function GET() {
  const db = getDb();
  const entries = listMovements(db).map((m) => ({
    id: m.id,
    kind: m.xp < 0 ? ('debit' as const) : ('credit' as const),
    label: m.label,
    xp: m.xp,
    at: m.at,
    wonItem: m.wonItem,
  }));

  return NextResponse.json({ xpBalance: getXpBalance(db), entries });
}
