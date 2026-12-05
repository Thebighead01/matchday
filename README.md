# Matchday

Personal football prediction app: statistical model + AI research agent + bet tracker.
Next.js 15 on Vercel, Supabase (Postgres), API-Football for data, Claude API for research.

## What it does

- **Fixtures** for yesterday → today + 2 days, every tracked league, with model 1X2 probabilities and a value badge where a price beats the model.
- **Model**: time-weighted Dixon–Coles team ratings fitted per league from this season and last season's results (free CSVs from football-data.co.uk for the main European leagues, matched to API-Football teams by name; API-Football history on a paid plan for the rest) (recent games count more, every team is pulled toward average so small samples don't overreact). Prices 1X2, double chance, over/under 1.5/2.5/3.5 and GG/NG, then blends with the bookmaker's margin-free odds (`MARKET_BLEND`, default 0.5).
- **Research agent** (per match, on demand): Claude searches current news for injuries, suspensions, rotation, motivation and form, writes a sourced dossier, and converts it into bounded adjustments (±20% max) to each side's attack and defence.
- **Slip builder**: add selections, enter your SportyBet odds, see combined odds, model probability and expected return, copy the slip, save it to the tracker.
- **Tracker**: auto-settles legs and slips from results, shows P&L, ROI, hit rate and a calibration table (does a "70%" pick actually win 70% of the time?).

## Setup (about 20 minutes)

1. **API-Football**: sign up at <https://dashboard.api-football.com> (free plan, no card). Copy the API key.
2. **Supabase**: create a project at <https://supabase.com>. In *SQL Editor*, paste `supabase/schema.sql` and run it. From *Settings → API* copy the project URL and the `service_role` key.
3. **Anthropic**: create an API key at <https://console.anthropic.com> and add a little credit.
4. **Deploy**: push this folder to a private GitHub repo, import it in Vercel, and add the environment variables from `.env.example`:
   - `API_FOOTBALL_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`
   - `APP_PASSWORD` (what you'll log in with), `APP_SECRET` and `CRON_SECRET` (long random strings, e.g. `openssl rand -hex 32`)
5. Open the site, sign in, press **Sync data**. The first sync fetches fixtures, then each league's season history and fits the model. On the free plan (10 requests/minute) a full first sync takes several runs: press Sync again until it says it's finished.

Local development: copy `.env.example` to `.env.local`, fill it in, `npm install`, `npm run dev`. Run model tests with `npm test`.

## Daily use

The Vercel cron runs a sync every morning (05:00 UTC). Before betting: open the day, filter **Value only**, open a match, **Run research** on the ones you're considering, type SportyBet's odds into the markets table, add picks to the slip, save it with your stake and booking code.

## Costs and quotas

| | Free | Paid |
|---|---|---|
| API-Football | 100 requests/day, 10/minute | Pro $19/month: 7,500/day |
| Claude research | — | ~$0.15–0.40 per match researched |
| Vercel, Supabase | free tiers | — |

A daily sync uses roughly: 4 fixture calls + 1 per league needing a results refresh + up to 3 odds pages per day + 3 injury calls. With the 15 default leagues that fits the free plan once the first sync is done. For every league SportyBet lists, set `LEAGUE_MODE=all` and move to a paid plan. Edit the tracked list in `lib/leagues.ts` or set `LEAGUE_IDS`.

The free API-Football plan can't read the current season's results, so history comes from football-data.co.uk for England (4 tiers), Spain, Italy, Germany, France (2 tiers each), Netherlands, Portugal, Turkey, Belgium, Scotland and Greece. Other leagues (Saudi, European cups) show "no model yet" and only the bookmaker's view, with no edges, until you set `API_FOOTBALL_PLAN=paid` on a paid plan.

## Honest limits

- The bookmaker's odds already include most public information. The model's job is to find the few prices that are wrong, not to pick winners. Accumulators multiply the margin against you.
- Cups and European games mix teams from different leagues; ratings there are thin until a few rounds are played (shown as **thin data**, and the market carries more weight).
- Judge the model on the tracker after 100+ settled legs, not on one weekend.

## Roadmap

- [x] Data sync, model, research agent, slip builder, tracker
- [ ] SportyBet booking codes (final step). SportyBet has no public API. Options, in order of preference:
  1. Browser automation in your own Chrome (adds the selections on sportybet.com and reads the code back; never places a bet).
  2. Calling the betslip-share endpoint their site uses. Unofficial, may change without notice and may breach their terms.
  This needs mapping our fixtures to SportyBet's event IDs (match by teams + kickoff), which is the main work.
