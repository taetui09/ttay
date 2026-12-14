// 필기 상태와 원본 이벤트 로그를 들고 있는 UI 바깥의 객체.
// React 리렌더 없이 페이지 캔버스에 직접 알린다 (필기 지연 최소화).
import { applyInkEvent, emptyInkState, visibleStrokesOnPage, type InkState } from './inkState';
import type { InkEvent, StrokeEvent } from './types';

export type PageChange = { kind: 'append'; stroke: StrokeEvent } | { kind: 'redraw' };

export class InkController {
  readonly state: InkState = emptyInkState();
  /** 원본 이벤트. 추가만 하고 수정하지 않는다. */
  readonly events: InkEvent[] = [];
  /** performance.now() 기준 시작 시각. 시작 = 0 */
  t0: number;

  private pageListeners = new Map<number, Set<(c: PageChange) => void>>();
  private listeners = new Set<() => void>();

  constructor(t0 = performance.now()) {
    this.t0 = t0;
  }

  /** performance.now() 또는 이벤트 timeStamp를 시작 기준 ms로 */
  rel(ts: number = performance.now()): number {
    return Math.round((ts - this.t0) * 10) / 10;
  }

  dispatch(ev: InkEvent) {
    this.events.push(ev);
    const pages = applyInkEvent(this.state, ev);
    for (const p of pages) {
      const change: PageChange = ev.type === 'stroke' ? { kind: 'append', stroke: ev } : { kind: 'redraw' };
      this.pageListeners.get(p)?.forEach((fn) => fn(change));
    }
    this.listeners.forEach((fn) => fn());
  }

  undo() {
    if (this.state.actions.length === 0) return;
    this.dispatch({ type: 'undo', t: this.rel() });
  }

  get canUndo() {
    return this.state.actions.length > 0;
  }

  strokesOnPage(page: number): StrokeEvent[] {
    return visibleStrokesOnPage(this.state, page);
  }

  subscribePage(page: number, fn: (c: PageChange) => void): () => void {
    let set = this.pageListeners.get(page);
    if (!set) this.pageListeners.set(page, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
