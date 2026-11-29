import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../lib/auth.js';
import { useMe } from '../lib/queries.js';
import { AuthDialog } from './AuthDialog.js';

const NAV = [
  { to: '/', label: '놓친 지원금' },
  { to: '/notices', label: '공고' },
  { to: '/my', label: '내 공고' },
  { to: '/alerts', label: '알림' },
  { to: '/pricing', label: '요금' },
];

export function Layout() {
  const { enabled, loading, email, openAuth, signOut } = useAuth();
  const newAlerts = useMe().data?.activity.newAlerts ?? 0;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 px-4 sm:h-14 sm:flex-nowrap">
          <Link to="/" className="flex h-12 items-center gap-2 font-bold tracking-tight sm:h-auto">
            <span className="grid size-6 place-items-center rounded-md bg-brand-600 text-xs text-white">₩</span>
            놓친 지원금 찾기
          </Link>
          <div className="ml-auto flex items-center gap-2 text-sm sm:order-3">
            {enabled && !loading && (email ? (
              <>
                <span className="hidden max-w-40 truncate text-muted md:inline">{email}</span>
                <button className="btn-ghost px-2.5 py-1.5" onClick={signOut}>로그아웃</button>
              </>
            ) : (
              <button className="btn-primary px-3 py-1.5" onClick={openAuth}>로그인</button>
            ))}
          </div>
          <nav className="-mx-1 flex w-full gap-1 overflow-x-auto pb-1.5 sm:order-2 sm:w-auto sm:pb-0">
            {NAV.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === '/'}
                className={({ isActive }) => `whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-muted hover:text-ink'}`}>
                {label}
                {to === '/alerts' && newAlerts > 0 && (
                  <span className="ml-1 rounded-full bg-brand-600 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">{newAlerts}</span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto max-w-5xl space-y-1 px-4 py-6 text-xs leading-relaxed text-muted">
          <p>자격 판정은 참고용이며 최종 확인은 공고 원문으로 해 주세요. 공고의 조건과 금액은 자동으로 추출하므로 틀릴 수 있습니다.</p>
        </div>
      </footer>

      <AuthDialog />
    </div>
  );
}
