alter table user_settings
  add column if not exists week_start_day integer not null default 1;

alter table user_settings
  add column if not exists payday integer not null default 25;

alter table user_settings
  add column if not exists salary_amount integer not null default 0;

alter table user_settings
  add column if not exists savings_amount integer not null default 0;

alter table user_settings
  add column if not exists emergency_amount integer not null default 0;

alter table user_settings
  add column if not exists hide_amounts boolean not null default false;

alter table user_settings
  drop constraint if exists user_settings_week_start_day_chk;
alter table user_settings
  add constraint user_settings_week_start_day_chk
  check (week_start_day >= 0 and week_start_day <= 6);

alter table user_settings
  drop constraint if exists user_settings_payday_chk;
alter table user_settings
  add constraint user_settings_payday_chk
  check (payday >= 1 and payday <= 28);

alter table user_settings
  drop constraint if exists user_settings_salary_amount_chk;
alter table user_settings
  add constraint user_settings_salary_amount_chk
  check (salary_amount >= 0 and salary_amount <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_savings_amount_chk;
alter table user_settings
  add constraint user_settings_savings_amount_chk
  check (savings_amount >= 0 and savings_amount <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_emergency_amount_chk;
alter table user_settings
  add constraint user_settings_emergency_amount_chk
  check (emergency_amount >= 0 and emergency_amount <= 1000000000);

alter table categories
  add column if not exists weekly_limit integer not null default 0;

alter table categories
  add column if not exists food_group text;

alter table categories
  drop constraint if exists categories_weekly_limit_chk;
alter table categories
  add constraint categories_weekly_limit_chk
  check (weekly_limit >= 0 and weekly_limit <= 1000000000);

alter table categories
  drop constraint if exists categories_food_group_chk;
alter table categories
  add constraint categories_food_group_chk
  check (
    food_group is null
    or food_group in ('eat_out', 'delivery', 'grocery', 'cafe')
  );

alter table transactions
  add column if not exists is_reward boolean not null default false;

create table if not exists subscriptions (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  name text not null,
  amount integer not null,
  cycle text not null,
  billing_day integer not null,
  cancel_candidate boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint subscriptions_name_len_chk check (char_length(name) between 1 and 30),
  constraint subscriptions_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint subscriptions_cycle_chk check (cycle in ('monthly', 'yearly')),
  constraint subscriptions_billing_day_chk check (billing_day >= 1 and billing_day <= 28)
);

create index if not exists subscriptions_user_active_idx
  on subscriptions (user_id, active, billing_day);

create table if not exists resist_logs (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  date text not null,
  amount integer not null,
  memo text not null default '',
  created_at timestamptz not null default now(),
  constraint resist_logs_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint resist_logs_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint resist_logs_memo_len_chk check (char_length(memo) <= 80)
);

create index if not exists resist_logs_user_date_idx
  on resist_logs (user_id, date desc, created_at desc);
