// 실시간 알림: 알림 내역, 휴대폰 알림 주제, 감시 중인 출처. 이 페이지에서만 서버를 주기적으로 확인한다.
import { $, escapeHtml } from './format.js';
import { api, onAuthChange } from './session.js';

const POLL_MS = 3000;
const MAX_PREVIEW_ALERTS = 3; // 등록 전부터 있던 글의 판정은 몇 건만 보여준다 (실제 알림이 묻히지 않게)

const VERDICT_STYLE = {
  충족: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  미충족: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  '확인 필요': 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
};

const timeLabel = (iso) => (iso ? new Date(iso).toLocaleTimeString('ko-KR') : '-');
const intervalLabel = (ms) => (ms >= 60_000 ? `${Math.round(ms / 60_000)}분 간격` : `${Math.round(ms / 1000)}초 간격`);

// 걸리는 조건만 보여주고, 없으면 한마디로 끝낸다.
const checkChips = (checks) => {
  const open = checks.filter((check) => check.verdict !== '충족');
  if (!open.length) return `<span class="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${VERDICT_STYLE.충족}">조건 충족</span>`;
  return open.map((check) =>
  `<span class="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${VERDICT_STYLE[check.verdict]}" title="${escapeHtml(check.reason)}">${escapeHtml(check.name)} ${escapeHtml(check.verdict)}</span>`).join(' ');
};

function renderWatching(boards, kstartup) {
  // 공식 API도 주기적으로 확인하는 감시 대상이므로 게시판과 같은 목록에 보여준다.
  const officialApi = { name: 'K-Startup 공식 API', url: 'https://www.k-startup.go.kr', ...kstartup, seenCount: null };
  const targets = [officialApi, ...boards];
  $('#watch-count').textContent = `${targets.length}곳`;
  $('#watching').innerHTML = targets.map((target) => `<li class="flex gap-2.5">
    <span class="mt-1.5 w-1.5 h-1.5 shrink-0 rounded-full ${target.lastError ? 'bg-red-500' : 'bg-emerald-500'}"></span>
    <div class="min-w-0">
      <a href="${escapeHtml(target.url)}" target="_blank" rel="noopener" class="font-semibold hover:underline">${escapeHtml(target.name)}</a>
      <p class="text-xs ${target.lastError ? 'text-red-600' : 'text-slate-500'}">
        ${target.lastError ? `확인 실패: ${escapeHtml(target.lastError)}` : `${intervalLabel(target.intervalMs)} · ${timeLabel(target.lastCheckedAt)}`}
      </p>
    </div></li>`).join('');
}

function deliveryLabel(entry) {
  if (entry.preview) return '기존 글';
  if (!entry.notified) return '발송 안 함';
  if (entry.deliveries.length === 0) return '채널 미설정';
  return entry.deliveries.map((d) => `${d.channel} ${d.ok ? '발송 완료' : '발송 실패'}`).join(', ');
}

/** 실제 알림을 먼저, 그 뒤에 기존 글 미리보기 몇 건. 판정하지 못한 미리보기는 보여줄 내용이 없어 뺀다. */
function orderAlerts(alerts) {
  const live = alerts.filter((entry) => !entry.preview);
  const previews = alerts.filter((entry) => entry.preview && !entry.error && entry.verdict !== '미충족').slice(0, MAX_PREVIEW_ALERTS);
  return [...live, ...previews];
}

let lastAlertAt = null;
function renderAlerts(allAlerts) {
  const alerts = orderAlerts(allAlerts);
  const newest = alerts[0]?.at ?? null;
  if (newest === lastAlertAt && $('#alerts li:not(.skeleton)')) return; // 바뀐 것이 없으면 다시 그리지 않는다
  const hasNew = lastAlertAt !== null;
  $('#alerts').innerHTML = alerts.length ? alerts.map((entry, index) => {
    const sent = entry.verdict === '충족' && !entry.preview;
    return `<li class="border rounded-xl p-3 ${sent ? 'border-emerald-300 bg-emerald-50/70' : 'border-slate-200'} ${hasNew && index === 0 ? 'alert-new' : ''}">
      <p class="font-extrabold ${sent ? 'text-emerald-800' : ''}">${escapeHtml(entry.alert.title)}</p>
      <a href="${escapeHtml(entry.post.url)}" target="_blank" rel="noopener" class="hover:underline">${escapeHtml(entry.post.title)}</a>
      <div class="mt-1.5 flex flex-wrap gap-1">${checkChips(entry.checks)}</div>
      <p class="text-xs text-slate-500 mt-1.5">${timeLabel(entry.at)} · ${escapeHtml(entry.source)} · ${entry.error ? '판정 보류' : deliveryLabel(entry)}</p>
    </li>`;
  }).join('') : '<li class="text-slate-500 text-sm py-6 text-center">아직 새 공고가 없습니다.</li>';
  lastAlertAt = newest;
}

const NTFY_ANDROID = 'https://play.google.com/store/apps/details?id=io.heckel.ntfy';
const NTFY_IOS = 'https://apps.apple.com/app/ntfy/id1625396347';

/** ntfy를 처음 보는 사람도 따라 할 수 있게 단계로 안내한다. */
async function renderChannelHint() {
  const me = await (await api('/api/me')).json();
  if (!me.ntfyTopic) {
    $('#channel-hint').textContent = '알림 채널 미설정';
    return;
  }
  const topic = escapeHtml(me.ntfyTopic);
  const owner = me.signedIn ? '' : ' · 체험용 공용 주소 (로그인하면 전용 주소)';
  $('#channel-hint').innerHTML = `<ol class="space-y-2.5 list-decimal pl-4">
      <li><b class="text-white">ntfy</b> 앱 설치
        <span class="block mt-1"><a href="${NTFY_ANDROID}" target="_blank" rel="noopener" class="underline">안드로이드</a> · <a href="${NTFY_IOS}" target="_blank" rel="noopener" class="underline">아이폰</a></span></li>
      <li>앱에서 <b class="text-white">+</b> → 주소 입력
        <span class="mt-1 flex items-center gap-2"><code class="rounded bg-white/15 px-2 py-1 text-white">${topic}</code>
        <button id="copy-topic" type="button" class="rounded bg-white text-slate-900 text-xs font-bold px-2 py-1">복사</button></span></li>
    </ol>
    <p class="mt-3 text-xs text-slate-400"><a href="https://ntfy.sh/${topic}" target="_blank" rel="noopener" class="underline">브라우저로 보기</a>${owner}</p>`;
  $('#copy-topic').addEventListener('click', async (event) => {
    try { await navigator.clipboard.writeText(me.ntfyTopic); event.target.textContent = '복사됨'; } catch { /* 직접 입력하면 된다 */ }
  });
}

async function poll() {
  if (document.hidden) return; // 보고 있지 않은 탭에서는 서버를 부르지 않는다
  try {
    const { alerts, watching, kstartup } = await (await api('/api/alerts')).json();
    renderWatching(watching, kstartup);
    renderAlerts(alerts);
  } catch { /* 다음 주기에 다시 시도 */ }
}

onAuthChange(() => {
  lastAlertAt = null;
  $('#alerts').innerHTML = '';
  renderChannelHint();
  poll();
});
document.addEventListener('visibilitychange', poll);

renderChannelHint();
poll();
setInterval(poll, POLL_MS);
