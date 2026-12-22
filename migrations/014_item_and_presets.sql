-- PR #13: 사용처(결제처) + 품목 분리, 자주 쓰는 내역(quick_presets)
-- 100% additive: 기존 컬럼/데이터는 그대로 두고 새 컬럼·새 테이블만 추가한다. 재실행 idempotent.

-- 품목(예: 닭가슴살, 커피)을 사용처(memo)와 별도로 저장한다. 기존 memo는 사용처로 그대로 호환된다.
alter table transactions
  add column if not exists item text;

-- 사용자가 직접 등록한 '자주 쓰는 내역' 프리셋(삭제 가능).
-- 같은 kind + amount + 정규화된 memo(공백/대소문자 무시) 조합은 API에서 중복 등록을 막는다.
create table if not exists quick_presets (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  kind text not null,
  amount integer not null,
  category_id uuid not null references categories(id) on delete cascade,
  card_id uuid references cards(id) on delete set null,
  memo text not null default '',
  item text not null default '',
  created_at timestamptz not null default now(),
  constraint quick_presets_kind_chk check (kind in ('expense', 'income')),
  constraint quick_presets_amount_chk check (amount > 0 and amount <= 1000000000),
  constraint quick_presets_memo_len_chk check (char_length(memo) <= 80),
  constraint quick_presets_item_len_chk check (char_length(item) <= 80)
);

create index if not exists quick_presets_user_created_idx
  on quick_presets (user_id, created_at desc);
