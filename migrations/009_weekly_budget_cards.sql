alter table user_settings
  add column if not exists budget_start_month text not null default '2027-01';

alter table user_settings
  drop constraint if exists user_settings_budget_start_month_chk;
alter table user_settings
  add constraint user_settings_budget_start_month_chk
  check (budget_start_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

alter table transactions
  add column if not exists excluded_from_budget boolean not null default false;
