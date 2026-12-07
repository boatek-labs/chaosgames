-- Engagement: free events, non-cash account rewards, creator statistics, referrals and web push.
-- Additive and safe to run repeatedly against the existing Neon database.

alter table users add column if not exists notify_challenges boolean not null default true;

create table if not exists events (
  slug text primary key,
  title text not null,
  summary text not null default '',
  description text not null default '',
  status text not null default 'draft' check (status in ('draft','open','closed','completed')),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  max_participants integer,
  reward_type text not null check (reward_type in ('premium_feature','full_game_access','custom')),
  reward_title text not null,
  reward_game text,
  reward_feature text,
  reward_description text not null,
  reward_instructions text not null default '',
  winner_count integer not null default 1 check (winner_count between 1 and 50),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_participants is null or max_participants > 0)
);
create index if not exists events_status_date_idx on events(status,starts_at);

create table if not exists event_registrations (
  id bigserial primary key,
  event_slug text not null references events(slug) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  in_game_name text not null,
  team_name text not null default '',
  status text not null default 'registered' check (status in ('registered','winner','disqualified')),
  created_at timestamptz not null default now(),
  unique(event_slug,user_id)
);
create index if not exists event_registrations_user_idx on event_registrations(user_id,created_at desc);

create table if not exists event_rewards (
  id bigserial primary key,
  event_slug text not null references events(slug) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  reward_type text not null check (reward_type in ('premium_feature','full_game_access','custom')),
  reward_title text not null,
  game_slug text,
  feature_code text,
  reward_description text not null,
  claim_instructions text not null default '',
  status text not null default 'pending' check (status in ('pending','granted','revoked')),
  granted_by uuid references users(id) on delete set null,
  granted_at timestamptz,
  revoked_at timestamptz,
  audit_note text not null default '',
  created_at timestamptz not null default now(),
  unique(event_slug,user_id)
);
create index if not exists event_rewards_user_status_idx on event_rewards(user_id,status);

create table if not exists referral_codes (
  user_id uuid primary key references users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists referral_visits (
  code text not null references referral_codes(code) on delete cascade,
  visitor_hash text not null,
  visit_day date not null default current_date,
  created_at timestamptz not null default now(),
  primary key(code,visitor_hash,visit_day)
);
create table if not exists referral_signups (
  id bigserial primary key,
  code text not null references referral_codes(code) on delete cascade,
  referrer_id uuid not null references users(id) on delete cascade,
  referred_user_id uuid not null unique references users(id) on delete cascade,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (referrer_id <> referred_user_id)
);
create index if not exists referral_signups_referrer_idx on referral_signups(referrer_id,created_at desc);

create table if not exists creator_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  handle text not null unique,
  display_name text not null,
  title text not null default '',
  bio text not null default '',
  games text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references users(id) on delete cascade,
  subscription jsonb not null,
  verified_at timestamptz,
  last_verified_at timestamptz,
  disabled_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on push_subscriptions(user_id,verified_at);

create table if not exists daily_challenges (
  challenge_date date primary key,
  title text not null,
  body text not null,
  url text not null default '/events',
  active boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists push_deliveries (
  id bigserial primary key,
  endpoint text not null,
  user_id uuid not null references users(id) on delete cascade,
  challenge_date date not null,
  status text not null check (status in ('sending','sent','failed','expired')),
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(endpoint,challenge_date)
);
create index if not exists push_deliveries_user_idx on push_deliveries(user_id,challenge_date);

-- A short one-time browser-to-game authorization code avoids trusting a client-supplied user ID.
create table if not exists game_auth_codes (
  code_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  game_slug text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists game_auth_codes_expiry_idx on game_auth_codes(expires_at);

create table if not exists game_access_tokens (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  game_slug text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists game_access_tokens_user_idx on game_access_tokens(user_id,game_slug,expires_at);

-- Audit trail for winner draws (random or leaderboard).
create table if not exists event_draws (
  id bigserial primary key,
  event_slug text not null references events(slug) on delete cascade,
  mode text not null check (mode in ('random','leaderboard')),
  picked jsonb not null default '[]',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
