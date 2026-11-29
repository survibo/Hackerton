# 놓친 지원금 찾기

예비·초기 창업자가 자격이 되는데도 놓친 지원사업을 금액으로 보여주고, 새 공고가 뜨면 자격을 판정해서 먼저 알려주는 서비스. 아이디어 경진대회 시연용 웹앱이다.

## 실행

```bash
npm install
npm run collect -- 335 90   # K-Startup 공고 수집 + 조건 추출 (최근 90일은 전부, 335일 전까지는 자금성 분류만)
npm run collect:bizinfo     # 기업마당 공고 수집 (접수 중인 공고만 제공됨)
npm start                   # http://localhost:3000
npm test
npm run reset               # 시연 전 초기화: 테스트 게시판 글과 감시 상태 삭제
```

`.env`에 필요한 값:

| 이름 | 용도 |
| --- | --- |
| `DATA_GO_KR_KEY`, `KSTARTUP_BASE_URL` | K-Startup 공식 오픈API (공공데이터포털 15125364) |
| `BAZE_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | 공고 본문에서 조건을 추출하는 Claude API (BAZE 게이트웨이) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | 로그인 (Supabase Auth). 비우면 비회원 모드로만 동작 |
| `NTFY_TOPIC` | 비회원 체험용 푸시 알림 주제. 로그인 사용자는 개인 주제가 따로 만들어진다 |
| `REPORT_AS_OF` | 리포트 기준일 고정 (비우면 오늘) |
| `KSTARTUP_POLL` | `off`면 K-Startup 새 공고 확인을 끈다 (수집 스크립트와 LLM 한도를 나눠 쓸 때) |

## 시연 순서

1. `http://localhost:3000`을 열면 예시 회사(서울, AI·SW, 2년 차)가 놓친 금액이 바로 나온다. 큰 숫자는 모든 조건을 충족한 "확정" 금액이고, "최대"는 추가 요건만 맞았다면 받을 수 있었던 금액까지 더한 값이다. 오른쪽 폼에서 회사 정보를 바꿔 다시 계산한다.
2. "공고별 내역" 페이지에서 "유료 플랜 미리보기"를 켜면 서버가 전체 판정 근거와 금액 근거 문장을 내려준다.
3. "실시간 알림" 페이지를 열어 두고 `http://localhost:3000/board`(테스트 게시판)에서 새 공고를 게시한다. 15초 안팎으로 휴대폰에 "자격 충족 · 마감 D-7 · 보조금 최대 5,000만 원" 알림이 오고, 알림 내역에도 뜬다.
4. 본문의 지역을 "부산 소재"로 바꿔 한 번 더 게시한다. 자격 미충족이라 휴대폰은 울리지 않고 알림 내역에만 사유가 남는다.
5. 로그인하면 회사 정보가 계정에 저장되고 개인 알림 주제가 만들어진다.

## 동작 방식

```text
K-Startup 공식 API (수집 스크립트 + 10분 주기 확인) ─┐
                                                    ├→ 조건 추출(LLM) → 저장 → 구독자별 자격 판정(규칙) → 리포트 / 알림
기관 게시판 감시 (30분 주기, 새 글만)               ─┘
```

