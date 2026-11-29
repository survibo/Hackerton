# 놓지마 지원금

예비·초기 창업자가 자격이 되는데도 놓친 지원사업을 금액으로 보여주고, 새 공고가 뜨면 자격을 판정해서 먼저 알려주는 서비스.

## 스택

| 영역 | 선택 |
| --- | --- |
| 화면 | React 19 SPA (Vite, React Router, TanStack Query, Tailwind 4) |
| API | Hono. 배포에서는 Vercel 함수 하나(`api/index.ts`), 로컬에서는 Node 서버(`server/dev.ts`) |
| DB·로그인 | Supabase (Postgres, Auth). 브라우저는 로그인만 하고, 테이블은 서버만 읽고 쓴다 |
| 주기 작업 | Supabase Cron이 `/api/jobs/*`를 호출 |
| 조건 추출 | Claude Messages API (도구 호출 강제) |
| 알림 | 이메일 (메일 계정 SMTP 또는 Resend, 유료 플랜만), 푸시 (ntfy, 계정별로 켠 사람만) |

## 구조

```text
shared/     서버와 화면이 함께 쓰는 상수(constants.ts)와 API 형태(types.ts)
server/
  domain/   판정(eligibility), 리포트 집계(report), 추가 조건 해소(requirements), 담은 공고·재알림(tracking) — 순수 함수
  extract/  LLM 호출(llm), 추출 스키마와 검증(schema), 추출·근거 검증·출처 값과 합치기(extractor), 제목 검사(titleGuard)
  sources/  K-Startup·기업마당 공식 API, 기관 게시판(boards: 대상 목록과 파서)
  db.ts     DB 접근 전부
  jobs.ts   주기 작업: 새 공고 확인 → 추출 → 사용자별 판정 → 알림, 마감 전 재알림
  notify.ts 메일·푸시 발송과 문구
  app.ts    HTTP 라우트
src/        화면 (pages, components, lib)
scripts/    대량 수집(collect), 추가 조건 구조화(structure-requirements), 업종 재분류(reclassify-industries, recheck-all-industries), 이전 데이터 이관(import-legacy)
supabase/   migrations(스키마와 주기 작업 등록), config.toml(로컬 실행 설정)
test/       판정·집계 규칙 테스트
```

## 로컬 실행

```bash
npm install
cp .env.example .env    # 값 채우기
npm run dev             # 화면 http://localhost:5173, API http://localhost:3001
npm test
npm run typecheck
```

DB는 Supabase 프로젝트를 그대로 쓰거나, Docker가 있으면 로컬로 띄울 수 있다.

```bash
npx supabase start      # API http://127.0.0.1:56321 — 출력되는 anon / service_role 키를 .env에 넣는다
```

## 배포

1. **Supabase**: 프로젝트를 만들고(리전은 서울) 스키마를 올린다.
   ```bash
   npx supabase link --project-ref <프로젝트 ref>
   npx supabase db push
   ```
   Authentication > URL Configuration의 Site URL을 배포 주소로 바꾼다. 가입 확인 메일을 실제로 보내려면 Authentication > SMTP에 Resend를 연결한다 (기본 메일은 시간당 몇 통으로 제한된다).
2. **Vercel**: 저장소를 가져오고 `.env.example`의 값을 환경 변수로 넣는다. 함수 리전은 `vercel.json`에서 서울(`icn1`)로 고정했다. 공공 API와 기관 게시판이 해외 IP를 막는 경우가 있기 때문이다.
3. **데이터 채우기** (로컬에서 `.env`가 새 프로젝트를 가리키게 한 뒤):
   ```bash
   npm run import:legacy              # 재작성 전에 모아 둔 data/*.json을 DB로 옮긴다. 끝나면 data/를 지워도 된다
   npm run collect -- kstartup 30     # 또는 새로 수집: 최근 30일 안에 마감한 공고까지
   npm run collect -- bizinfo
   npm run structure                  # 추가 조건 문장을 회사 사실에 연결
   ```
4. **주기 작업**: 일정은 마이그레이션(`cron_jobs`)에 들어 있다. 비밀 값만 두 곳에 같은 값으로 넣는다. Vercel 환경 변수 `CRON_SECRET`, 그리고 Supabase SQL Editor에서 `select vault.create_secret('<값>', 'cron_secret');`. 배포 주소가 바뀌면 `call_job` 함수의 주소를 고친다.

## 동작 방식

- **구조화는 LLM, 판정은 규칙.** 공고 본문에서 신청 대상, 지역, 업력, 연령, 업종, 추가 자격 요건, 지원 유형, 금액을 추출하고 근거 문장을 함께 저장한다. 판정은 순수 함수로 한다.
- **판정은 세 가지 값.** 충족, 미충족, 확인 필요. 확인하지 못한 조건이 있으면 충족으로 세지 않는다.
- **근거 없는 금액은 버린다.** 금액의 근거 문장이 실제 본문에 없으면 그 금액을 쓰지 않는다.
- **놓친 금액은 이미 마감된 보조금만 센다.** 투자·융자·상금은 따로 표시하고, 같은 사업의 차수별 공고는 한 건으로 묶으며, 마감 당시의 업력으로 판정한다.
- **유료 여부는 서버가 정한다.** 무료 플랜은 목록마다 앞의 3건만 판정 근거를 내려준다. `profiles.plan`이 `paid`인 계정만 전부 본다. 결제는 아직 없다.
- **새 공고 알림.** 새 공고를 사용자마다 따로 판정해서 알림 내역에 남기고, 모든 조건을 충족한 사람에게만 메일을 보낸다. 메일은 유료 플랜 계정에만 보낸다 (무료로 돌아가면 바로 멈춘다). 담아 둔 공고는 마감 7일 전과 1일 전에 다시 알린다. 설정에서 푸시를 켠 계정에는 같은 알림을 ntfy 전용 토픽으로도 보낸다.
- **주기 작업은 조금씩.** 함수 실행 시간 안에 끝나도록 한 번에 공고 5건, 게시판 3곳까지만 처리하고 나머지는 다음 실행에서 이어간다.

## 한계

- 금액과 일부 조건은 본문에 적힌 경우만 잡힌다. 첨부 파일(HWP, PDF)은 읽지 않는다.
- 추출은 LLM이 하므로 틀릴 수 있다. 자격 판정은 참고용이며 최종 확인은 공고 원문으로 한다.
- "놓쳤다"는 신청하지 않았다는 가정이다. 실제 신청 이력은 알지 못한다.
- 기관 게시판은 robots.txt가 허용하는 경로만 읽는다. 대상을 추가할 때도 같은 기준으로 확인한다.
