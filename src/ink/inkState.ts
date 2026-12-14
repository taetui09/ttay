// 이벤트 로그 → 현재 보이는 획. 순수 함수라서 응시 중 화면과 리플레이가 같은 규칙을 쓴다.
import type { InkEvent, StrokeEvent } from './types';

type Action = { kind: 'stroke'; id: string } | { kind: 'erase'; ids: string[]; group?: string };

export interface InkState {
  strokes: Map<string, StrokeEvent>;
  visible: Set<string>;
  /** 되돌리기 대상 동작 스택 */
  actions: Action[];
}

export const emptyInkState = (): InkState => ({ strokes: new Map(), visible: new Set(), actions: [] });

/** state를 직접 바꾼다(성능). 바뀐 페이지 번호 목록을 돌려준다. */
export function applyInkEvent(state: InkState, ev: InkEvent): number[] {
  switch (ev.type) {
    case 'stroke': {
      state.strokes.set(ev.id, ev);
      state.visible.add(ev.id);
      state.actions.push({ kind: 'stroke', id: ev.id });
      return [ev.page];
    }
    case 'erase': {
      const s = state.strokes.get(ev.strokeId);
      if (!s || !state.visible.has(ev.strokeId)) return [];
      state.visible.delete(ev.strokeId);
      const last = state.actions[state.actions.length - 1];
      if (ev.group && last?.kind === 'erase' && last.group === ev.group) last.ids.push(ev.strokeId);
      else state.actions.push({ kind: 'erase', ids: [ev.strokeId], group: ev.group });
      return [s.page];
    }
    case 'undo': {
      const a = state.actions.pop();
      if (!a) return [];
      if (a.kind === 'stroke') {
        state.visible.delete(a.id);
        const s = state.strokes.get(a.id);
        return s ? [s.page] : [];
      }
      const pages = new Set<number>();
      for (const id of a.ids) {
        state.visible.add(id);
        const s = state.strokes.get(id);
        if (s) pages.add(s.page);
      }
      return [...pages];
    }
  }
}

export function buildInkState(events: Iterable<InkEvent>): InkState {
  const st = emptyInkState();
  for (const e of events) applyInkEvent(st, e);
  return st;
}

export function visibleStrokesOnPage(state: InkState, page: number): StrokeEvent[] {
  const out: StrokeEvent[] = [];
  for (const id of state.visible) {
    const s = state.strokes.get(id)!;
    if (s.page === page) out.push(s);
  }
  return out;
}
