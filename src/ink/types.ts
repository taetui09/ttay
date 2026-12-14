// SPEC 3-3 "기록하는 이벤트" 중 필기 관련. 시각 t는 시작 시점 = 0 기준 ms.

export type InkTool = 'pen' | 'highlighter';

/** [x, y, pressure, t] — x, y는 PDF 페이지 기준 0~1 정규화 좌표 */
export type InkPoint = [number, number, number, number];

export interface StrokeEvent {
  type: 'stroke';
  id: string;
  /** 0부터 시작하는 페이지 인덱스 */
  page: number;
  tool: InkTool;
  color: string;
  /** 굵기(페이지 너비 대비). 없으면 도구 기본값 (예전 기록) */
  size?: number;
  points: InkPoint[];
}

export interface EraseEvent {
  type: 'erase';
  t: number;
  strokeId: string;
  /** 같은 지우개 동작(펜 한 번 대고 뗄 때까지)으로 지운 획 묶음. 되돌리기는 묶음 단위. */
  group?: string;
}

export interface UndoEvent {
  type: 'undo';
  t: number;
}

export type InkEvent = StrokeEvent | EraseEvent | UndoEvent;
