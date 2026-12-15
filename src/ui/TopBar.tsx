// 상단 바 (v2): 워드마크 + 시험지·기록·EBSi·설정. 응시·영역 편집·원문 보기처럼 화면 전체를 쓰는 곳에서는 숨긴다.
import { Link, NavLink, useLocation } from 'react-router-dom';

const FULLSCREEN = [/^\/take\//, /^\/exams\/[^/]+\/(regions|answers)$/, /^\/view$/];

const NAV = [
  { to: '/', label: '시험지', end: true },
  { to: '/records', label: '기록' },
  { to: '/ebsi', label: 'EBSi' },
  { to: '/settings', label: '설정' },
];

export default function TopBar() {
  const { pathname } = useLocation();
  if (FULLSCREEN.some((r) => r.test(pathname))) return null;
  // 시험지 상세·새 시험지는 '시험지'에, 리포트는 '기록'에 속한다.
  const section = pathname.startsWith('/exams') ? '/' : pathname.startsWith('/report') ? '/records' : null;
  return (
    <header className="appbar">
      <Link to="/" className="wordmark">
        기출타임 <b>{new Date().getFullYear()}</b>
      </Link>
      <nav aria-label="주 메뉴">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => (isActive || section === n.to ? 'on' : undefined)}
            aria-current={section === n.to ? 'page' : undefined}
          >
            {n.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
