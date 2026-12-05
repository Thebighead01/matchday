// Match team names between data sources (football-data.co.uk uses short names like "Man United",
// API-Football uses "Manchester United"). Pure functions, unit-tested.

const ALIASES: Record<string, string> = {
  "man united": "manchester united", "man utd": "manchester united", "man city": "manchester city",
  "nottm forest": "nottingham forest", "nott'm forest": "nottingham forest", "notts forest": "nottingham forest",
  "wolves": "wolverhampton wanderers", "spurs": "tottenham hotspur", "tottenham": "tottenham hotspur",
  "west brom": "west bromwich albion", "qpr": "queens park rangers", "sheffield weds": "sheffield wednesday",
  "sheffield utd": "sheffield united", "brighton": "brighton hove albion", "newcastle": "newcastle united",
  "west ham": "west ham united", "leeds": "leeds united", "leicester": "leicester city", "ipswich": "ipswich town",
  "hull": "hull city", "coventry": "coventry city", "norwich": "norwich city", "stoke": "stoke city",
  "swansea": "swansea city", "cardiff": "cardiff city", "luton": "luton town", "oxford": "oxford united",
  "plymouth": "plymouth argyle", "preston": "preston north end", "derby": "derby county", "bolton": "bolton wanderers",
  "blackburn": "blackburn rovers", "bristol city": "bristol city", "lincoln": "lincoln city", "charlton": "charlton athletic",
  "birmingham": "birmingham city", "wycombe": "wycombe wanderers", "huddersfield": "huddersfield town",
  "ath madrid": "atletico madrid", "atl madrid": "atletico madrid", "ath bilbao": "athletic club", "athletic bilbao": "athletic club",
  "sociedad": "real sociedad", "betis": "real betis", "espanol": "espanyol", "celta": "celta vigo", "vallecano": "rayo vallecano",
  "la coruna": "deportivo la coruna", "alaves": "deportivo alaves", "sp gijon": "sporting gijon", "las palmas": "las palmas",
  "m'gladbach": "borussia monchengladbach", "mgladbach": "borussia monchengladbach", "ein frankfurt": "eintracht frankfurt",
  "fc koln": "1 fc koln", "koln": "1 fc koln", "leverkusen": "bayer leverkusen", "dortmund": "borussia dortmund",
  "hamburg": "hamburger sv", "mainz": "fsv mainz 05", "hoffenheim": "1899 hoffenheim", "bayern munich": "bayern munchen",
  "st pauli": "st pauli", "heidenheim": "1 fc heidenheim", "union berlin": "union berlin", "stuttgart": "vfb stuttgart",
  "werder bremen": "werder bremen", "wolfsburg": "vfl wolfsburg", "bochum": "vfl bochum", "augsburg": "fc augsburg", "freiburg": "sc freiburg",
  "paris sg": "paris saint germain", "psg": "paris saint germain", "st etienne": "saint etienne", "marseille": "olympique marseille",
  "lyon": "olympique lyonnais", "inter": "inter", "milan": "ac milan", "roma": "as roma", "verona": "hellas verona",
  "psv eindhoven": "psv", "for sittard": "fortuna sittard", "nijmegen": "nec nijmegen", "waalwijk": "rkc waalwijk",
  "sp lisbon": "sporting cp", "sporting": "sporting cp", "guimaraes": "vitoria guimaraes", "sp braga": "sc braga",
  "buyuksehyr": "basaksehir", "istanbul basaksehir": "basaksehir", "karagumruk": "fatih karagumruk", "goztep": "goztepe",
  "st johnstone": "st johnstone", "st mirren": "st mirren", "hearts": "heart of midlothian", "dundee united": "dundee utd",
};

const STOP = new Set(["fc", "afc", "cf", "sc", "ac", "as", "ss", "ssc", "us", "club", "calcio", "de", "del", "la", "cd", "ud", "sd", "rc", "vfl", "vfb", "tsg", "fk", "sk", "the", "and", "&"]);

export function normalise(name: string): string {
  let s = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae")
    .replace(/[.'’`]/g, "").replace(/[^a-z0-9& ]+/g, " ").replace(/\s+/g, " ").trim();
  if (ALIASES[s]) s = ALIASES[s];
  return s;
}

function tokens(name: string): string[] {
  return normalise(name).split(" ").filter((t) => t && !STOP.has(t));
}

/** 0..1 similarity between two team names. */
export function similarity(a: string, b: string): number {
  const na = normalise(a), nb = normalise(b);
  if (na === nb) return 1;
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const A = new Set(ta), B = new Set(tb);
  let inter = 0;
  for (const t of A) if (B.has(t) || [...B].some((u) => (t.length >= 4 && u.startsWith(t)) || (u.length >= 4 && t.startsWith(u)))) inter++;
  const jacc = inter / (A.size + B.size - inter);
  const contain = inter / Math.min(A.size, B.size);
  return Math.max(jacc, contain * 0.9);
}

/**
 * Assign each target (id, name) to its best source name, one-to-one, best scores first.
 * Returns Map<targetId, sourceName>. Pairs below `min` are left unmatched.
 */
export function matchTeams(targets: { id: number; name: string }[], sources: string[], min = 0.6): Map<number, string> {
  const pairs: { id: number; src: string; s: number }[] = [];
  for (const t of targets) for (const src of sources) {
    const s = similarity(t.name, src);
    if (s >= min) pairs.push({ id: t.id, src, s });
  }
  pairs.sort((a, b) => b.s - a.s);
  const out = new Map<number, string>(), used = new Set<string>();
  for (const p of pairs) {
    if (out.has(p.id) || used.has(p.src)) continue;
    out.set(p.id, p.src);
    used.add(p.src);
  }
  return out;
}
