alter table cards
  add column if not exists billing_day integer not null default 0;

alter table cards
  add column if not exists statement_amount integer not null default 0;

alter table cards
  drop constraint if exists cards_billing_day_chk;
alter table cards
  add constraint cards_billing_day_chk
  check (billing_day >= 0 and billing_day <= 28);

alter table cards
  drop constraint if exists cards_statement_amount_chk;
alter table cards
  add constraint cards_statement_amount_chk
  check (statement_amount >= 0 and statement_amount <= 1000000000);

insert into categories (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
select gen_random_uuid(), a.id, '부업', '#3d7ea6', 'income', 2, 0, null, null
  from accounts a
 where not exists (
   select 1 from categories c
    where c.user_id = a.id and c.kind = 'income' and lower(c.name) = '부업'
 );
