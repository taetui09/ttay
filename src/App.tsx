import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import Home from './routes/Home';
import Placeholder from './routes/Placeholder';
import Settings from './routes/Settings';
import { ErrorBanner, ErrorBoundary } from './ui/errors';
import TopBar from './ui/TopBar';

const Sandbox = lazy(() => import('./routes/Sandbox'));
const Register = lazy(() => import('./routes/Register'));
const ExamDetail = lazy(() => import('./routes/ExamDetail'));
const ExamEdit = lazy(() => import('./routes/ExamEdit'));
const TakeExam = lazy(() => import('./routes/Take'));
const Report = lazy(() => import('./routes/Report'));
const Records = lazy(() => import('./routes/Records'));
const EbsiPage = lazy(() => import('./features/ebsi/EbsiPage'));
const DocViewer = lazy(() => import('./features/ebsi/DocViewer'));

function Take() {
  const { examId } = useParams();
  if (examId === 'sandbox') return <Sandbox />;
  return <TakeExam />;
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <ErrorBanner />
      <TopBar />
      <ErrorBoundary>
      <Suspense fallback={<div className="dark-page muted">불러오는 중…</div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/exams/new" element={<Register />} />
          <Route path="/exams/:id" element={<ExamDetail />} />
          <Route path="/exams/:id/regions" element={<ExamEdit mode="regions" />} />
          <Route path="/exams/:id/answers" element={<ExamEdit mode="answers" />} />
          <Route path="/take/:examId" element={<Take />} />
          <Route path="/report/:sessionId" element={<Report />} />
          <Route path="/records" element={<Records />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/ebsi" element={<EbsiPage />} />
          <Route path="/view" element={<DocViewer />} />
          <Route path="*" element={<Placeholder title="페이지 없음" stage={1} />} />
        </Routes>
      </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
