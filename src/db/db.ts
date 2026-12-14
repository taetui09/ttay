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

// SPEC 4-4 기본 기준 시간
export const defaultReferenceTimes: ReferenceTimes = {
  perPoints: {
    math: { 2: 1.5, 3: 2.5, 4: 4 },
    korean: { 2: 1.5, 3: 1.5, 4: 1.5 },
  },
  passageReadMin: 3,
};

export async function getReferenceTimes(): Promise<ReferenceTimes> {
  const row = await db.settings.get('referenceTimes');
  return (row?.value as ReferenceTimes | undefined) ?? defaultReferenceTimes;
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
