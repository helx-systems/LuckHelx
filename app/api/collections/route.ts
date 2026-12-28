import { NextResponse } from 'next/server';
import { getChestCollections } from '@/lib/collections';
import { getDb } from '@/lib/db';

// Sin esto `next build` congela la respuesta con los datos del dia del build.
export const dynamic = 'force-dynamic';

export async function GET() {
  const db = getDb();
  const collections = getChestCollections(db);
  return NextResponse.json({ collections });
}
