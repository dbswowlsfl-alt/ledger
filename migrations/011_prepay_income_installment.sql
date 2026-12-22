-- Prepaid (instant-pay) card charges with a source, expected-bill ↔ usage sync,
-- installment plans, and the extra income categories for the 수입 (+) switcher.

alter table transactions
  add column if not exists prepaid boolean not null default false;

alter table transactions
  add column if not exists prepaid_source text not null default '';

alter table transactions
  add column if not exists prepaid_at timestamptz;

alter table transactions
  drop constraint if exists transactions_prepaid_source_len_chk;
alter table transactions
  add constraint transactions_prepaid_source_len_chk
  check (char_length(prepaid_source) <= 40);

alter table transactions
  add column if not exists installment_months integer not null default 1;

alter table transactions
  drop constraint if exists transactions_installment_months_chk;
alter table transactions
  add constraint transactions_installment_months_chk
  check (installment_months >= 1 and installment_months <= 36);

alter table cards
  add column if not exists include_expected_bill boolean not null default false;

insert into categories (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
select gen_random_uuid(), a.id, '용돈', '#d98a2b', 'income',
       coalesce((select max(c.sort_order) + 1 from categories c where c.user_id = a.id and c.kind = 'income'), 0),
       0, null, null
  from accounts a
 where not exists (
   select 1 from categories c
    where c.user_id = a.id and c.kind = 'income' and lower(c.name) = lower('용돈')
 );

insert into categories (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
select gen_random_uuid(), a.id, '환급/정산', '#4c8f8a', 'income',
       coalesce((select max(c.sort_order) + 1 from categories c where c.user_id = a.id and c.kind = 'income'), 0),
       0, null, null
  from accounts a
 where not exists (
   select 1 from categories c
    where c.user_id = a.id and c.kind = 'income' and lower(c.name) = lower('환급/정산')
 );
