import { NextResponse } from 'next/server';
import { exportBackup, isValidBackup, restoreBackup } from '@/lib/backup';
import { isAllowedHost } from '@/lib/csrf';
import { getDb } from '@/lib/db';

export async function GET(request: Request) {
  if (!isAllowedHost(request.headers.get('host'), process.env.LUCKHELX_REMOTE_HOST)) {
    return NextResponse.json({ error: 'host no permitido' }, { status: 403 });
  }
  const db = getDb();
  const backup = exportBackup(db);
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="recompensas-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'archivo invalido' }, { status: 400 });
  }

  if (!isValidBackup(body)) {
    return NextResponse.json(
      { error: 'el archivo no tiene el formato de un respaldo valido' },
      { status: 400 }
    );
  }

  try {
    restoreBackup(getDb(), body);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'error al restaurar el respaldo' }, { status: 500 });
  }
}
