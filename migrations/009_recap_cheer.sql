-- Daily spend recap (close/reopen day) and cheer photos for the recap modal.

create table if not exists daily_recaps (
  user_id uuid not null references accounts(id) on delete cascade,
  date text not null,
  closed_at timestamptz not null default now(),
  primary key (user_id, date),
  constraint daily_recaps_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
);

create table if not exists cheer_photos (
  id uuid primary key,
  user_id uuid not null references accounts(id) on delete cascade,
  data_url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint cheer_photos_data_url_chk check (
    char_length(data_url) <= 400000
    and data_url like 'data:image/%'
  )
);

create index if not exists cheer_photos_user_sort_idx
  on cheer_photos (user_id, sort_order, created_at);
