import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { listQuestsWithProgress } from '@/lib/quests';

// Sin esto `next build` congela la respuesta con los datos del dia del build.
export const dynamic = 'force-dynamic';

export async function GET() {
  const db = getDb();
  const quests = listQuestsWithProgress(db);
  return NextResponse.json({ quests });
}
