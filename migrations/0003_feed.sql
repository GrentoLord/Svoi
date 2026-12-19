-- Ник вместо кода друга, лента постов, подписки.

alter table profiles add column if not exists username text;
alter table profiles add column if not exists bio text not null default '';

-- Старые профили (были по коду) получают технический ник, его можно не трогать.
update profiles set username = 'user' || lower(friend_code) where username is null;
alter table profiles alter column username set not null;
alter table profiles alter column friend_code drop not null;

create unique index if not exists profiles_username_idx on profiles (lower(username));

create table if not exists posts (
  id serial primary key,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists posts_author_idx on posts (author_id, id desc);

create table if not exists post_likes (
  post_id integer not null references posts (id) on delete cascade,
  user_id text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists post_comments (
  id serial primary key,
  post_id integer not null references posts (id) on delete cascade,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists post_comments_post_idx on post_comments (post_id, id);

create table if not exists follows (
  user_id text not null,
  followee_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, followee_id)
);

create index if not exists follows_followee_idx on follows (followee_id);
