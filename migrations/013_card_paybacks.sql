-- PR #12: 모두의카드 후불교통 페이백 차감 + 월급날 기본값 10일
-- 100% additive: 새 테이블과 기존 컬럼 default 변경만 한다. 기존 데이터는 건드리지 않는다. 재실행 idempotent.

-- 신규 계정의 월급날 기본값을 10일로 바꾼다.
-- (이미 user_settings.payday 에 값이 저장된 기존 계정의 값은 그대로 존중한다.)
alter table user_settings
  alter column payday set default 10;

-- ---------------------------------------------------------------------------
-- 모두의카드 페이백 차감 내역
-- 후불교통카드 이용대금에서 환급(페이백)받는 금액을 카드별 · 정산 월별로 기록한다.
-- 이 기록은 수입/지출 거래가 아니라 '카드값 차감' 전용 원장이므로 생활비 예산 ·
-- 소비 통계에는 더해지지 않고, 해당 정산 월의 결제일 납부액에서만 차감된다.
-- ---------------------------------------------------------------------------
create table if not exists card_paybacks (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  card_id uuid not null references cards(id) on delete cascade,
  amount integer not null,
  month_key text not null,
  date text not null,
  memo text not null default '',
  created_at timestamptz not null default now(),
  constraint card_paybacks_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint card_paybacks_month_chk check (month_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  constraint card_paybacks_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint card_paybacks_memo_len_chk check (char_length(memo) <= 80)
);

create index if not exists card_paybacks_user_card_idx
  on card_paybacks (user_id, card_id, month_key);
