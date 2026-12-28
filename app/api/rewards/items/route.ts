import { NextResponse } from 'next/server';
import { CATALOG_PAGE_SIZE } from '@/lib/chest-grid';
import { getDb } from '@/lib/db';
import { listChestItems } from '@/lib/rewards-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('page') ?? '0';
  if (!/^\d{1,6}$/.test(raw)) {
    return NextResponse.json({ error: 'pagina invalida' }, { status: 400 });
  }
  return NextResponse.json({
    items: listChestItems(getDb(), CATALOG_PAGE_SIZE, Number(raw) * CATALOG_PAGE_SIZE),
  });
}
