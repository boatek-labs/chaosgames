-- Chaos Games database schema (PostgreSQL / Neon). Safe to run repeatedly.

-- Site content: studio settings, games, roles, devlog posts, FAQ (flexible JSON documents)
create table if not exists content (
  kind       text not null,
  id         text not null,
  data       jsonb not null,
  sort       int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);

-- Player & staff accounts
create table if not exists users (
  id                  uuid primary key default gen_random_uuid(),
  email               text not null unique,
  name                text not null,
  password_hash       text,
  role                text not null default 'player',
  email_verified_at   timestamptz,
  notify_launches     boolean not null default true,
  notify_updates      boolean not null default false,
  newsletter          boolean not null default false,
  created_at          timestamptz not null default now(),
  password_changed_at timestamptz not null default now(),
  last_login_at       timestamptz
);

-- Additive compatibility migrations for databases created by earlier site versions.
-- These are safe to run repeatedly and preserve all existing account rows.
alter table users add column if not exists role text not null default 'player';
alter table users add column if not exists email_verified_at timestamptz;
alter table users add column if not exists notify_launches boolean not null default true;
alter table users add column if not exists notify_updates boolean not null default false;
alter table users add column if not exists newsletter boolean not null default false;
alter table users add column if not exists created_at timestamptz not null default now();
alter table users add column if not exists password_changed_at timestamptz not null default now();
alter table users add column if not exists last_login_at timestamptz;
alter table users add column if not exists avatar text;
alter table users add column if not exists lang text not null default 'en';
alter table users add column if not exists banned_at timestamptz;
-- Email-code accounts may start without a password; users can add one later.
alter table users alter column password_hash drop not null;

-- Keep existing Neon UUID identities and provide defaults for new accounts.
alter table users alter column id set default gen_random_uuid();

create table if not exists sessions (
  id           text primary key,            -- sha256 of the cookie token (raw token never stored)
  user_id uuid not null references users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  user_agent   text,
  ip_hint      text
);
create index if not exists sessions_user_idx on sessions(user_id);

-- Session columns used by sign-in, sliding expiry and the active-device screen.
alter table sessions add column if not exists created_at timestamptz not null default now();
alter table sessions add column if not exists last_seen_at timestamptz not null default now();
alter table sessions add column if not exists expires_at timestamptz;
update sessions set expires_at = coalesce(expires_at, created_at + interval '30 days') where expires_at is null;
alter table sessions alter column expires_at set default (now() + interval '30 days');
alter table sessions alter column expires_at set not null;
alter table sessions add column if not exists user_agent text;
alter table sessions add column if not exists ip_hint text;

-- One-time tokens: email verification, password reset, launch-alert confirmation
create table if not exists auth_tokens (
  id         text primary key,              -- sha256 of token
  user_id uuid references users(id) on delete cascade,
  purpose    text not null,
  payload    jsonb,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists wishlists (
  user_id uuid not null references users(id) on delete cascade,
  slug       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, slug)
);
create table if not exists anon_wishlists (
  slug  text primary key,
  count int not null default 0
);

-- Launch alerts for people without accounts (double opt-in)
create table if not exists launch_alerts (
  id           bigserial primary key,
  email        text not null,
  slug         text not null,
  token        text not null unique,        -- unsubscribe / confirm token
  confirmed_at timestamptz,
  notified_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (email, slug)
);

create table if not exists subscribers (
  email           text primary key,
  token           text not null unique,
  confirmed_at    timestamptz,
  unsubscribed_at timestamptz,
  created_at      timestamptz not null default now()
);

