-- Community idea board. Ideas are approved by the studio before anyone else can see them.
create table if not exists ideas (
  id          bigserial primary key,
  user_id     uuid not null references users(id) on delete cascade,
  kind        text not null check (kind in ('game','feature','site','event')),
  game        text not null default '',
  title       text not null,
  what        text not null,
  why         text not null,
  status      text not null default 'pending' check (status in ('pending','open','review','planned','building','shipped','declined')),
  studio_note text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- "Sparks": each member has a small budget to spread across ideas that are still undecided.
create table if not exists idea_sparks (
  idea_id bigint not null references ideas(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  sparks  int not null check (sparks between 1 and 3),
  primary key (idea_id, user_id)
);

-- One "make it better" and one "possible snag" per member per idea. No reply threads.
create table if not exists idea_notes (
  id         bigserial primary key,
  idea_id    bigint not null references ideas(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  kind       text not null check (kind in ('boost','snag')),
  body       text not null,
  created_at timestamptz not null default now(),
  unique (idea_id, user_id, kind)
);
