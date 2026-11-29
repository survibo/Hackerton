import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { Layout } from './components/Layout.js';
import { EmptyState } from './components/ui.js';
import { Alerts } from './pages/Alerts.js';
import { Home } from './pages/Home.js';
import { My } from './pages/My.js';
import { Notices } from './pages/Notices.js';
import { Pricing } from './pages/Pricing.js';
import { Settings } from './pages/Settings.js';

function NotFound() {
  return <EmptyState title="페이지를 찾지 못했습니다"><Link to="/" className="link">첫 화면으로</Link></EmptyState>;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="notices" element={<Notices />} />
          <Route path="my" element={<My />} />
          <Route path="alerts" element={<Alerts />} />
          <Route path="pricing" element={<Pricing />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
