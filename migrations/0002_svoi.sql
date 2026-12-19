create table if not exists profiles (
  user_id text primary key,
  display_name text not null,
  friend_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists chats (
  id serial primary key,
  kind text not null check (kind in ('direct', 'group')),
  title text,
  pair_key text unique,
  invite_code text unique,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists chat_members (
  chat_id integer not null references chats (id) on delete cascade,
  user_id text not null,
  joined_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);

create index if not exists chat_members_user_idx on chat_members (user_id);

create table if not exists messages (
  id serial primary key,
  chat_id integer not null references chats (id) on delete cascade,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists messages_chat_idx on messages (chat_id, id);

create table if not exists blocks (
  user_id text not null,
  blocked_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id)
);
