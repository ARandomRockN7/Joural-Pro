create table if not exists drafts (
  id text primary key,
  owner_sub text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists drafts_owner_sub_idx on drafts (owner_sub);
create index if not exists drafts_expires_at_idx on drafts (expires_at);

create table if not exists temp_files (
  id text primary key,
  owner_sub text not null,
  kind text not null,
  bytes bytea,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists temp_files_owner_sub_idx on temp_files (owner_sub);
create index if not exists temp_files_expires_at_idx on temp_files (expires_at);
