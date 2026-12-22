-- Merge meal categories into 식비, add 쿠팡, fold 여가/기타 into 생활.

insert into categories (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
select
  gen_random_uuid(),
  a.id,
  '식비',
  '#e07a3d',
  'expense',
  0,
  coalesce((
    select sum(c.weekly_limit)
      from categories c
     where c.user_id = a.id
       and c.kind = 'expense'
       and c.name in ('외식', '배달', '장보기', '식비')
  ), 110000),
  'eat_out',
  'meal'
from accounts a
where not exists (
  select 1 from categories c
   where c.user_id = a.id and c.kind = 'expense' and c.name = '식비'
);

update categories meal
   set weekly_limit = coalesce((
     select sum(c.weekly_limit)
       from categories c
      where c.user_id = meal.user_id
        and c.kind = 'expense'
        and c.name in ('외식', '배달', '장보기', '식비')
   ), meal.weekly_limit),
       food_group = 'eat_out',
       food_bucket = 'meal',
       color = '#e07a3d',
       sort_order = 0
 where meal.kind = 'expense'
   and meal.name = '식비';

update transactions t
   set category_id = meal.id
  from categories old, categories meal
 where t.category_id = old.id
   and meal.user_id = old.user_id
   and meal.kind = 'expense'
   and meal.name = '식비'
   and old.kind = 'expense'
   and old.name in ('외식', '배달', '장보기')
   and t.user_id = old.user_id;

delete from categories
 where kind = 'expense'
   and name in ('외식', '배달', '장보기');

insert into categories (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
select gen_random_uuid(), a.id, '쿠팡', '#d4533e', 'expense', 4, 20000, null, null
  from accounts a
 where not exists (
   select 1 from categories c
    where c.user_id = a.id and c.kind = 'expense' and c.name = '쿠팡'
 );

update categories life
   set weekly_limit = life.weekly_limit + coalesce((
     select sum(c.weekly_limit)
       from categories c
      where c.user_id = life.user_id
        and c.kind = 'expense'
        and c.name in ('여가', '기타')
   ), 0)
 where life.kind = 'expense'
   and life.name = '생활';

update transactions t
   set category_id = life.id
  from categories old, categories life
 where t.category_id = old.id
   and life.user_id = old.user_id
   and life.kind = 'expense'
   and life.name = '생활'
   and old.kind = 'expense'
   and old.name in ('여가', '기타')
   and t.user_id = old.user_id;

delete from categories
 where kind = 'expense'
   and name in ('여가', '기타');

update categories set sort_order = 1, color = '#c9842a', food_group = 'cafe', food_bucket = 'drink'
 where kind = 'expense' and name = '카페';
update categories set sort_order = 2, color = '#3d7ea6'
 where kind = 'expense' and name = '교통';
update categories set sort_order = 3, color = '#7a5ea7'
 where kind = 'expense' and name = '쇼핑';
update categories set sort_order = 4, color = '#d4533e'
 where kind = 'expense' and name = '쿠팡';
update categories set sort_order = 5, color = '#5b6b73'
 where kind = 'expense' and name = '생활';
