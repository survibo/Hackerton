-- 유료 플랜을 적용한 그로블 결제 번호(merchantUid). 환불 알림에는 계정 참조값이 없어 이 번호로 계정을 찾는다.
alter table public.profiles add column if not exists paid_order text;
create index if not exists profiles_paid_order_idx on public.profiles (paid_order) where paid_order is not null;
