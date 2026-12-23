export interface ElementLike {
  classList?: { contains(cls: string): boolean };
  getAttribute?(attr: string): string | null;
  querySelector?(selector: string): unknown;
}

/**
 * Determina si un nodo hermano del escenario o de main debe quedar inerte (inert)
 * mientras el escenario de apertura de cofre está abierto.
 *
 * Excepciones:
 * - El propio escenario y el contenedor main no van inert.
 * - .toast-container no va inert para que los avisos sigan oyéndose.
 * - Nodos con role="alert" (o que contengan un role="alert") no van inert
 *   para que los mensajes de error sean anunciados por lectores de pantalla.
 */
export function shouldElementBeInert(
  el: ElementLike,
  stage: ElementLike | null,
  main: ElementLike | null
): boolean {
  if (el === stage || el === main) return false;
  if (el.classList?.contains('toast-container')) return false;
  if (el.getAttribute?.('role') === 'alert' || el.querySelector?.('[role="alert"]')) {
    return false;
  }
  return true;
}
