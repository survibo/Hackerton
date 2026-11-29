// 서버와 화면이 함께 쓰는 허용 값. 판정 엔진, 추출기, 입력 폼이 같은 목록을 본다.

/** 서비스 이름. index.html과 public/manifest.webmanifest에도 같은 이름이 적혀 있다. */
export const APP_NAME = '놓지마 지원금';

export const REGIONS = [
  '서울', '경기', '인천', '부산', '대구', '대전', '광주', '울산', '세종',
  '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주',
] as const;
export const NATIONWIDE = '전국';

export const STAGES = ['예비창업자', '1년미만', '2년미만', '3년미만', '5년미만', '7년미만', '10년미만'] as const;

export const AGE_BANDS = ['만 20세 미만', '만 20세 이상 ~ 만 39세 이하', '만 40세 이상'] as const;

// 업종. 이름을 바꾸거나 빼면 저장된 회사 정보와 공고의 업종이 어긋나므로, 늘릴 때는 새 이름만 더하고 scripts/reclassify-industries.ts를 돌린다.
export const INDUSTRIES = [
  'AI·SW', '바이오·헬스케어', '제조·하드웨어', '반도체·로봇', '모빌리티·항공·해양', '에너지·환경',
  '농식품', '콘텐츠·문화', '패션·뷰티', '유통·커머스', '핀테크', '관광', '교육', '건설·부동산', '외식·생활서비스', '기타',
] as const;
export const ALL_INDUSTRIES = '전체';
/** 목록의 어느 업종에도 맞지 않는 분야. 공고에 이것만 있으면 업종으로는 판정하지 못한다. */
export const OTHER_INDUSTRY = '기타';
/** 회사가 고를 수 있는 업종 수. 두 분야에 걸친 회사(농업 AI 등)가 한쪽 공고를 놓치지 않게 한다. */
export const MAX_PROFILE_INDUSTRIES = 3;

/** 업종마다 무엇이 들어가는지. 입력 화면의 도움말과 추출기의 분류 기준으로 함께 쓴다. */
export const INDUSTRY_HINTS: Record<(typeof INDUSTRIES)[number], string> = {
  'AI·SW': 'AI, 데이터, SaaS, 플랫폼, 보안, ICT 서비스',
  '바이오·헬스케어': '신약, 의료기기, 디지털 헬스, 헬스케어 서비스',
  '제조·하드웨어': '일반 제조, 소재·부품·장비, 기계, 전자제품',
  '반도체·로봇': '반도체, 로봇, 센서, 양자, 디스플레이',
  '모빌리티·항공·해양': '자동차, 드론, 항공·우주, 조선·해양, 교통·물류 기술',
  '에너지·환경': '기후테크, 신재생에너지, 배터리, 자원순환',
  '농식품': '농업, 축산·수산, 식품 가공, 푸드테크',
  '콘텐츠·문화': '게임, 영상·음악, 웹툰, 예술, 디자인, 미디어',
  '패션·뷰티': '의류, 화장품, 생활 소비재 브랜드',
  '유통·커머스': '이커머스, 도소매, 유통 플랫폼, 물류 서비스',
  '핀테크': '금융, 결제, 보험, 블록체인',
  '관광': '여행, 숙박, 레저·스포츠, MICE',
  '교육': '에듀테크, 교육 서비스·콘텐츠',
  '건설·부동산': '건축, 프롭테크, 스마트시티, 국토·인프라',
  '외식·생활서비스': '음식점, 카페, 미용, 생활밀접 서비스업',
  '기타': '위 어디에도 해당하지 않는 분야',
};

// 지원 유형. 보조금만 "놓친 지원금" 합계에 넣고, 투자·융자·상금은 따로 보여준다.
export const SUPPORT_TYPE = {
  GRANT: '보조금',
  INVESTMENT: '투자',
  LOAN: '융자',
  PRIZE: '상금',
  NON_CASH: '비현금',
} as const;
export const SUPPORT_TYPES = Object.values(SUPPORT_TYPE);

export const VERDICT = { PASS: '충족', FAIL: '미충족', UNKNOWN: '확인 필요' } as const;

export const EXTRA_CHECK = '추가 조건';

export const TRACK_STATUS = { WATCHING: '관심', APPLIED: '신청 완료', WON: '선정', LOST: '탈락' } as const;
export const TRACK_STATUSES = Object.values(TRACK_STATUS);

/** 회사 사실: 예/아니오로 답할 수 있고, 한 번 답하면 여러 공고에 쓰이는 것만 둔다. */
export const COMPANY_FACTS = [
  { key: 'sme', label: '중소기업' },
  { key: 'corporation', label: '법인사업자' },
  { key: 'smallBusiness', label: '소상공인' },
  { key: 'womanCeo', label: '여성 대표' },
  { key: 'student', label: '대표가 대학(원)생' },
  { key: 'manufacturer', label: '제조업' },
  { key: 'exporter', label: '수출 실적 있음' },
  { key: 'invested', label: '투자 유치 이력 있음' },
  { key: 'ventureCertified', label: '벤처·이노비즈 인증' },
  { key: 'patentHolder', label: '특허 보유' },
  { key: 'socialEnterprise', label: '사회적기업·소셜벤처' },
  { key: 'restart', label: '재창업' },
  { key: 'soleCreative', label: '1인 창조기업' },
] as const;

export const WINDOW_DAYS = 30;
export const WINDOW_OPTIONS = [30, 90, 365] as const;
export const FREE_DETAIL_COUNT = 3; // 무료 플랜에서 판정 근거를 보여주는 공고 수 (목록마다)

export const DEADLINE_KIND = { TRACKED: 'tracked', OPEN: 'open', CHECK: 'check' } as const;

export const DEFAULT_PROFILE = { region: '서울', yearsInBusiness: 2, industries: ['AI·SW'], ceoAge: 34 };
