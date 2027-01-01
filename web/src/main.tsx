import '@fontsource-variable/hanken-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './index.css';
import { lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Loading } from './components/ui';
import { BASE } from './lib/api';
import Landing from './pages/Landing';

const Try = lazy(() => import('./pages/Try'));
const Participant = lazy(() => import('./pages/Participant'));
const Workspace = lazy(() => import('./pages/Workspace'));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  return null;
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter basename={BASE.replace(/\/$/, '')}>
    <ScrollTop />
    <Suspense fallback={<div className="px-6"><Loading /></div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/try" element={<Try />} />
        <Route path="/s/:studyId" element={<Participant />} />
        <Route path="/app/*" element={<Workspace />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </Suspense>
  </BrowserRouter>,
);
