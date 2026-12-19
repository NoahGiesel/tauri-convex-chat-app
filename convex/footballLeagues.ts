/** Le competizioni che il tab Partite non mostra mai (docs/MATCH-DRAWER-SPEC.md, Matches tab). */
export const FRIENDLY_LEAGUES = ["club.friendly", "fifa.friendly"];

/**
 * Le competizioni della lista di `/partite`, nell'ordine in cui compaiono (docs/MATCH-PINS-SPEC.md): i campionati
 * e le coppe europee dell'indice, le coppe nazionali, poi le nazionali. `label` è il nome mostrato nella lista.
 */
export const DAY_LEAGUES: { league: string; label: string }[] = [
  { league: "ita.1", label: "Serie A" },
  { league: "eng.1", label: "Premier League" },
  { league: "esp.1", label: "LaLiga" },
  { league: "ger.1", label: "Bundesliga" },
  { league: "fra.1", label: "Ligue 1" },
  { league: "uefa.champions", label: "Champions League" },
  { league: "uefa.europa", label: "Europa League" },
  { league: "uefa.europa.conf", label: "Conference League" },
  { league: "ita.coppa_italia", label: "Coppa Italia" },
  { league: "eng.fa", label: "FA Cup" },
  { league: "eng.league_cup", label: "EFL Cup" },
  { league: "esp.copa_del_rey", label: "Copa del Rey" },
  { league: "ger.dfb_pokal", label: "DFB-Pokal" },
  { league: "fra.coupe_de_france", label: "Coupe de France" },
  { league: "fifa.world", label: "FIFA World Cup" },
  { league: "uefa.euro", label: "UEFA Euro" },
  { league: "uefa.nations", label: "UEFA Nations League" },
  { league: "fifa.worldq.uefa", label: "World Cup Qualifying – UEFA" },
  { league: "uefa.euroq", label: "UEFA Euro Qualifying" },
  { league: "fifa.friendly", label: "International Friendly" },
];
