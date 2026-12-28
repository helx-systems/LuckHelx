import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { syncPremierRating } from '@/lib/ranks-store';
import { countRedemptions } from '@/lib/rewards-store';
import { getXpBalance } from '@/lib/settings-store';
import { listTaskCompletions, listTasks, resetRecurringTasks } from '@/lib/tasks-store';

// Sin esto `next build` congela la respuesta con los datos del dia del build.
export const dynamic = 'force-dynamic';

export async function GET() {
  const db = getDb();
  resetRecurringTasks(db);
  const premierRating = syncPremierRating(db);
  return NextResponse.json({
    xpBalance: getXpBalance(db),
    tasks: listTasks(db),
    completions: listTaskCompletions(db),
    redemptionCount: countRedemptions(db),
    premierRating,
  });
}
