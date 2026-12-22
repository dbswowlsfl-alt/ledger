create table if not exists accounts (
  id uuid primary key,
  username text not null,
  password_hash text not null,
  salt text not null,
  display_name text not null default '',
  session_version bigint not null default 0,
  created_at timestamptz not null default now(),
  unique (username)
);

create index if not exists accounts_username_lower_idx
  on accounts (lower(username));

create table if not exists auth_rate_limits (
  key text primary key,
  hits integer not null default 0,
  reset_at timestamptz not null
);

create table if not exists user_settings (
  user_id uuid primary key references accounts(id) on delete cascade,
  month_start_day integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint user_settings_month_start_day_chk
    check (month_start_day >= 1 and month_start_day <= 28)
);

create table if not exists categories (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  name text not null,
  color text not null,
  kind text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint categories_kind_chk check (kind in ('expense', 'income')),
  constraint categories_name_len_chk check (char_length(name) between 1 and 20)
);

create unique index if not exists categories_user_kind_name_idx
  on categories (user_id, kind, lower(name));

create index if not exists categories_user_sort_idx
  on categories (user_id, kind, sort_order, created_at);

create table if not exists transactions (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  date text not null,
  type text not null,
  amount integer not null,
  category_id uuid not null references categories(id),
  memo text not null default '',
  created_at timestamptz not null default now(),
  constraint transactions_type_chk check (type in ('expense', 'income')),
  constraint transactions_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint transactions_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint transactions_memo_len_chk check (char_length(memo) <= 80)
);

create index if not exists transactions_user_date_idx
  on transactions (user_id, date desc, created_at desc);

create index if not exists transactions_user_category_idx
  on transactions (user_id, category_id);
