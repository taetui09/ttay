import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import Home from './routes/Home';
import Placeholder from './routes/Placeholder';
import Settings from './routes/Settings';

const Sandbox = lazy(() => import('./routes/Sandbox'));

function Take() {
  const { examId } = useParams();
  if (examId === 'sandbox') return <Sandbox />;
  return <Placeholder title="응시" stage={4} />;
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Suspense fallback={<div className="dark-page muted">불러오는 중…</div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/exams/new" element={<Placeholder title="시험지 등록" stage={3} />} />
          <Route path="/take/:examId" element={<Take />} />
          <Route path="/report/:sessionId" element={<Placeholder title="리포트" stage={6} />} />
          <Route path="/records" element={<Placeholder title="기록" stage={7} />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Placeholder title="페이지 없음" stage={1} />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
