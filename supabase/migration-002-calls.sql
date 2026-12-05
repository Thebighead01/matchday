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
