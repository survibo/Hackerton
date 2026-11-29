-- 주기 작업: Supabase Cron이 배포된 API의 /api/jobs/* 를 호출한다.
-- 호출에 붙이는 비밀 값은 Vault에 'cron_secret'이라는 이름으로 넣어 둔다 (Vercel 환경 변수 CRON_SECRET과 같은 값).
--   select vault.create_secret('<값>', 'cron_secret');
-- 값이 없으면 호출은 401로 거절될 뿐 다른 영향은 없다.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.call_job(job text) returns bigint
language sql security definer set search_path = ''
as $$
  select net.http_post(
    url := 'https://missinggrant.vercel.app/api/jobs/' || job,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 60000
  );
$$;
revoke all on function public.call_job(text) from public, anon, authenticated;

-- 같은 이름으로 다시 등록하면 기존 일정을 덮어쓴다. cron은 UTC 기준이다.
select cron.schedule('poll-kstartup', '*/10 * * * *', $$select public.call_job('kstartup')$$);
select cron.schedule('poll-bizinfo', '3-59/30 * * * *', $$select public.call_job('bizinfo')$$);
-- 한 번에 게시판 3곳씩 돈다. 12곳이면 한 곳당 40분 간격이다.
select cron.schedule('watch-boards', '5-55/10 * * * *', $$select public.call_job('boards')$$);
-- 매일 오전 9시(한국 시간)
select cron.schedule('send-reminders', '0 0 * * *', $$select public.call_job('reminders')$$);

-- 확인: select * from cron.job;
-- 실행 결과: select status_code, content, created from net._http_response order by created desc limit 10;
