import { en, type MessageKey } from './i18n-en';
import { es } from './i18n-es';

export type { MessageKey };

export type Lang = 'en' | 'es';
export const LANGS: readonly Lang[] = ['en', 'es'];
export const DEFAULT_LANG: Lang = 'en';

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'es';
}

/** Valor guardado o ausente -> idioma valido; cualquier otra cosa cae al default. */
export function toLang(value: unknown): Lang {
  return isLang(value) ? value : DEFAULT_LANG;
}

export const MESSAGES: Record<Lang, Record<MessageKey, string>> = { en, es };

/** Locale BCP 47 para fechas. Los numeros de XP no usan `Intl` (ver `formatXp`). */
export const LOCALE: Record<Lang, string> = { en: 'en-US', es: 'es' };

export type Params = Record<string, string | number>;

/**
 * Busca `key` en el idioma y reemplaza `{nombre}` con `params`. Un marcador sin valor se
 * deja visible (`{n}`) en vez de esconder el hueco: se nota en pantalla y en los tests.
 */
export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const template = MESSAGES[lang][key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole
  );
}
