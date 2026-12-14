import { describe, expect, it } from 'vitest';
import { ebsiSearchUrl, fetchErrorText, EbsiFetchError, isEbsiPdfUrl, parseEbsiPdfUrl } from './ebsi';

describe('ebsi', () => {
  it('학년별 검색 주소', () => {
    expect(ebsiSearchUrl(1)).toContain('targetCd=D100');
    expect(ebsiSearchUrl(3)).toContain('targetCd=D300');
  });
  it('원문 PDF 주소만 허용', () => {
    expect(isEbsiPdfUrl('https://wdown.ebsi.co.kr/W61001/01exam/20260604/go1/sat_main_mun_K51M2L69.pdf')).toBe(true);
    expect(isEbsiPdfUrl(' https://wdown.ebsi.co.kr/a/b.PDF ')).toBe(true);
    expect(isEbsiPdfUrl('http://wdown.ebsi.co.kr/a/b.pdf')).toBe(false);
    expect(isEbsiPdfUrl('https://evil.example/wdown.ebsi.co.kr/b.pdf')).toBe(false);
    expect(isEbsiPdfUrl('https://wdown.ebsi.co.kr.evil.example/b.pdf')).toBe(false);
    expect(isEbsiPdfUrl('https://cloud.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs')).toBe(false);
    expect(isEbsiPdfUrl('아무 글')).toBe(false);
  });
  it('주소에서 시행일·학년·자료 종류 짐작', () => {
    expect(parseEbsiPdfUrl('https://wdown.ebsi.co.kr/W61001/01exam/20260604/go1/sat_main_mun_K51M2L69.pdf')).toEqual({
      date: '2026-06-04',
      level: 1,
      docType: 'question',
    });
    expect(parseEbsiPdfUrl('https://wdown.ebsi.co.kr/W61001/01exam/20260902/go1/s_soc_hsj_46P6VE5C.pdf')).toEqual({
      date: '2026-09-02',
      level: 1,
      docType: 'commentary',
    });
    expect(parseEbsiPdfUrl('https://wdown.ebsi.co.kr/x/y.pdf')).toEqual({});
  });
  it('오류 문구가 종류별로 다름', () => {
    const texts = (['invalid', 'offline', 'blocked', 'not-pdf'] as const).map((k) => fetchErrorText(new EbsiFetchError(k, '')));
    expect(new Set(texts).size).toBe(4);
    expect(fetchErrorText(new EbsiFetchError('http', '', 404))).toContain('만료');
  });
});
