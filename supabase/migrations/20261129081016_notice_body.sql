-- 조건을 추출할 때 쓴 공고 본문. 분류 기준을 바꿨을 때 출처에서 다시 받아오지 않고도 재분류할 수 있게 남겨 둔다.
alter table public.notices add column if not exists body text;
