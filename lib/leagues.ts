// Leagues synced when LEAGUE_MODE=tracked. IDs are API-Football league ids.
// Override with LEAGUE_IDS=39,140,... in the environment. To find an id, call /leagues?search=name
// (or open the API-Football dashboard's league list). SportyBet lists far more; switch LEAGUE_MODE=all
// on a paid plan to cover every league that has fixtures on the synced dates.
export const TRACKED_LEAGUES: { id: number; name: string }[] = [
  { id: 39, name: "Premier League" },
  { id: 40, name: "Championship" },
  { id: 140, name: "La Liga" },
  { id: 135, name: "Serie A" },
  { id: 78, name: "Bundesliga" },
  { id: 61, name: "Ligue 1" },
  { id: 88, name: "Eredivisie" },
  { id: 94, name: "Primeira Liga" },
  { id: 2, name: "UEFA Champions League" },
  { id: 3, name: "UEFA Europa League" },
  { id: 848, name: "UEFA Conference League" },
  { id: 203, name: "Süper Lig" },
  { id: 144, name: "Belgian Pro League" },
  { id: 179, name: "Scottish Premiership" },
  { id: 307, name: "Saudi Pro League" },
];
