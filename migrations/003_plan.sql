alter table user_settings
  add column if not exists invest_amount integer not null default 0;

alter table user_settings
  add column if not exists invest_name text not null default 'ISA · S&P';

alter table user_settings
  add column if not exists food_month_limit integer not null default 0;

alter table user_settings
  add column if not exists savings_goal_name text not null default '';

alter table user_settings
  add column if not exists savings_goal_amount integer not null default 0;

alter table user_settings
  add column if not exists savings_goal_saved integer not null default 0;

alter table user_settings
  add column if not exists emergency_months integer not null default 3;

alter table user_settings
  add column if not exists emergency_saved integer not null default 0;

alter table user_settings
  add column if not exists existing_savings_amount integer not null default 0;

alter table user_settings
  add column if not exists existing_savings_note text not null default '';

alter table user_settings
  drop constraint if exists user_settings_invest_amount_chk;
alter table user_settings
  add constraint user_settings_invest_amount_chk
  check (invest_amount >= 0 and invest_amount <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_invest_name_chk;
alter table user_settings
  add constraint user_settings_invest_name_chk
  check (char_length(invest_name) between 1 and 30);

alter table user_settings
  drop constraint if exists user_settings_food_month_limit_chk;
alter table user_settings
  add constraint user_settings_food_month_limit_chk
  check (food_month_limit >= 0 and food_month_limit <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_savings_goal_name_chk;
alter table user_settings
  add constraint user_settings_savings_goal_name_chk
  check (char_length(savings_goal_name) <= 30);

alter table user_settings
  drop constraint if exists user_settings_savings_goal_amount_chk;
alter table user_settings
  add constraint user_settings_savings_goal_amount_chk
  check (savings_goal_amount >= 0 and savings_goal_amount <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_savings_goal_saved_chk;
alter table user_settings
  add constraint user_settings_savings_goal_saved_chk
  check (savings_goal_saved >= 0 and savings_goal_saved <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_emergency_months_chk;
alter table user_settings
  add constraint user_settings_emergency_months_chk
  check (emergency_months >= 1 and emergency_months <= 12);

alter table user_settings
  drop constraint if exists user_settings_emergency_saved_chk;
alter table user_settings
  add constraint user_settings_emergency_saved_chk
  check (emergency_saved >= 0 and emergency_saved <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_existing_savings_amount_chk;
alter table user_settings
  add constraint user_settings_existing_savings_amount_chk
  check (existing_savings_amount >= 0 and existing_savings_amount <= 1000000000);

alter table user_settings
  drop constraint if exists user_settings_existing_savings_note_chk;
alter table user_settings
  add constraint user_settings_existing_savings_note_chk
  check (char_length(existing_savings_note) <= 40);

create table if not exists fixed_costs (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  name text not null,
  amount integer not null,
  billing_day integer not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint fixed_costs_name_len_chk check (char_length(name) between 1 and 30),
  constraint fixed_costs_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint fixed_costs_billing_day_chk check (billing_day >= 1 and billing_day <= 28)
);

create index if not exists fixed_costs_user_active_idx
  on fixed_costs (user_id, active, billing_day);

create table if not exists payday_checks (
  user_id uuid not null references accounts(id) on delete cascade,
  period_key text not null,
  savings_done boolean not null default false,
  emergency_done boolean not null default false,
  invest_done boolean not null default false,
  subs_reviewed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, period_key),
  constraint payday_checks_period_chk check (period_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
);

create table if not exists savings_logs (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  period_key text not null,
  saved_amount integer not null default 0,
  invest_amount integer not null default 0,
  emergency_amount integer not null default 0,
  memo text not null default '',
  created_at timestamptz not null default now(),
  constraint savings_logs_period_chk check (period_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint savings_logs_saved_chk check (saved_amount >= 0 and saved_amount <= 1000000000),
  constraint savings_logs_invest_chk check (invest_amount >= 0 and invest_amount <= 1000000000),
  constraint savings_logs_emergency_chk check (emergency_amount >= 0 and emergency_amount <= 1000000000),
  constraint savings_logs_memo_len_chk check (char_length(memo) <= 80)
);

create unique index if not exists savings_logs_user_period_idx
  on savings_logs (user_id, period_key);
