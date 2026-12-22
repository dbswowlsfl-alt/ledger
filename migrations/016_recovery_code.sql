-- PR #17: 비밀번호 잊음 → 복구 코드로 재설정
-- 100% additive · 재실행 idempotent. 기존 계정/비밀번호 데이터는 변경하지 않는다.
--
-- 복구 코드 자체는 코드·DB에 저장하지 않고 환경변수 ACCOUNT_RECOVERY_CODE(시크릿)로만 둔다.
-- 이 마이그레이션은 "언제 복구했는지" 감사 기록만 additive 로 남긴다.

alter table accounts
  add column if not exists recovered_at timestamptz;

create table if not exists password_recoveries (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  recovered_at timestamptz not null default now()
);

create index if not exists password_recoveries_user_idx
  on password_recoveries (user_id, recovered_at desc);
