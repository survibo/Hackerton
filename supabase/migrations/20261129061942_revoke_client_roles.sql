-- 호스팅된 Supabase는 새 테이블에 anon·authenticated 권한을 기본으로 준다. RLS가 막고 있지만 권한도 걷어 둔다.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