- **구조화는 LLM, 판정은 규칙.** 공고 본문에서 신청 대상, 지역, 업력, 연령, 업종, 추가 자격 요건, 지원 유형, 금액을 추출하고 근거 문장을 함께 저장한다. 판정은 순수 함수로 한다.
- **판정은 세 가지 값.** 충족, 미충족, 확인 필요. 확인하지 못한 조건과, 투자 유치 실적이나 특정 신분처럼 네 항목으로 판정할 수 없는 필수 요건이 있으면 충족으로 세지 않는다.
- **근거 없는 금액은 버린다.** 금액의 근거 문장이 실제 본문에 없으면 그 금액을 쓰지 않는다.
- **출처 값과 본문 중 더 엄격한 쪽을 쓴다.** API의 지역 값이 "전국"이어도 본문이 지역을 한정하면 본문을 따른다.
- **놓친 금액은 범위로 보여준다.** 확정은 모든 조건을 충족한 마감 보조금, 최대는 지역·업력·나이·업종은 충족하고 추가 요건만 미확인인 보조금까지 더한 값이다.
- **놓친 금액은 이미 마감된 보조금만 센다.** 투자·융자·상금은 따로 표시하고, 교육·공간·행사는 "놓친 기회"로 분리한다. 같은 사업의 차수별 공고는 한 건으로 묶고, 마감 당시의 업력으로 판정한다.
- **구독자마다 따로 판정한다.** 새 공고가 뜨면 구독자(로그인 사용자와 비회원 체험용)별 프로필로 판정해서 자격이 되는 사람의 알림 주제로만 보낸다.
- **감시기는 새 글만 알린다.** 처음 등록한 게시판의 기존 글은 알림 없이 수집과 판정만 한다. 지원사업 공고가 아닌 글(선정 결과, 채용, 입찰)은 제목으로 걸러 LLM을 호출하지 않는다.
- **LLM 비용.** 도구 정의와 지시문(약 2,400토큰)을 프롬프트 캐시에 올려 호출당 입력 비용을 줄였다. 수집 스크립트는 이미 추출한 공고를 다시 호출하지 않고, 끝날 때 호출 수와 토큰 사용량을 출력한다.

## 구조

```text
src/
  domain/       eligibility.js (판정), report.js (집계, 중복 묶기, 무료 플랜 가림), money.js
  extract/      llmClient.js, extractor.js, schema.js (허용 값과 검증), verify.js (근거 검증), merge.js
  sources/      kstartup.js, bizinfo.js (공식 API), kstartupPoller.js (새 공고 주기 확인)
  watcher/      watcher.js (폴링, 새 글 감지), boardParser.js, detailBody.js, targets.js (감시 대상)
  alerts/       intake.js (새 공고 접수), alertService.js (구독자별 판정과 발송, 내역 저장)
  subscribers/  subscriberStore.js (구독자 프로필과 알림 주제)
  auth/         supabaseAuth.js (로그인 토큰 확인)
  notify/       notifier.js (알림 채널, 현재 ntfy)
  storage/      jsonFile.js, noticeStore.js
  board/        testBoard.js (시연용 게시판)
  server.js     조립
scripts/        build-notices.js (사전 수집)
public/         페이지 4개: index(놓친 금액), notices(공고별 내역), live(실시간 알림), pricing(서비스 소개와 요금)
                공통: layout.js (머리글·바닥글), session.js (회사 정보·플랜·서버 호출), format.js, hero.js, auth.js, site.css
                vendor/tailwind.css는 `npm run css`로 다시 만든다 (화면의 클래스를 바꿨을 때)
data/           notices.json (K-Startup), bizinfo-notices.json (기업마당), board-notices.json (게시판), subscribers.json, alerts.json, watch-state.json
test/           domain, watcher, kstartupPoller
```

## 한계

- 금액과 일부 조건은 본문에 적힌 경우만 잡힌다. 첨부 파일(HWP, PDF)은 읽지 않는다. 게시판 공고는 본문이 첨부에만 있는 경우가 많아 마감일을 못 잡으면 리포트에서 빠진다.
- 추출은 LLM이 하므로 틀릴 수 있다. 표본을 사람이 대조한 정확도 수치는 아직 없다.
- "놓쳤다"는 신청하지 않았다는 가정이다. 실제 신청 이력은 알지 못한다.
- 90일보다 오래된 K-Startup 공고는 자금성 분류(사업화, 정책자금, R&D, 융자·보증, 글로벌, 판로)만 수집했다.
- 구독자, 알림 내역, 공고는 JSON 파일에 저장한다. 결제는 없고, 유료 플랜은 요청 값으로 전환되는 미리보기다.
- 알림 채널은 ntfy 하나다. 주제 이름을 아는 사람은 누구나 구독할 수 있다.
- 테스트 게시판의 10초 간격은 우리 서버라서 가능한 시연용 값이다. 실제 기관 사이트는 30분 간격이며 robots.txt가 허용하는 경로만 본다.
- 자격 판정은 참고용이며 최종 확인은 공고 원문으로 한다.