-- Analytics (no cookies, no raw IPs)
create table if not exists downloads (
  id         bigserial primary key,
  slug       text not null,
  platform   text not null,
  version    text,
  country    text,
  day        date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists downloads_day_idx on downloads(day);
create index if not exists downloads_slug_day_idx on downloads(slug, day);

create table if not exists pageviews (
  day   date not null,
  path  text not null,
  views int not null default 0,
  primary key (day, path)
);
create table if not exists visitors (
  day  date not null,
  hash text not null,
  primary key (day, hash)
);

-- Bug & crash tickets
create table if not exists tickets (
  id          text primary key,
  kind        text not null,                -- bug | crash
  status      text not null default 'open',
  game        text not null,
  platform    text, version text, severity text, device text,
  title       text,
  description text not null,
  steps       text,
  log         text,
  email       text,
  public_note text,
  is_public   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table if not exists attachments (
  id         text primary key,
  ticket_id  text references tickets(id) on delete cascade,
  mime       text not null,
  name       text,
  bytes      bytea not null,
  created_at timestamptz not null default now()
);

-- Job applications, contact messages
create table if not exists inbox (
  id         bigserial primary key,
  kind       text not null,
  status     text not null default 'new',
  data       jsonb not null,
  note       text,
  created_at timestamptz not null default now()
);

-- Outgoing email queue (held until SMTP is configured)
create table if not exists mail_outbox (
  id         bigserial primary key,
  to_email   text not null,
  subject    text not null,
  html       text not null,
  text       text not null,
  headers    jsonb,
  kind       text,
  status     text not null default 'queued',  -- queued | held | sent | failed
  attempts   int not null default 0,
  error      text,
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index if not exists mail_outbox_status_idx on mail_outbox(status);
alter table mail_outbox add column if not exists campaign_id bigint;
alter table mail_outbox add column if not exists sending_at timestamptz;
create index if not exists mail_outbox_campaign_idx on mail_outbox(campaign_id) where campaign_id is not null;

-- Who has already received a launch email for a game (prevents duplicates across sources)
create table if not exists launch_sent (
  email   text not null,
  slug    text not null,
  sent_at timestamptz not null default now(),
  primary key (email, slug)
);

-- Entitlements for one-time game purchases made through Paystack.
create table if not exists game_purchases (
  id          bigserial primary key,
  reference   text not null unique,
  user_id     uuid not null references users(id) on delete cascade,
  slug        text not null,
  amount      bigint not null check (amount >= 100),
  currency    text not null default 'GHS',
  status      text not null default 'pending', -- pending | success | failed | abandoned | review (paid a different amount) | refunded
  channel     text,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);
create index if not exists game_purchases_user_status_idx on game_purchases(user_id, status);
create index if not exists game_purchases_slug_status_idx on game_purchases(slug, status);
create index if not exists game_purchases_created_idx on game_purchases(created_at desc);

-- Store upgrades: promo codes, gifted access, refunds and the price actually charged.
alter table game_purchases add column if not exists list_amount bigint;
alter table game_purchases add column if not exists promo_code text;
alter table game_purchases add column if not exists refunded_at timestamptz;
alter table game_purchases add column if not exists note text not null default '';

create table if not exists game_grants (
  id          bigserial primary key,
  user_id     uuid not null references users(id) on delete cascade,
  slug        text not null,
  note        text not null default '',
  granted_by  uuid references users(id) on delete set null,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  unique (user_id, slug)
);

create table if not exists game_promos (
  code        text primary key,
  slug        text,                       -- null = any paid game
  percent     integer not null check (percent between 5 and 90),
  max_uses    integer check (max_uses is null or max_uses > 0),
  used        integer not null default 0,
  expires_at  timestamptz,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Update emails already sent per player, game and version (never email the same release twice)
create table if not exists update_sent (
  email   text not null,
  slug    text not null,
  version text not null,
  sent_at timestamptz not null default now(),
  primary key (email, slug, version)
);

-- Anonymous, consent-only play counts. One row per day/game/version/platform/event; no player or device identifiers.
create table if not exists telemetry_daily (
  day      date not null,
  slug     text not null,
  version  text not null,
  platform text not null,
  event    text not null,
  n        int  not null default 0,
  primary key (day, slug, version, platform, event)
);

-- The users table is shared with another app that uses the role 'student'. Only widen the role rule so the
-- roles this site needs are allowed too; never change existing rows or remove roles other apps rely on.
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'users_role_check' and conrelid = 'users'::regclass;
  if def is not null and (def not like '%player%' or def not like '%collaborator%' or def not like '%admin%') then
    alter table users drop constraint users_role_check;
    alter table users add constraint users_role_check check (role::text in ('student', 'player', 'admin', 'collaborator'));
  end if;
end $$;


-- Paid downloads: who fetched which build and from how many places. Addresses are stored hashed only; rows are deleted after 90 days.
create table if not exists paid_download_log (
  id       bigserial primary key,
  user_id  uuid not null references users(id) on delete cascade,
  slug     text not null,
  platform text not null,
  version  text,
  ip_hash  text not null,
  country  text,
  at       timestamptz not null default now()
);
create index if not exists paid_download_log_user_idx on paid_download_log(user_id, slug, at desc);
