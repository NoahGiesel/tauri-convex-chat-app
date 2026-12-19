# Match pins spec

A Match pin fixes one football match at the top of a direct chat. It is added from the Match day list that `/partite` opens: today's or tomorrow's matches, grouped by competition. It shows in the same chip row as the Team pins, with the same chip states, goal toasts and Match drawer, and goes away by itself the morning after the match.

Terms such as Match pin, Match day list, Team pin and System line are defined in [`GLOSSARY.md`](../GLOSSARY.md). Everything not written here works as in the [Team pins spec](TEAM-PINS-SPEC.md).

## Rules

- **`/partite`** opens the Match day list above the message box. It is in `DIRECT_ONLY`, so it is not offered in a group chat.
- **Two tabs:** Today and Tomorrow, each the local day from midnight to midnight. The day is fixed when the list opens or the tab changes.
- **A click on a row pins the match**; a click on a pinned row unpins it. Either person can add or remove a Match pin, and both see it.
- **At most 5 Match pins** per chat, on top of the 5 Team pins. A 6th is refused inside the list.
- **No duplicate match** in a chat.
- **A match that a Team pin already shows cannot be pinned:** a row whose home or away team is a Team pin of the chat is marked and disabled. If a team is pinned after one of its matches, the team's chip shows the match and the Match pin stays hidden until the team is unpinned or the pin expires.
- **A System line** reports each add and remove, e.g. "📌 Stefan pinned Fiorentina – Juventus". Expiry writes no line.
- **Expiry:** the pin goes away at 6 a.m. local time (of the person who pinned it) after the match, the same moment a finished match leaves a Team pin's chip. The server clamps that time to between kick-off + 2 h and kick-off + 36 h. At expiry, a match that is not closed and kicked off less than 6 h ago (delayed, moved) keeps its pin one more hour.
- **Live and goals:** a Match pin's match is polled like a Team pin's (live, or within 60 minutes of kick-off), and its goals reach the chat as goal toasts.
- **Drawer:** a Match pin's chip opens the Match drawer with the Match tab only (events, lineups, stats). The Matches and Standings tabs belong to a team and are not shown.

The server enforces every rule. The list shows the refusals, but it is not what stops them.

## Competitions

`DAY_LEAGUES` in `convex/footballLeagues.ts`, in list order: Serie A, Premier League, LaLiga, Bundesliga, Ligue 1, Champions League, Europa League, Conference League, Coppa Italia, FA Cup, EFL Cup, Copa del Rey, DFB-Pokal, Coupe de France, World Cup, Euro, Nations League, World Cup qualifiers (UEFA), Euro qualifiers, international friendlies.

## Data and refresh

| Table | Holds | Indexes |
|---|---|---|
| `matchPins` | `conversationId`, `eventId`, `matchId`, `pinnedBy`, `pinnedAt`, `expiresAt` | by conversation; by conversation and event; by match |
| `footballScoreboards` | one row per competition and ESPN day: the day's matches, `fetchedAt` | by league and day; by day |
| `footballScoreboardRequests` | when an ESPN day was last asked for | by day |

- **Opening the list** (and every 3 minutes while it is open) calls `footballDays.request` for the local day. The server maps it to the ESPN days that cover it (two, sometimes three) and reads every competition's scoreboard for each, at most once every 3 minutes per ESPN day whoever asks, and only for days between two days ago and three days ahead. A competition whose read fails keeps its last rows.
- **`footballDays.list`** returns the day's matches by competition. A match that is already followed (pinned) uses its fresher `footballMatches` row.
- **Pinning** copies the match from the stored scoreboard into `footballMatches`, so the live tick, the goal toasts and the drawer find it.
- **The 6 h cron** also re-reads the scoreboards of pinned matches that have not started, so a moved kick-off arrives and the chip is not marked unavailable after 12 h.
- **The daily cleanup** keeps every match that has a Match pin, and deletes scoreboards and requests older than 3 days.
