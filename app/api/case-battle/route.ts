import { NextResponse } from 'next/server';
import { executeCaseBattle, listCaseBattles } from '@/lib/case-battle';
import { BOTS } from '@/lib/case-battle-bots';
import { getDb } from '@/lib/db';

export async function GET() {
  const db = getDb();
  const history = listCaseBattles(db, 20);
  return NextResponse.json({ bots: BOTS, history });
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

  const { chestId, botId, operationId, idempotencyKey, rounds } = body as {
    chestId?: unknown;
    botId?: unknown;
    operationId?: unknown;
    idempotencyKey?: unknown;
    rounds?: unknown;
  };

  if (typeof chestId !== 'string' || !chestId.trim()) {
    return NextResponse.json({ error: 'chestId invalido' }, { status: 400 });
  }

  if (rounds !== undefined) {
    if (typeof rounds !== 'number' || !Number.isInteger(rounds) || rounds < 1 || rounds > 5) {
      return NextResponse.json(
        { error: 'cantidad de rondas invalida (debe ser un entero entre 1 y 5)' },
        { status: 400 }
      );
    }
  }

  const safeBotId = typeof botId === 'string' && botId.trim().length > 0 ? botId.trim() : undefined;
  // Cada campo se limpia antes de elegir: un operationId en blanco no puede tapar un
  // idempotencyKey válido y dejar la batalla sin protección contra reintentos.
  const cleanId = (v: unknown) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
  const safeOpId = cleanId(operationId) ?? cleanId(idempotencyKey);

  const db = getDb();

  try {
    const result = executeCaseBattle(db, {
      chestId: chestId.trim(),
      botId: safeBotId,
      operationId: safeOpId,
      rounds: rounds as number | undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'error al ejecutar batalla de cajas';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
