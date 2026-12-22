alter table cards
  drop constraint if exists cards_benefit_len_chk;

alter table cards
  add constraint cards_benefit_len_chk
  check (char_length(benefit) <= 200);
