import { Link, NavLink, Outlet } from 'react-router';
import { Bell, Bookmark, FileText, House, Settings } from 'lucide-react';
import { useAuth } from '../lib/auth.js';
import { useMe } from '../lib/queries.js';
import { AuthDialog } from './AuthDialog.js';
import { Toaster } from './ui.js';

const NAV = [
  { to: '/', label: '홈', Icon: House },
  { to: '/notices', label: '공고', Icon: FileText },
  { to: '/my', label: '내 공고', Icon: Bookmark },
  { to: '/alerts', label: '알림', Icon: Bell },
];
const SETTINGS = { to: '/settings', label: '설정', Icon: Settings };

export function Layout() {
  const { enabled, loading, email, openAuth } = useAuth();
  const newAlerts = useMe().data?.activity.newAlerts ?? 0;
  const badge = (to: string) => to === '/alerts' && newAlerts > 0;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 bg-surface/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-6 px-4">
          <Link to="/" className="flex items-center gap-2 text-[17px] font-bold tracking-tight">
            <span className="grid size-7 place-items-center rounded-lg bg-brand-600 text-sm text-white">₩</span>
            놓친 지원금
          </Link>
          <nav className="hidden gap-1 sm:flex">
            {NAV.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === '/'}
                className={({ isActive }) => `rounded-lg px-3 py-1.5 text-[15px] font-semibold transition-colors ${isActive ? 'text-ink' : 'text-faint hover:text-ink'}`}>
                {label}
                {badge(to) && <span className="ml-1 rounded-full bg-red-500 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-white">{newAlerts}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <NavLink to="/pricing" className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${isActive ? 'text-ink' : 'text-faint hover:text-ink'}`}>요금</NavLink>
            <NavLink to="/settings" aria-label="설정" title={email ?? '설정'}
              className={({ isActive }) => `hidden size-9 place-items-center rounded-full sm:grid ${isActive ? 'text-ink' : 'text-faint hover:text-ink'}`}>
              {email
                ? <span className="grid size-8 place-items-center rounded-full bg-brand-100 text-sm font-bold uppercase text-brand-700">{email[0]}</span>
                : <Settings className="size-5" />}
            </NavLink>
            {enabled && !loading && !email && <button className="btn-primary btn-sm ml-1" onClick={openAuth}>로그인</button>}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-10 pt-4 sm:pt-6">
        <Outlet />
      </main>

      <footer className="pb-24 sm:pb-10">
        <p className="mx-auto max-w-4xl px-4 text-xs leading-relaxed text-faint">
          자격 판정은 참고용이며 최종 확인은 공고 원문으로 해 주세요. 공고의 조건과 금액은 자동으로 추출하므로 틀릴 수 있습니다.
        </p>
      </footer>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        <div className="grid grid-cols-5">
          {[...NAV, SETTINGS].map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-ink' : 'text-faint'}`}>
              <span className="relative">
                <Icon className="size-6" strokeWidth={1.8} />
                {badge(to) && <span className="absolute -right-1.5 -top-1 size-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
              </span>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>

      <AuthDialog />
      <Toaster />
    </div>
  );
}
