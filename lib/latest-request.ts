/**
 * Pide y guarda solo la respuesta mas reciente. Un fallo no toca el ultimo valor bueno: se
 * avisa aparte, para que la pantalla no muestre un 0 que nadie midio.
 */
export function latestRequest<T>(
  load: () => Promise<T>,
  on: { value: (value: T) => void; failed: (failed: boolean) => void }
): () => Promise<void> {
  let last = 0;
  return async () => {
    const id = ++last;
    try {
      const value = await load();
      if (id !== last) return;
      on.value(value);
      on.failed(false);
    } catch {
      if (id === last) on.failed(true);
    }
  };
}
