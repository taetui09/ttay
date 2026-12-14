// 4단계(응시) 전 임시 화면: 등록한 시험지를 고른 선택과목 페이지만 보여주고 필기해 볼 수 있다.
// 타이머·OMR·이벤트 저장은 4단계에서 만든다. 필기는 저장하지 않는다.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useExamPdf } from '../register/useExam';
import { PdfInkViewer, type ToolChoice, type ZoomLevel } from '../pdf/PdfInkViewer';
import { InkToolbar } from '../components/InkToolbar';
import { InkController } from '../ink/InkController';

export default function TakePreview() {
  const { examId } = useParams();
  const { exam, doc, pageSizes, error } = useExamPdf(examId);
  const [ink] = useState(() => new InkController());
  const [tool, setTool] = useState<ToolChoice>({ kind: 'pen', color: '#111111' });
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [canUndo, setCanUndo] = useState(false);
  useEffect(() => ink.subscribe(() => setCanUndo(ink.canUndo)), [ink]);

  return (
    <div className="take-screen">
      <header className="take-bar">
        <Link to={examId ? `/exams/${examId}` : '/'} className="bar-btn">‹ 나가기</Link>
        <div className="take-title">
          {exam?.title ?? '…'} <span className="muted">· 미리보기 (타이머·OMR·저장은 4단계)</span>
        </div>
      </header>
      {exam === null && <p className="sandbox-empty">시험지를 찾을 수 없습니다.</p>}
      {error && <p className="error banner">{error}</p>}
      {doc && exam && (
        <>
          <PdfInkViewer doc={doc} pageSizes={pageSizes} pages={exam.pages} ink={ink} tool={tool} zoom={zoom} />
          <InkToolbar tool={tool} onTool={setTool} zoom={zoom} onZoom={setZoom} canUndo={canUndo} onUndo={() => ink.undo()} />
        </>
      )}
    </div>
  );
}
