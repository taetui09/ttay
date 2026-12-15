// 등록 후 다시 편집: 문항 영역(/regions) 또는 정답·배점(/answers)
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { PassageSet, Question } from '../db/types';
import { examSubject, type ExamFormat } from '../config/subjects';
import { useExamPdf } from '../register/useExam';
import { RegionEditor } from '../components/RegionEditor';
import { AnswerPointsEditor } from '../components/AnswerPointsEditor';

export default function ExamEdit({ mode }: { mode: 'regions' | 'answers' }) {
  const { id } = useParams();
  const nav = useNavigate();
  const { exam, doc, pageSizes, error } = useExamPdf(mode === 'regions' ? id : undefined);
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [sets, setSets] = useState<PassageSet[]>([]);
  const [answerKey, setAnswerKey] = useState<Record<number, number>>({});
  const [meta, setMeta] = useState<{ subject: string; format?: ExamFormat; questionCount?: number; title: string; pages: number[] } | null>(null);

  // 정답 편집은 PDF가 필요 없으므로 DB만 읽는다.
  useEffect(() => {
    if (!id) return;
    db.exams.get(id).then((e) => {
      if (!e) return;
      setQuestions(e.questions);
      setSets(e.sets);
      setAnswerKey(e.answerKey ?? {});
      setMeta({ subject: e.subject, format: e.format, questionCount: e.questionCount, title: e.title, pages: e.pages });
    });
  }, [id]);

  const subject = meta ? examSubject(meta) : undefined;
  // 리포트에서 '정답 입력하고 채점'으로 왔으면 저장 후 리포트로 돌아간다.
  const [params] = useSearchParams();
  const backTo = params.get('back');
  const back = () => nav(backTo && backTo.startsWith('/report/') ? backTo : `/exams/${id}`, { replace: true });

  const save = async () => {
    if (!id || !questions || !subject) return;
    const found = new Set(questions.map((q) => q.no));
    const missing: number[] = [];
    for (let n = 1; n <= subject.questionCount; n++) if (!found.has(n)) missing.push(n);
    if (mode === 'regions') {
      const e = await db.exams.get(id);
      await db.exams.update(id, {
        questions: [...questions].sort((a, b) => a.no - b.no),
        sets,
        detection: { method: e?.detection.method ?? 'manual', missing },
      });
    } else {
      await db.exams.update(id, { questions, answerKey: Object.keys(answerKey).length ? answerKey : undefined });
    }
    back();
  };

  return (
    <div className="take-screen">
      <header className="take-bar">
        <button className="bar-btn" onClick={back}>취소</button>
        <div className="take-title">
          {mode === 'regions' ? '문항 영역 편집' : '정답·배점 편집'} <span className="muted">· {meta?.title}</span>
        </div>
        <button className="bar-btn primary" onClick={save} disabled={!questions}>저장</button>
      </header>
      {error && <p className="error banner">{error}</p>}
      {mode === 'regions' ? (
        doc && questions && subject && exam ? (
          <RegionEditor
            doc={doc}
            pageSizes={pageSizes}
            pages={exam.pages}
            subject={subject}
            questions={questions}
            sets={sets}
            onChange={(q, s) => {
              setQuestions(q);
              setSets(s);
            }}
          />
        ) : (
          <p className="sandbox-empty">PDF 불러오는 중…</p>
        )
      ) : questions ? (
        <div className="light-scroll">
          <AnswerPointsEditor pointValues={subject?.pointValues} freePoints={!!subject?.custom} questions={questions} answerKey={answerKey} onChange={(q, k) => { setQuestions(q); setAnswerKey(k); }} />
        </div>
      ) : null}
    </div>
  );
}
