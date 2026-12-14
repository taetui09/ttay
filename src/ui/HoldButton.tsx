// 실수 방지용 길게 누르기 버튼 (SPEC 3-3: [종료]는 1초 길게 눌러야 동작)
import { useRef, useState, type ReactNode } from 'react';

export function HoldButton({ ms = 1000, onHold, className = '', children }: { ms?: number; onHold: () => void; className?: string; children: ReactNode }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    clearTimeout(timer.current);
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      onHold();
    }, ms);
  };
  const stop = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  return (
    <button
      className={`hold-btn ${holding ? 'holding' : ''} ${className}`}
      style={{ ['--hold-ms' as string]: `${ms}ms` }}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hold-fill" />
      <span className="hold-label">{children}</span>
    </button>
  );
}
