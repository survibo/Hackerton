// 화면 아래에 잠깐 뜨는 안내. 방금 한 일을 되돌릴 수 있게 버튼 하나를 붙일 수 있다.
const SHOW_MS = 6000;
let hideTimer;

function element() {
  let box = document.querySelector('#toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    box.setAttribute('role', 'status');
    box.className = 'fixed bottom-5 left-1/2 -translate-x-1/2 z-40 hidden items-center gap-3 rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-xl';
    document.body.append(box);
  }
  return box;
}

/**
 * @param {string} message
 * @param {{label: string, run: () => void}} [action] 되돌리기 같은 한 번짜리 동작
 */
export function toast(message, action) {
  const box = element();
  box.replaceChildren(Object.assign(document.createElement('span'), { textContent: message }));
  if (action) {
    const button = Object.assign(document.createElement('button'), { textContent: action.label, className: 'font-bold underline underline-offset-2' });
    button.addEventListener('click', () => { hide(); action.run(); });
    box.append(button);
  }
  box.classList.replace('hidden', 'flex');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hide, SHOW_MS);
}

function hide() {
  element().classList.replace('flex', 'hidden');
}
