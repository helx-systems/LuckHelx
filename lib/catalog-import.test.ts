import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type Db, importCatalog, initSchema } from './db';

let dir: string;
let catalogPath: string;
let db: Db;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luckhelx-catalog-'));
  catalogPath = path.join(dir, 'catalog.db');
  const catalog = new Database(catalogPath);
  initSchema(catalog);
  catalog.exec(`
    INSERT INTO rewards (id, type, name, xp_cost, rarity, requires_key) VALUES
      ('csgo-c1', 'chest', 'Caja: Uno', 25, 'rare', 1),
      ('csgo-c2', 'chest', 'Caja: Dos', 65, 'rare', 0),
      ('csgo-s1', 'chest_item', 'AK-47 | Redline', 100, 'epic', 1);
    INSERT INTO chest_contents VALUES ('csgo-c1', 'csgo-s1'), ('csgo-c2', 'csgo-s1');
    INSERT INTO skin_prices (name, usd, wear) VALUES ('AK-47 | Redline', 33.3, 'Field-Tested');
    UPDATE meta SET value = '999' WHERE key = 'xp_balance';
  `);
  catalog.close();
  db = createTestDb();
});

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const ids = () => db.prepare('SELECT id FROM rewards ORDER BY id').pluck().all();

describe('importCatalog', () => {
  it('llena una base nueva con cajas, contenido y precios, sin tocar el saldo', () => {
    importCatalog(db, catalogPath);
    expect(ids()).toEqual(['csgo-c1', 'csgo-c2', 'csgo-s1']);
    expect(
      db.prepare("SELECT xp_cost, requires_key FROM rewards WHERE id = 'csgo-c2'").get()
    ).toEqual({ xp_cost: 65, requires_key: 0 });
    expect(db.prepare('SELECT COUNT(*) FROM chest_contents').pluck().get()).toBe(2);
    expect(db.prepare('SELECT usd FROM skin_prices').pluck().get()).toBe(33.3);
    expect(db.prepare("SELECT value FROM meta WHERE key = 'xp_balance'").pluck().get()).toBe('0');
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect((db.pragma('database_list') as { name: string }[]).map((d) => d.name)).not.toContain(
      'catalog'
    );
  });

  it('conserva las recompensas propias y los precios ya guardados', () => {
    db.exec(`
      INSERT INTO rewards (id, type, name, xp_cost) VALUES ('mia', 'chest', 'Mi cofre', 500);
      INSERT INTO skin_prices (name, usd, wear) VALUES ('AK-47 | Redline', 12, 'Field-Tested');
    `);
    importCatalog(db, catalogPath);
    expect(ids()).toEqual(['csgo-c1', 'csgo-c2', 'csgo-s1', 'mia']);
    expect(db.prepare('SELECT usd FROM skin_prices').pluck().get()).toBe(12);
  });

  it('no resucita una caja borrada ni pisa un costo editado', () => {
    importCatalog(db, catalogPath);
    db.exec(`
      DELETE FROM chest_contents WHERE chest_id = 'csgo-c1';
      DELETE FROM rewards WHERE id = 'csgo-c1';
      UPDATE rewards SET xp_cost = 1 WHERE id = 'csgo-c2';
    `);
    importCatalog(db, catalogPath);
    expect(ids()).toEqual(['csgo-c2', 'csgo-s1']);
    expect(db.prepare("SELECT xp_cost FROM rewards WHERE id = 'csgo-c2'").pluck().get()).toBe(1);
  });

  it('no vuelve a importar si se borraron todas las cajas, tampoco en una base que ya las tenia', () => {
    const borrarTodo = () => db.exec('DELETE FROM chest_contents; DELETE FROM rewards;');
    importCatalog(db, catalogPath);
    borrarTodo();
    importCatalog(db, catalogPath);
    expect(ids()).toEqual([]);

    db.exec("DELETE FROM meta WHERE key = 'catalog_imported'");
    db.exec("INSERT INTO rewards (id, type, name, xp_cost) VALUES ('csgo-x', 'chest', 'X', 1)");
    importCatalog(db, catalogPath);
    borrarTodo();
    importCatalog(db, catalogPath);
    expect(ids()).toEqual([]);
  });

  it('falla sin catalogo en vez de abrir vacia, y no crea el archivo', () => {
    const missing = path.join(dir, 'no-esta.db');
    expect(() => importCatalog(db, missing)).toThrow('Falta el catalogo');
    expect(fs.existsSync(missing)).toBe(false);
  });
});
