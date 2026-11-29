/** Quanti media per pagina nel pannello della chat: la prima pagina è l'anteprima dei 4 più recenti. */
export const MEDIA_PER_PAGE = 4;

/**
 * Una pagina dei media già scaricati: quali mostrare, se si può andare avanti o indietro
 * e se conviene chiedere altri messaggi al server (si scarica in anticipo la pagina dopo, così "›" non aspetta).
 */
export function mediaPage<T>(items: T[], page: number, canLoadMore: boolean) {
  const start = page * MEDIA_PER_PAGE;
  return {
    shown: items.slice(start, start + MEDIA_PER_PAGE),
    hasPrev: page > 0,
    hasNext: items.length > start + MEDIA_PER_PAGE || canLoadMore,
    needsMore: canLoadMore && items.length < start + 2 * MEDIA_PER_PAGE,
  };
}

/** L'ultima pagina che ha dei media (0 se non ce ne sono): dove tornare se quella aperta si svuota. */
export function lastPage(count: number): number {
  return Math.max(0, Math.ceil(count / MEDIA_PER_PAGE) - 1);
}
