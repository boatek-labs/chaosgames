-- Phase 2: collaborators, comments, leaderboards, beta, roadmap, donations, AI mail campaigns, settings.
-- Safe to run on every start (idempotent).

alter table users alter column password_hash drop not null;            -- email-code (OTP) accounts may have no password
alter table users add column if not exists avatar text not null default 'r1';
alter table users add column if not exists banned_at timestamptz;
alter table users add column if not exists lang text not null default 'en';

create table if not exists otp_codes (
  email       text primary key,
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

-- Collaborators: a user with role 'collaborator' plus scoped permissions
create table if not exists collaborators (
  user_id     bigint primary key references users(id) on delete cascade,
  title       text not null default 'Collaborator',      -- e.g. "3D Character Animator"
  games       text[] not null default '{}',             -- game slugs they may touch ('*' = all)
  perms       text[] not null default '{}',             -- builds | devlog | media | tickets
  bio         text not null default '',
  links       jsonb not null default '{}',
  public      boolean not null default true,             -- show on the Team page
  sort        int not null default 50,
  created_at  timestamptz not null default now()
);
create table if not exists collab_invites (
  token_hash  text primary key,
  email       text not null,
  title       text not null,
  games       text[] not null default '{}',
  perms       text[] not null default '{}',
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- Comments on games and devlog posts
create table if not exists comments (
  id          bigserial primary key,
  target      text not null,                              -- 'game:skyline-rush' | 'post:p1'
  user_id     bigint not null references users(id) on delete cascade,
  parent_id   bigint references comments(id) on delete cascade,
  body        text not null,
  status      text not null default 'visible',            -- visible | hidden
  created_at  timestamptz not null default now(),
  edited_at   timestamptz
);
create index if not exists comments_target on comments (target, created_at);
create table if not exists comment_reports (
  comment_id  bigint not null references comments(id) on delete cascade,
  user_id     bigint not null references users(id) on delete cascade,
  reason      text not null default '',
  created_at  timestamptz not null default now(),
  primary key (comment_id, user_id)
);

-- Leaderboards
create table if not exists scores (
  id          bigserial primary key,
  slug        text not null,
  board       text not null default 'main',
  name        text not null,
  user_id     bigint references users(id) on delete set null,
  score       bigint not null,
  meta        jsonb not null default '{}',
  platform    text,
  version     text,
  nonce       text unique,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists scores_board on scores (slug, board, created_at);

-- Beta program
create table if not exists beta_apps (
  id          bigserial primary key,
  slug        text not null,
  user_id     bigint not null references users(id) on delete cascade,
  platform    text not null,
  device      text not null default '',
  reason      text not null default '',
  status      text not null default 'pending',            -- pending | approved | declined
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  unique (slug, user_id)
);

-- Public roadmap votes (items live in content kind='roadmap')
create table if not exists roadmap_votes (
  item_id     text not null,
  user_id     bigint not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (item_id, user_id)
);

-- Donations (Paystack)
create table if not exists donations (
  reference   text primary key,
  email       text not null,
  name        text not null default '',
  message     text not null default '',
  amount      bigint not null,                            -- in pesewas (GHS * 100)
  currency    text not null default 'GHS',
  status      text not null default 'pending',            -- pending | success | failed | abandoned
  channel     text,
  public      boolean not null default true,
  user_id     bigint references users(id) on delete set null,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);

-- AI mail campaigns
create table if not exists campaigns (
  id          bigserial primary key,
  subject     text not null,
  payload     jsonb not null,
  audience    text not null,
  status      text not null default 'draft',              -- draft | sent
  recipients  int not null default 0,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
