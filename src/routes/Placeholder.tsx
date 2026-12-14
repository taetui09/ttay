import { Link } from 'react-router-dom';

/** 아직 만들지 않은 화면. 각 단계에서 교체된다. */
export default function Placeholder({ title, stage }: { title: string; stage: number }) {
  return (
    <div className="dark-page">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <h1>{title}</h1>
      </header>
      <p className="muted">{stage}단계에서 만들 화면입니다.</p>
    </div>
  );
}
