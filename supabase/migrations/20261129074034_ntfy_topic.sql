-- 푸시 알림(ntfy)을 켠 계정의 전용 토픽. 비어 있으면 꺼진 것이다. 토픽 이름을 아는 사람은 누구나 구독할 수 있으므로 서버가 무작위로 만든다.
alter table public.profiles add column if not exists ntfy_topic text;
