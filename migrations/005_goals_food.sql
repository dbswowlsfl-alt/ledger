create table if not exists savings_goals (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  name text not null,
  target_amount integer not null default 0,
  saved_amount integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint savings_goals_name_chk check (char_length(name) between 1 and 30),
  constraint savings_goals_target_chk check (target_amount >= 0 and target_amount <= 1000000000),
  constraint savings_goals_saved_chk check (saved_amount >= 0 and saved_amount <= 1000000000)
);

create index if not exists savings_goals_user_idx
  on savings_goals (user_id, sort_order, created_at);

insert into savings_goals (id, user_id, name, target_amount, saved_amount, sort_order)
select gen_random_uuid(),
       user_id,
       case
         when char_length(trim(savings_goal_name)) between 1 and 30 then trim(savings_goal_name)
         else '저축 목표'
       end,
       savings_goal_amount,
       savings_goal_saved,
       0
  from user_settings
 where (char_length(trim(savings_goal_name)) > 0 or savings_goal_amount > 0 or savings_goal_saved > 0)
   and not exists (
     select 1 from savings_goals g where g.user_id = user_settings.user_id
   );

alter table categories
  add column if not exists food_bucket text;

update categories
   set food_bucket = 'drink'
 where food_group = 'cafe'
   and food_bucket is null;

update categories
   set food_bucket = 'meal'
 where food_group in ('eat_out', 'delivery', 'grocery')
   and food_bucket is null;

alter table categories
  drop constraint if exists categories_food_bucket_chk;

alter table categories
  add constraint categories_food_bucket_chk
  check (food_bucket is null or food_bucket in ('meal', 'drink'));
