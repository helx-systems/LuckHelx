// app/api/rewards/route.ts
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { RARITIES, type Rarity } from '@/lib/rewards';
import {
  countChestItems,
  insertReward,
  listChestOpens,
  listRewardSummaries,
} from '@/lib/rewards-store';
import { getSaleEconomy, getXpBalance } from '@/lib/settings-store';

export async function GET() {
  const db = getDb();
  return NextResponse.json({
    xpBalance: getXpBalance(db),
    keyCostXpUnits: getSaleEconomy(db).keyCostXpUnits,
    rewards: listRewardSummaries(db),
    catalogTotal: countChestItems(db),
    chestOpens: listChestOpens(db),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'cuerpo de solicitud invalido' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'cuerpo de solicitud invalido' }, { status: 400 });
  }
  // `xpCostUnits`, no `xpCost`: el costo viaja en unidades de XP (centésimas, ver
  // lib/xp.ts). El nombre cambió con la escala para que un cliente viejo se lleve un 400
  // en vez de crear una recompensa cien veces más barata sin que nadie lo note.
  const { type, name, xpCostUnits, rarity } = body as {
    type: 'shop' | 'chest' | 'chest_item';
    name: string;
    xpCostUnits: number;
    rarity: 'common' | 'rare' | 'epic' | 'legendary' | null;
  };

  if (!['shop', 'chest', 'chest_item'].includes(type)) {
    return NextResponse.json({ error: 'tipo invalido' }, { status: 400 });
  }
  if (typeof name !== 'string' || name.trim().length === 0) {
    return NextResponse.json({ error: 'nombre invalido' }, { status: 400 });
  }
  const cost = Number(xpCostUnits);
  if (!Number.isFinite(cost) || !Number.isInteger(cost) || cost <= 0) {
    return NextResponse.json({ error: 'costo invalido' }, { status: 400 });
  }
  if (type === 'chest_item' && !RARITIES.includes(rarity as Rarity)) {
    return NextResponse.json({ error: 'rareza invalida' }, { status: 400 });
  }

  const db = getDb();
  const reward = insertReward(db, {
    type,
    name: name.trim(),
    xpCost: cost,
    rarity: type === 'chest_item' ? rarity : null,
  });

  return NextResponse.json({ reward });
}
