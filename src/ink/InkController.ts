// 필기 상태와 원본 이벤트 로그를 들고 있는 UI 바깥의 객체.
// React 리렌더 없이 페이지 캔버스에 직접 알린다 (필기 지연 최소화).
import { applyInkEvent, buildInkState, emptyInkState, visibleStrokesOnPage, type InkState } from './inkState';
import type { InkEvent, StrokeEvent } from './types';

export type PageChange = { kind: 'append'; stroke: StrokeEvent } | { kind: 'redraw' };

export class InkController {
  state: InkState = emptyInkState();
  /** 원본 이벤트. 추가만 하고 수정하지 않는다. */
  events: InkEvent[] = [];
  /** 새 필기 이벤트가 생길 때마다 불린다 (응시 기록용) */
  onEvent?: (ev: InkEvent) => void;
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
    this.onEvent?.(ev);
    const pages = applyInkEvent(this.state, ev);
    for (const p of pages) {
      const change: PageChange = ev.type === 'stroke' ? { kind: 'append', stroke: ev } : { kind: 'redraw' };
      this.pageListeners.get(p)?.forEach((fn) => fn(change));
    }
    this.listeners.forEach((fn) => fn());
  }

  /** 이벤트 목록으로 상태를 통째로 바꾼다 (이어서 풀기, 리플레이). onEvent는 부르지 않는다. */
  load(events: InkEvent[]) {
    this.events = events;
    this.state = buildInkState(events);
    for (const set of this.pageListeners.values()) set.forEach((fn) => fn({ kind: 'redraw' }));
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
