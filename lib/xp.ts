/**
 * El XP se guarda como entero en centésimas, nunca como decimal.
 *
 * El motivo es la economía de las cajas: la más barata del catálogo vale US$0,39 y las
 * skins comunes valen centavos. Con el XP redondeado a entero todo eso costaba 1 XP, o
 * sea que abrir y revender salía gratis y el saldo se volvía una impresora.
 *
 * Con flotantes el problema cambia de forma pero no se va: 0,1 + 0,2 no da 0,3, y un saldo
 * que se suma y se resta miles de veces acumula el error hasta que el número que muestra
 * la pantalla no es el que tiene la base.
 *
 * Entero en centésimas resuelve las dos cosas a la vez. 1 XP = 100 unidades, y como
 * `usdToXpUnits` mapea US$1 a 1 XP, una unidad es exactamente un centavo de dólar.
 *
 * La regla: la base, las rutas y todo el cálculo hablan SIEMPRE en unidades. La conversión
 * pasa solo en tres bordes: `formatXp` para mostrar, `parseXpInput` para leer lo que
 * escribe el usuario, y `clampXpUnits` para lo que devuelve el modelo.
 */
import { DEFAULT_LANG, type Lang } from './i18n';

export const XP_SCALE = 100;

/** XP entero → unidades. */
export function toXpUnits(xp: number): number {
  return Math.round(xp * XP_SCALE);
}

export const MIN_XP_UNITS = toXpUnits(5);
export const MAX_XP_UNITS = toXpUnits(100);

/**
 * El modelo devuelve XP entero de 5 a 100: su prompt habla en esa escala y pedirle
 * centésimas no tendría sentido para una tarea. La conversión pasa acá, que es el único
 * punto por donde ese número entra al sistema.
 */
export function clampXpUnits(rawXp: number): number {
  if (!Number.isFinite(rawXp)) return MIN_XP_UNITS;
  return Math.min(MAX_XP_UNITS, Math.max(MIN_XP_UNITS, toXpUnits(rawXp)));
}

/**
 * Unidades → texto. Sin decimales cuando el valor es XP entero, que es el caso de todas
 * las tareas. `en`: `1200` → `"12"`, `39` → `"0.39"`, `1693700` → `"16,937"`.
 * `es`: `39` → `"0,39"`, `1693700` → `"16.937"`.
 *
 * Formateado a mano y no con `Intl`: esto se renderiza en cliente y servidor, y una
 * diferencia de locale entre los dos es un error de hidratación. El idioma entra como
 * argumento, nunca se lee del entorno.
 */
export function formatXp(units: number, lang: Lang = DEFAULT_LANG): string {
  const thousands = lang === 'es' ? '.' : ',';
  const decimal = lang === 'es' ? ',' : '.';
  const rounded = Math.round(units);
  const abs = Math.abs(rounded);
  const whole = String(Math.floor(abs / XP_SCALE)).replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  const cents = abs % XP_SCALE;
  const body = cents === 0 ? whole : `${whole}${decimal}${String(cents).padStart(2, '0')}`;
  return rounded < 0 ? `-${body}` : body;
}

/**
 * Lo que escribe el usuario → unidades. `es`: coma o punto como decimal (teclado es-419).
 * `en`: el punto es el decimal y la coma es separador de miles, así que `1,234.5` vale
 * 1234,5 y no 1,2345. Devuelve null si no es un número usable, para que quien llama decida
 * el mensaje en vez de recibir un NaN silencioso.
 */
export function parseXpInput(raw: string, lang: Lang = DEFAULT_LANG): number | null {
  const trimmed = raw.trim();
  // En `en` la coma solo vale como separador de miles bien agrupado: "0,39" o "1,5" escritos
  // por costumbre es-419 se rechazan en vez de leerse como 39 o 15 XP.
  if (lang === 'en' && trimmed.includes(',') && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) {
    return null;
  }
  const cleaned = lang === 'es' ? trimmed.replace(',', '.') : trimmed.replace(/,/g, '');
  if (cleaned === '' || !/^\d+(\.\d+)?$/.test(cleaned)) return null;

  const value = Number(cleaned);
  return Number.isFinite(value) ? toXpUnits(value) : null;
}

/** Un nivel son 100 XP (100 * XP_SCALE unidades); el primero es el 1. */
export const UNITS_PER_LEVEL = 100 * XP_SCALE;

export function levelFromUnits(units: number): number {
  return Math.floor(units / UNITS_PER_LEVEL) + 1;
}

export function normalizeDescription(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Dificultades de tarea sin DeepSeek (#34). Los valores caen dentro del clamp 5..100. */
export const DIFFICULTIES = ['trivial', 'easy', 'medium', 'hard', 'epic'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_XP_UNITS: Record<Difficulty, number> = {
  trivial: toXpUnits(5),
  easy: toXpUnits(10),
  medium: toXpUnits(25),
  hard: toXpUnits(50),
  epic: toXpUnits(100),
};

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value);
}

/**
 * XP elegido por el usuario en vez de DeepSeek. `null` = no eligió nada. El modo manual
 * tiene el mismo techo que la dificultad más alta: más que eso imprimiría saldo.
 * `reasoning` se guarda en la tarea y la UI lo traduce al mostrarlo.
 */
export function parseChosenXp(
  difficulty: unknown,
  xpValueUnits: unknown
): { units: number; reasoning: string } | { error: string } | null {
  if (xpValueUnits !== undefined && xpValueUnits !== null) {
    if (
      typeof xpValueUnits !== 'number' ||
      !Number.isInteger(xpValueUnits) ||
      xpValueUnits < MIN_XP_UNITS ||
      xpValueUnits > MAX_XP_UNITS
    ) {
      return { error: 'xpValueUnits invalido: entero entre 500 y 10000' };
    }
    return { units: xpValueUnits, reasoning: 'manual' };
  }
  if (difficulty !== undefined && difficulty !== null) {
    if (!isDifficulty(difficulty)) return { error: 'difficulty invalida' };
    return { units: DIFFICULTY_XP_UNITS[difficulty], reasoning: `difficulty:${difficulty}` };
  }
  return null;
}
