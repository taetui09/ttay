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
    // 탐구·한국사: 30분 시험 기준으로 잡은 값. 설정에서 바꾼다.
    social: { 1.5: 1, 2: 1.2, 2.5: 1.5 },
    science: { 1.5: 1, 2: 1.2, 2.5: 1.5 },
    history: { 2: 1, 3: 1.5 },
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
