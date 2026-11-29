-- 놓친 지원금 찾기: 초기 스키마.
-- 모든 테이블은 RLS를 켜고 정책을 두지 않는다. 브라우저(anon/authenticated 키)는 테이블에 접근할 수 없고,
-- 서버(service_role 키)만 읽고 쓴다. 사용자별 접근 제한은 서버가 로그인 토큰을 확인한 뒤 user_id로 건다.

-- 수집해서 조건 추출까지 마친 공고
create table public.notices (
  id text primary key,                       -- 출처별 접두어가 붙는다: kstartup-, bizinfo-, board-
  source text not null,                      -- 출처 이름 (K-Startup, 기업마당, 게시판 이름)
  title text not null,
  org text,
  category text,
  url text not null,
  apply_start date,
  apply_end date,
  conditions jsonb not null default '{}',    -- forStartups, regions, stages, ageBands, industries, extraRequirements
  support_type text,
  max_amount_krw bigint,
  evidence jsonb not null default '{}',      -- 판단 근거가 된 본문 문장
  extraction_version int not null,
  created_at timestamptz not null default now()
);
create index notices_apply_end_idx on public.notices (apply_end);

-- 로그인 사용자의 회사 정보와 설정
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  profile jsonb,                             -- region, industry, yearsInBusiness, ceoAge. 아직 입력하지 않았으면 null
  facts jsonb not null default '{}',         -- 회사 사실 (예/아니오)
  plan text not null default 'free' check (plan in ('free', 'paid')),
  notify_email boolean not null default true,
  last_visit_at timestamptz,
  previous_visit_at timestamptz,
  created_at timestamptz not null default now()
);

-- 담아 둔 공고
create table public.tracked_notices (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  notice_id text not null references public.notices (id) on delete cascade,
  status text not null,                      -- 관심, 신청 완료, 선정, 탈락
  reminded int[] not null default '{}',      -- 이미 보낸 재알림 단계 (마감 며칠 전)
  saved_at timestamptz not null default now(),
  primary key (user_id, notice_id)
);

-- 공고의 추가 조건을 사용자가 직접 확인한 결과
create table public.requirement_answers (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  notice_id text not null references public.notices (id) on delete cascade,
  requirement_key text not null,             -- 띄어쓰기를 없앤 조건 문장
  met boolean not null,
  primary key (user_id, notice_id, requirement_key)
);

-- 추가 조건 문장 → 회사 사실 연결 규칙. fact가 null이면 분류는 했지만 연결되지 않은 문장이다.
create table public.requirement_rules (
  key text primary key,
  fact text,
  expect boolean
);

-- 새 공고 알림 내역 (사용자별)
create table public.alerts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  source text not null,
  notice_title text not null,
  url text not null,
  headline text not null,
  verdict text,
  checks jsonb not null default '[]',
  notified boolean not null default false,   -- 메일을 보냈는지
  created_at timestamptz not null default now()
);
create index alerts_user_created_idx on public.alerts (user_id, created_at desc);

-- 수집 출처별 확인 상태. 게시판은 이미 본 글의 id를 기억해서 새 글만 처리한다.
create table public.source_state (
  id text primary key,
  seen_ids text[],                           -- null이면 아직 한 번도 확인하지 않은 게시판
  last_checked_at timestamptz,
  last_error text
);

alter table public.notices enable row level security;
alter table public.profiles enable row level security;
alter table public.tracked_notices enable row level security;
alter table public.requirement_answers enable row level security;
alter table public.requirement_rules enable row level security;
alter table public.alerts enable row level security;
alter table public.source_state enable row level security;

-- 서버(service_role)에만 권한을 준다. anon·authenticated에는 주지 않는다.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
