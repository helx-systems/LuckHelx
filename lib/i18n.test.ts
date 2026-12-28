import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS_CATALOG } from './achievements';
import { BOTS } from './case-battle-bots';
import { createTestDb } from './db';
import { DEFAULT_LANG, isLang, MESSAGES, toLang, translate } from './i18n';
import { en } from './i18n-en';
import { es } from './i18n-es';
import { listQuestsWithProgress } from './quests';
import { PREMIER_TIERS } from './ranks';
import { getLanguage, setLanguage } from './settings-store';

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('dictionary parity', () => {
  it('has exactly the same keys in en and es', () => {
    // tsc ya lo exige, pero un `as` o un JSON importado lo saltaria: se comprueba al ejecutar.
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });

  it('uses the same {placeholders} in both languages for every key', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(es[key]), key).toBe(placeholders(en[key]));
    }
  });

  it('has no empty message', () => {
    for (const lang of ['en', 'es'] as const) {
      for (const [key, text] of Object.entries(MESSAGES[lang])) {
        expect(text.trim().length, `${lang}:${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the interface in English for English keys: no Spanish-only accents in en', () => {
    for (const [key, text] of Object.entries(en)) {
      expect(text, key).not.toMatch(/[¿¡ñ]/);
    }
  });
});

describe('translate', () => {
  it('returns each language its own text', () => {
    expect(translate('en', 'nav.rewards')).toBe('Rewards');
    expect(translate('es', 'nav.rewards')).toBe('Recompensas');
  });

  it('replaces {params}, including numbers and repeated markers', () => {
    expect(translate('en', 'header.updateTo', { version: '0.4.0' })).toBe('Update to v0.4.0');
    expect(translate('es', 'header.updateTo', { version: 2 })).toBe('Actualizar a v2');
  });

  it('leaves a marker visible when its param is missing', () => {
    expect(translate('en', 'header.updateTo', {})).toBe('Update to v{version}');
  });
});

describe('language validation', () => {
  it('defaults to English', () => {
    expect(DEFAULT_LANG).toBe('en');
    expect(toLang(undefined)).toBe('en');
    expect(toLang('fr')).toBe('en');
    expect(toLang('es')).toBe('es');
    expect(isLang('en')).toBe(true);
    expect(isLang('EN')).toBe(false);
    expect(isLang(null)).toBe(false);
  });
});

describe('language persistence', () => {
  it('starts in English on a fresh database', () => {
    expect(getLanguage(createTestDb())).toBe('en');
  });

  it('stores the chosen language and reads it back', () => {
    const db = createTestDb();
    setLanguage(db, 'es');
    expect(getLanguage(db)).toBe('es');
    setLanguage(db, 'en');
    expect(getLanguage(db)).toBe('en');
  });

  it('rejects an unknown language and keeps the stored one', () => {
    const db = createTestDb();
    setLanguage(db, 'es');
    expect(() => setLanguage(db, 'fr')).toThrow();
    expect(getLanguage(db)).toBe('es');
  });

  it('falls back to English when the stored value was edited by hand', () => {
    const db = createTestDb();
    db.prepare("INSERT INTO meta (key, value) VALUES ('language', 'klingon')").run();
    expect(getLanguage(db)).toBe('en');
  });
});

describe('server-built texts follow the stored language', () => {
  it('quest titles come out in the language saved in settings', () => {
    const db = createTestDb();
    expect(listQuestsWithProgress(db)[0].title).toBe('Daily Trilogy');
    setLanguage(db, 'es');
    expect(listQuestsWithProgress(db)[0].title).toBe('Trilogía del Día');
  });
});

describe('dynamic keys cover every catalog id', () => {
  const has = (key: string) => key in en && key in es;
  it('every achievement has a name and a description', () => {
    for (const a of ACHIEVEMENTS_CATALOG) {
      expect(has(`ach.${a.id}.name`), a.id).toBe(true);
      expect(has(`ach.${a.id}.desc`), a.id).toBe(true);
    }
  });
  it('every Premier tier and every case-battle bot has its labels', () => {
    for (const tier of PREMIER_TIERS) expect(has(`premier.${tier.id}`), tier.id).toBe(true);
    for (const bot of BOTS) {
      expect(has(`bot.${bot.id}.title`), bot.id).toBe(true);
      expect(has(`bot.${bot.id}.quote`), bot.id).toBe(true);
    }
  });
  it('every task category label exists', () => {
    for (const id of ['all', 'general', 'trabajo', 'estudio', 'salud', 'personal']) {
      expect(has(`cat.${id}`), id).toBe(true);
    }
  });
});
