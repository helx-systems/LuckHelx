export interface ElementLike {
  classList?: { contains(cls: string): boolean };
  getAttribute?(attr: string): string | null;
  querySelector?(selector: string): unknown;
}

/**
 * Determina si un nodo debe quedar inerte (inert) mientras el escenario de apertura de cofre
 * está abierto. `keep` es el hermano que contiene al escenario, o el escenario mismo.
 *
 * Excepciones:
 * - `keep` no va inert.
 * - .toast-container no va inert para que los avisos sigan oyéndose.
 * - Nodos con role="alert" (o que contengan un role="alert") no van inert
 *   para que los mensajes de error sean anunciados por lectores de pantalla.
 */
export function shouldElementBeInert(el: ElementLike, keep: ElementLike): boolean {
  if (el === keep) return false;
  if (el.classList?.contains('toast-container')) return false;
  if (el.getAttribute?.('role') === 'alert' || el.querySelector?.('[role="alert"]')) {
    return false;
  }
  return true;
}
