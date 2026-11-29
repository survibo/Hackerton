-- 주기 작업 등록. 배포한 뒤 Supabase SQL Editor에서 한 번 실행한다.
-- 아래 두 값을 바꿔서 실행할 것:
--   https://YOUR-APP.vercel.app  → 배포한 주소
--   YOUR_CRON_SECRET             → Vercel 환경 변수 CRON_SECRET과 같은 값
-- 비밀 값이 들어가므로 값을 채운 파일은 커밋하지 않는다.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 같은 이름으로 다시 등록하면 기존 일정을 덮어쓴다.
select cron.schedule('poll-kstartup', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://YOUR-APP.vercel.app/api/jobs/kstartup',
    headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

select cron.schedule('poll-bizinfo', '3-59/30 * * * *', $$
  select net.http_post(
    url := 'https://YOUR-APP.vercel.app/api/jobs/bizinfo',
    headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

-- 한 번에 게시판 3곳씩 돈다. 12곳이면 한 곳당 40분 간격이다.
select cron.schedule('watch-boards', '5-55/10 * * * *', $$
  select net.http_post(
    url := 'https://YOUR-APP.vercel.app/api/jobs/boards',
    headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

-- 매일 오전 9시(한국 시간). cron은 UTC 기준이다.
select cron.schedule('send-reminders', '0 0 * * *', $$
  select net.http_post(
    url := 'https://YOUR-APP.vercel.app/api/jobs/reminders',
    headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

-- 확인: select * from cron.job;
-- 실행 결과: select * from net._http_response order by created desc limit 10;
