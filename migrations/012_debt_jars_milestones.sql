-- PR #10: 통짜 빚 트래커, 목적별 저금통, 0원 예산 배분, 참음 도감, 부업 자동 분배, 리셀 순수익 정산.
-- 100% additive: only new columns (with defaults) and new tables. Rollback-safe with 2412a7d.

-- ---------------------------------------------------------------------------
-- user_settings: 빚 · 도감 문구 · 부업 분배 비율 (all additive)
-- ---------------------------------------------------------------------------
alter table user_settings
  add column if not exists debt_initial_amount integer not null default 0
  check (debt_initial_amount >= 0 and debt_initial_amount <= 1000000000);

alter table user_settings
  add column if not exists debt_remaining_amount integer not null default 0
  check (debt_remaining_amount >= 0 and debt_remaining_amount <= 1000000000);

alter table user_settings
  add column if not exists debt_monthly_target integer not null default 0
  check (debt_monthly_target >= 0 and debt_monthly_target <= 1000000000);

alter table user_settings
  add column if not exists debt_payday integer
  check (debt_payday is null or (debt_payday >= 1 and debt_payday <= 31));

alter table user_settings
  add column if not exists milestone_labels jsonb not null default '{}'::jsonb;

alter table user_settings
  add column if not exists side_split_debt integer not null default 50
  check (side_split_debt >= 0 and side_split_debt <= 100);

alter table user_settings
  add column if not exists side_split_jar1 integer not null default 30
  check (side_split_jar1 >= 0 and side_split_jar1 <= 100);

alter table user_settings
  add column if not exists side_split_jar2 integer not null default 20
  check (side_split_jar2 >= 0 and side_split_jar2 <= 100);

alter table user_settings
  add column if not exists jars_seeded boolean not null default false;

-- ---------------------------------------------------------------------------
-- 목적별 저금통
-- ---------------------------------------------------------------------------
create table if not exists savings_jars (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  name text not null,
  color text not null default '#0D8A63',
  balance integer not null default 0,
  target_amount integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint savings_jars_name_chk check (char_length(name) between 1 and 30),
  constraint savings_jars_balance_chk check (balance >= 0 and balance <= 1000000000),
  constraint savings_jars_target_chk check (target_amount >= 0 and target_amount <= 1000000000)
);

create index if not exists savings_jars_user_sort_idx
  on savings_jars (user_id, sort_order, created_at);

create table if not exists jar_entries (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  jar_id uuid not null references savings_jars(id) on delete cascade,
  kind text not null,
  amount integer not null,
  memo text not null default '',
  date text not null,
  source_kind text not null default 'manual',
  source_id uuid,
  created_at timestamptz not null default now(),
  constraint jar_entries_kind_chk check (kind in ('deposit', 'withdraw', 'resist', 'side_split')),
  constraint jar_entries_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint jar_entries_memo_len_chk check (char_length(memo) <= 80),
  constraint jar_entries_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint jar_entries_source_kind_chk check (source_kind in ('manual', 'resist', 'side_split'))
);

create index if not exists jar_entries_user_jar_idx
  on jar_entries (user_id, jar_id, date desc, created_at desc);

-- ---------------------------------------------------------------------------
-- 빚 상환 기록 (생활비 소비·카드값과 분리된 전용 상환 원장)
-- ---------------------------------------------------------------------------
create table if not exists debt_repayments (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  amount integer not null,
  date text not null,
  memo text not null default '',
  source_kind text not null default 'manual',
  source_id uuid,
  created_at timestamptz not null default now(),
  constraint debt_repayments_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint debt_repayments_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint debt_repayments_memo_len_chk check (char_length(memo) <= 80),
  constraint debt_repayments_source_kind_chk check (source_kind in ('manual', 'resist', 'side_split'))
);

create index if not exists debt_repayments_user_date_idx
  on debt_repayments (user_id, date desc, created_at desc);

-- ---------------------------------------------------------------------------
-- 참음 기록의 적립처 (있으면 빚 상환/저금통 적립과 연결, none이면 단순 기록)
-- ---------------------------------------------------------------------------
alter table resist_logs
  add column if not exists allocation_kind text not null default 'none'
  check (allocation_kind in ('none', 'debt', 'jar'));

alter table resist_logs
  add column if not exists allocation_jar_id uuid references savings_jars(id) on delete set null;

alter table resist_logs
  add column if not exists allocation_amount integer not null default 0
  check (allocation_amount >= 0 and allocation_amount <= 1000000000);

-- ---------------------------------------------------------------------------
-- 0원 예산 배분 (예산 월별 바구니 금액)
-- ---------------------------------------------------------------------------
create table if not exists budget_allocations (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  period_key text not null,
  bucket text not null,
  amount integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint budget_allocations_period_chk check (period_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint budget_allocations_bucket_len_chk check (char_length(bucket) between 1 and 60),
  constraint budget_allocations_amount_chk check (amount >= 0 and amount <= 1000000000)
);

create unique index if not exists budget_allocations_user_period_bucket_idx
  on budget_allocations (user_id, period_key, bucket);

-- ---------------------------------------------------------------------------
-- 기존 계정에 기본 저금통 2개 시드 (이름 기준 not exists 가드, 재실행 idempotent)
-- ---------------------------------------------------------------------------
insert into savings_jars (id, user_id, name, color, balance, target_amount, sort_order)
select gen_random_uuid(), a.id, seed.name, seed.color, 0, 0, seed.sort_order
  from accounts a
  cross join (
    values
      ('원필이 저금통', '#E91E8C', 0),
      ('여행 저금통', '#22C55E', 1)
  ) as seed(name, color, sort_order)
 where not exists (
   select 1 from savings_jars j
    where j.user_id = a.id and lower(j.name) = lower(seed.name)
 );

update user_settings set jars_seeded = true where jars_seeded = false;

-- ---------------------------------------------------------------------------
-- 리셀(되팔기) 매입·판매 순수익 정산
-- 매입 거래는 excluded_from_budget = true로 기록해 생활비·예산 경고에서 빠지지만,
-- resell_items.cost_tx_id 로 연결되어 카드 사용액·실적 계산에는 그대로 남는다.
-- ---------------------------------------------------------------------------
create table if not exists resell_items (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  title text not null,
  cost_amount integer not null,
  card_id uuid references cards(id) on delete set null,
  cost_tx_id uuid references transactions(id) on delete set null,
  bought_at text not null,
  sale_amount integer,
  sold_at text,
  status text not null default 'pending',
  net_profit integer,
  sale_tx_id uuid references transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint resell_items_title_chk check (char_length(title) between 1 and 40),
  constraint resell_items_cost_chk check (cost_amount > 0 and cost_amount <= 1000000000),
  constraint resell_items_sale_chk check (sale_amount is null or (sale_amount >= 0 and sale_amount <= 1000000000)),
  constraint resell_items_bought_chk check (bought_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint resell_items_sold_chk check (sold_at is null or sold_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint resell_items_status_chk check (status in ('pending', 'sold')),
  constraint resell_items_net_chk check (net_profit is null or (net_profit >= -1000000000 and net_profit <= 1000000000))
);

create index if not exists resell_items_user_status_idx
  on resell_items (user_id, status, bought_at desc, created_at desc);

create unique index if not exists resell_items_cost_tx_idx
  on resell_items (cost_tx_id)
  where cost_tx_id is not null;

-- 기존 기본 저금통 색상이 예전 딥 에메랄드면 새 잔디 그린으로 맞춘다 (재실행 idempotent).
update savings_jars set color = '#22C55E' where color = '#0D8A63';
