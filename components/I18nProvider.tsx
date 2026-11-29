'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LANG,
  type Lang,
  LOCALE,
  type MessageKey,
  type Params,
  translate,
} from '@/lib/i18n';
import { formatXp, parseXpInput } from '@/lib/xp';

export interface I18n {
  lang: Lang;
  /** BCP 47, para `toLocaleDateString` y similares. */
  locale: string;
  t: (key: MessageKey, params?: Params) => string;
  fmtXp: (units: number) => string;
  parseXp: (raw: string) => number | null;
  /** Solo cambia el estado local; persistir es cosa de quien llama (`POST /api/settings`). */
  setLang: (lang: Lang) => void;
}

const fallback: I18n = {
  lang: DEFAULT_LANG,
  locale: LOCALE[DEFAULT_LANG],
  t: (key, params) => translate(DEFAULT_LANG, key, params),
  fmtXp: (units) => formatXp(units, DEFAULT_LANG),
  parseXp: (raw) => parseXpInput(raw, DEFAULT_LANG),
  setLang: () => {},
};

const I18nContext = createContext<I18n>(fallback);

/**
 * `initialLang` lo lee el layout (servidor) de la base: el primer render ya sale en el
 * idioma guardado, sin parpadeo y sin diferencia entre servidor y cliente.
 */
export function I18nProvider({
  initialLang,
  children,
}: {
  initialLang: Lang;
  children: React.ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback((key: MessageKey, params?: Params) => translate(lang, key, params), [lang]);

  const value = useMemo<I18n>(
    () => ({
      lang,
      locale: LOCALE[lang],
      t,
      fmtXp: (units) => formatXp(units, lang),
      parseXp: (raw) => parseXpInput(raw, lang),
      setLang: setLangState,
    }),
    [lang, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
