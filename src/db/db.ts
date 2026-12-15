import Dexie, { type EntityTable } from 'dexie';
import type { Exam, ReferenceTimes, Session, SettingRow } from './types';

export class AppDB extends Dexie {
  exams!: EntityTable<Exam, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor() {
    super('ttay');
    this.version(1).stores({
      exams: 'id, subject, createdAt',
      sessions: 'id, examId, startedAt',
      settings: 'key',
    });
  }
}

export const db = new AppDB();

// ---- 동기화: 바뀐 기록을 표시해 둔다 (src/sync/sync.ts가 서버로 보냄) ----
type Kind = 'exam' | 'session' | 'setting';
const dirtyListeners = new Set<() => void>();
let applyingRemote = 0;
/** 서버에서 받은 내용을 쓸 때는 다시 보내지 않는다 */
export async function applyingFromServer<T>(fn: () => Promise<T>): Promise<T> {
  applyingRemote++;
  try {
    return await fn();
  } finally {
    applyingRemote--;
  }
}
const DIRTY_KEY = 'ttay.sync.dirty';
export function dirtyKeys(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DIRTY_KEY) ?? '[]');
  } catch {
    return [];
  }
}
export function markDirty(kind: Kind, id: string) {
  const k = `${kind}:${id}`;
  const cur = dirtyKeys();
  if (!cur.includes(k)) localStorage.setItem(DIRTY_KEY, JSON.stringify([...cur, k]));
  dirtyListeners.forEach((f) => f());
}
export function clearDirty(keys: string[]) {
  const rm = new Set(keys);
  localStorage.setItem(DIRTY_KEY, JSON.stringify(dirtyKeys().filter((k) => !rm.has(k))));
}
export const onDirty = (f: () => void) => (dirtyListeners.add(f), () => void dirtyListeners.delete(f));
/** 기기에만 두는 설정 (동기화하지 않음) */
export const LOCAL_ONLY_SETTING = (key: string) => key.startsWith('local.');

function watch(table: Dexie.Table, kind: Kind) {
  const mark = (id: unknown) => {
    if (applyingRemote) return;
    if (kind === 'setting' && LOCAL_ONLY_SETTING(String(id))) return;
    // 트랜잭션이 끝난 뒤 표시 (실패하면 다음 동기화에서 '없음'으로 처리될 뿐)
    queueMicrotask(() => markDirty(kind, String(id)));
  };
  table.hook('creating', (pk, obj) => mark(pk ?? (obj as { id?: string; key?: string }).id ?? (obj as { key?: string }).key));
  table.hook('updating', (_m, pk) => mark(pk));
  table.hook('deleting', (pk) => mark(pk));
}
watch(db.exams, 'exam');
watch(db.sessions, 'session');
watch(db.settings, 'setting');

// SPEC 4-4 기본 기준 시간
export const defaultReferenceTimes: ReferenceTimes = {
  perPoints: {
    math: { 2: 1.5, 3: 2.5, 4: 4 },
    korean: { 2: 1.5, 3: 1.5, 4: 1.5 },
    // 탐구·한국사: 30분 시험 기준으로 잡은 값. 설정에서 바꾼다.
    social: { 1.5: 1, 2: 1.2, 2.5: 1.5 },
    science: { 1.5: 1, 2: 1.2, 2.5: 1.5 },
    history: { 2: 1, 3: 1.5 },
    // 영어: 듣기(약 25분)를 포함한 70분 기준. 2점 1.4분·3점 2분
    english: { 2: 1.4, 3: 2 },
  },
  passageReadMin: 3,
};

export async function getReferenceTimes(): Promise<ReferenceTimes> {
  const row = await db.settings.get('referenceTimes');
  const saved = row?.value as ReferenceTimes | undefined;
  if (!saved) return defaultReferenceTimes;
  // 나중에 추가된 과목의 기본값을 채운다
  return { ...saved, perPoints: { ...defaultReferenceTimes.perPoints, ...saved.perPoints } };
}

export const newId = () => crypto.randomUUID();

/** Safari가 저장소를 비우지 않도록 영구 저장을 요청한다 (지원할 때만). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* 무시 */
  }
  return false;
}
