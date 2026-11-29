// 모든 페이지가 같이 쓰는 머리글, 바닥글, 로그인 창. 페이지마다 복사하지 않도록 여기서 한 번만 정의한다.
// auth.js보다 먼저 불러야 한다 (auth.js가 #auth-area, #auth-dialog를 찾는다).

const PAGES = [
  { key: 'home', href: '/', label: '홈' },
  { key: 'notices', href: '/notices.html', label: '공고' },
  { key: 'live', href: '/live.html', label: '알림' },
  { key: 'pricing', href: '/pricing.html', label: '요금' },
];
const current = document.body.dataset.page;

const navLink = (page) => `<a href="${page.href}" class="px-3 py-1.5 rounded-full whitespace-nowrap ${
  page.key === current ? 'nav-active bg-slate-900 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}">${page.label}</a>`;

document.querySelector('#site-header').innerHTML = `
  <header class="fixed top-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
    <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
      <a href="/" class="flex items-center gap-2 font-extrabold text-lg shrink-0">
        <span class="grid place-items-center w-8 h-8 rounded-lg bg-[#e5484d] text-white text-sm">₩</span>
        <span class="hidden sm:inline">놓친 지원금</span>
      </a>
      <nav class="flex items-center gap-1 text-sm overflow-x-auto min-w-0 flex-1 sm:justify-center">${PAGES.map(navLink).join('')}</nav>
      <div id="auth-area" class="flex items-center gap-2 text-sm shrink-0"></div>
    </div>
  </header>`;

// 메뉴에 마우스를 올리면 그 페이지를 미리 받아 둔다. 지원하지 않는 브라우저는 무시한다.
const speculation = document.createElement('script');
speculation.type = 'speculationrules';
speculation.textContent = JSON.stringify({ prefetch: [{ where: { href_matches: '/*' }, eagerness: 'moderate' }] });
document.head.append(speculation);

document.querySelector('#site-footer').innerHTML = `
  <footer class="border-t border-slate-200 bg-white">
    <div class="max-w-6xl mx-auto px-4 py-5 text-xs text-slate-500 leading-relaxed">
      <p>출처: K-Startup·기업마당 오픈API, 기관 공지 게시판 · 금액은 공고에 적힌 기업당 최대 한도이며 선정을 보장하지 않습니다.</p>
    </div>
  </footer>
  <dialog id="auth-dialog" class="rounded-2xl p-0 w-[min(92vw,24rem)] backdrop:bg-slate-900/60">
    <form id="auth-form" class="p-6">
      <h2 id="auth-title" class="text-lg font-extrabold">로그인</h2>
      <label class="block mt-4 text-sm font-semibold text-slate-700">이메일
        <input name="email" type="email" required autocomplete="email" class="field"></label>
      <label class="block mt-3 text-sm font-semibold text-slate-700">비밀번호
        <input name="password" type="password" required minlength="6" autocomplete="current-password" class="field"></label>
      <p id="auth-error" class="mt-2 text-sm text-red-600"></p>
      <button id="auth-submit" class="mt-3 w-full bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl px-4 py-2.5">로그인</button>
      <div class="mt-3 flex justify-between text-xs text-slate-500">
        <button type="button" id="auth-switch" class="underline">처음이신가요? 회원가입</button>
        <button type="button" id="auth-close" class="underline">닫기</button>
      </div>
    </form>
  </dialog>`;
