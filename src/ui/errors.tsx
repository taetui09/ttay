// iPad에서는 개발자 도구를 보기 어려우므로 오류를 화면 위쪽에 띄운다.
import { Component, useEffect, useState, type ReactNode } from 'react';

type Listener = (msg: string) => void;
const listeners = new Set<Listener>();

export function showError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(err);
  listeners.forEach((fn) => fn(msg));
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => showError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => showError(e.reason));
}

/** 화면 위에 뜨는 오류 띠. 탭하면 닫힌다. */
export function ErrorBanner() {
  const [msgs, setMsgs] = useState<string[]>([]);
  useEffect(() => {
    const fn: Listener = (m) => setMsgs((list) => (list.includes(m) ? list : [...list.slice(-2), m]));
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, []);
  if (!msgs.length) return null;
  return (
    <div className="error-banner" role="alert" onClick={() => setMsgs([])}>
      {msgs.map((m, i) => (
        <div key={i}>⚠ {m}</div>
      ))}
      <small>탭해서 닫기</small>
    </div>
  );
}

/** 화면 그리기 중 오류가 나도 앱 전체가 빈 화면이 되지 않게 한다. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="dark-page">
        <h1>문제가 생겼습니다</h1>
        <p className="error">{this.state.error.message}</p>
        <pre className="muted small" style={{ whiteSpace: 'pre-wrap' }}>{this.state.error.stack?.split('\n').slice(0, 6).join('\n')}</pre>
        <p className="muted">응시 중이었다면 기록은 5초마다 저장되어 있습니다. 다시 열면 이어서 풀 수 있습니다.</p>
        <div className="home-actions">
          <button className="big-btn" onClick={() => location.reload()}>다시 열기</button>
          <a className="big-btn ghost" href={import.meta.env.BASE_URL}>홈</a>
        </div>
      </div>
    );
  }
}
