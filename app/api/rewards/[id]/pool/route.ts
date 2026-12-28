import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getReelPool, getRewardById } from '@/lib/rewards-store';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const db = getDb();
  if (getRewardById(db, params.id)?.type !== 'chest') {
    return NextResponse.json({ error: 'cofre no encontrado' }, { status: 404 });
  }
  return NextResponse.json({ pool: getReelPool(db, params.id) });
}
