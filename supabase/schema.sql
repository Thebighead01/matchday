-- Matchday schema. Run once in Supabase: SQL Editor -> paste -> Run.
-- All access goes through the server with the service role key, so RLS is enabled with no policies
-- (nothing is readable from the browser directly).

create table if not exists leagues (
  id integer primary key,              -- API-Football league id
  name text not null,
  country text,
  season integer,                      -- current season year as API-Football uses it
  logo text,
  results_synced_at timestamptz
);

create table if not exists teams (
  id integer primary key,              -- API-Football team id
  name text not null,
  logo text
);

create table if not exists fixtures (
  id integer primary key,              -- API-Football fixture id
  league_id integer not null references leagues(id),
  season integer not null,
  kickoff timestamptz not null,
  status text not null,                -- NS, 1H, HT, 2H, FT, AET, PEN, PST, CANC ...
  home_id integer not null references teams(id),
  away_id integer not null references teams(id),
  home_goals integer,
  away_goals integer,
  round text,
  venue text,
  updated_at timestamptz default now()
);
create index if not exists fixtures_kickoff_idx on fixtures(kickoff);
create index if not exists fixtures_league_season_idx on fixtures(league_id, season);

-- Pre-match odds. One row per fixture/bookmaker/market/selection.
create table if not exists odds (
  fixture_id integer not null references fixtures(id) on delete cascade,
  bookmaker text not null,
  market text not null,                -- our market key, e.g. 1X2, OU25, GG, DC
  selection text not null,             -- e.g. 1, X, 2, O, U, Y, N, 1X
  price numeric not null,
  updated_at timestamptz default now(),
  primary key (fixture_id, bookmaker, market, selection)
);

create table if not exists injuries (
  fixture_id integer not null references fixtures(id) on delete cascade,
  team_id integer not null,
  player text not null,
  type text,                           -- Missing Fixture / Questionable
  reason text,
  primary key (fixture_id, team_id, player)
);

-- Fitted team strengths per league.
create table if not exists ratings (
  league_id integer not null references leagues(id),
  team_id integer not null references teams(id),
  attack numeric not null,
  defence numeric not null,
  games numeric not null,              -- effective (weighted) games behind the rating
  primary key (league_id, team_id)
);
create table if not exists league_params (
  league_id integer primary key references leagues(id),
  mu numeric not null,                 -- baseline away goals per game
  home_adv numeric not null,
  rho numeric not null,
  fitted_at timestamptz default now(),
  matches_used integer not null
);

-- Research agent output, latest per fixture is used.
create table if not exists research (
  id bigserial primary key,
  fixture_id integer not null references fixtures(id) on delete cascade,
  model text not null,
  result jsonb not null,               -- adjustments, notes, absences, confidence, sources
  cost_searches integer,
  created_at timestamptz default now()
);
create index if not exists research_fixture_idx on research(fixture_id, created_at desc);

-- Your own odds typed in from SportyBet (overrides API odds for edge).
create table if not exists my_odds (
  fixture_id integer not null references fixtures(id) on delete cascade,
  market text not null,
  selection text not null,
  price numeric not null,
  updated_at timestamptz default now(),
  primary key (fixture_id, market, selection)
);

-- Bets / tracked picks. A slip groups legs; singles are slips of one leg.
create table if not exists slips (
  id bigserial primary key,
  created_at timestamptz default now(),
  stake numeric not null default 0,     -- in your currency (NGN)
  total_odds numeric,
  booking_code text,
  status text not null default 'open', -- open, won, lost, void
  payout numeric,
  note text
);
create table if not exists legs (
  id bigserial primary key,
  slip_id bigint not null references slips(id) on delete cascade,
  fixture_id integer not null references fixtures(id),
  market text not null,
  selection text not null,
  label text not null,
  model_prob numeric not null,
  price numeric,
  status text not null default 'open'  -- open, won, lost, void
);
create index if not exists legs_fixture_idx on legs(fixture_id);

alter table leagues enable row level security;
alter table teams enable row level security;
alter table fixtures enable row level security;
alter table odds enable row level security;
alter table injuries enable row level security;
alter table ratings enable row level security;
alter table league_params enable row level security;
alter table research enable row level security;
alter table my_odds enable row level security;
alter table slips enable row level security;
alter table legs enable row level security;

-- Newer Supabase projects don't grant table access automatically. The app uses the service role.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- ===== included from migration-002-calls.sql =====
-- Matchday update 002: predictions, analysis and track record.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run more than once.

alter table fixtures add column if not exists home_ht integer;
alter table fixtures add column if not exists away_ht integer;
alter table league_params add column if not exists h1_share numeric;

-- Recent match history per team (for the written analysis)
create table if not exists team_stats (
  league_id integer not null references leagues(id),
  team_id integer not null references teams(id),
  fd_name text not null,
  hist jsonb not null,
  updated_at timestamptz default now(),
  primary key (league_id, team_id)
);

-- Every call the app makes, graded after the match
create table if not exists calls (
  id bigserial primary key,
  fixture_id integer not null references fixtures(id) on delete cascade,
  market text not null,
  selection text not null,
  label text not null,
  sporty text not null,
  prob numeric not null,
  tier text not null,
  min_odds numeric,
  is_main boolean not null default false,
  status text not null default 'open',  -- open, won, lost, void
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  settled_at timestamptz,
  unique (fixture_id, market, selection)
);
create index if not exists calls_status_idx on calls(status);

alter table team_stats enable row level security;
alter table calls enable row level security;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
