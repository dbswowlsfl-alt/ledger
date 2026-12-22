create table if not exists cards (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  name text not null,
  color text not null default '#1f9d6a',
  month_limit integer not null default 0,
  performance_target integer not null default 0,
  benefit text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint cards_name_len_chk check (char_length(name) between 1 and 20),
  constraint cards_month_limit_chk check (month_limit >= 0 and month_limit <= 1000000000),
  constraint cards_performance_target_chk check (performance_target >= 0 and performance_target <= 1000000000),
  constraint cards_benefit_len_chk check (char_length(benefit) <= 40)
);

create unique index if not exists cards_user_name_idx
  on cards (user_id, lower(name));

create index if not exists cards_user_sort_idx
  on cards (user_id, active desc, sort_order, name);

alter table transactions
  add column if not exists card_id uuid references cards(id) on delete set null;

create index if not exists transactions_user_card_idx
  on transactions (user_id, card_id);
