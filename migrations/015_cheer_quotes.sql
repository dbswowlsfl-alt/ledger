-- PR #14: 응원 문구 직접 편집 저장 + 월급날 1~31일 허용
-- 100% additive · 재실행 idempotent. 기존 컬럼/데이터는 변경하지 않는다.

-- 구간별(zero/light/moderate/high) 사용자 응원 문구 배열.
-- 기본값 '{}' 이면 클라이언트/서버가 기본 문구 풀을 쓴다.
alter table user_settings
  add column if not exists cheer_quotes jsonb not null default '{}'::jsonb;

-- 월급날을 말일(29~31일)까지 고를 수 있게 제약을 1~31로 넓힌다.
-- (짧은 달은 time.ts의 paydayForMonth가 그 달 말일로 보정한다.)
alter table user_settings
  drop constraint if exists user_settings_payday_chk;
alter table user_settings
  add constraint user_settings_payday_chk
  check (payday >= 1 and payday <= 31);
