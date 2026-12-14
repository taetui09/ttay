// 기록 목록·홈 카드용 요약. 캐시(Session.analysis)가 없거나 낡았으면 다시 계산해서 저장한다.
import { db, getReferenceTimes } from '../db/db';
import type { Exam, Session } from '../db/types';
import { analyze, toCache, validCache, type AnalysisCache } from '../engine/analyze';

export interface SessionSummary {
  session: Session;
  exam?: Exam;
  cache: AnalysisCache | null;
}

export async function loadSummaries(): Promise<SessionSummary[]> {
  const [sessions, exams, ref] = await Promise.all([db.sessions.orderBy('startedAt').reverse().toArray(), db.exams.toArray(), getReferenceTimes()]);
  const byId = new Map(exams.map((e) => [e.id, e]));
  const out: SessionSummary[] = [];
  for (const s of sessions) {
    const exam = byId.get(s.examId);
    let cache: AnalysisCache | null = null;
    if (exam && s.endedAt != null) {
      cache = validCache(s, exam);
      if (!cache) {
        try {
          cache = toCache(analyze(s, exam, ref), exam);
          db.sessions.update(s.id, { analysis: cache }).catch(() => {});
        } catch {
          cache = null;
        }
      }
    }
    out.push({ session: s, exam, cache });
  }
  return out;
}
