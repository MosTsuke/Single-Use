'use client';

/**
 * ส่งออกรายงานเป็นไฟล์ Excel (.xlsx) และ PDF — สร้างในเบราว์เซอร์ทั้งหมด (ใช้ได้ทั้งโหมด db และโหมด demo)
 * ไม่ใช้หน้าต่างพิมพ์ของ Chrome เพราะเครื่องหน้างานตั้ง --kiosk-printing ไว้ จะพิมพ์ออกเครื่องพิมพ์สติ๊กเกอร์ทันที
 * ไลบรารีโหลดเมื่อกดส่งออกเท่านั้น (ไม่ทำให้หน้าเว็บช้าลง)
 */

/** 1 คอลัมน์ของรายงาน */
export interface ExportColumn {
  title: string;
  /** ความกว้างใน Excel (จำนวนตัวอักษร) · ไม่ใส่ = ไม่แสดงใน Excel */
  xlsxWidth?: number;
  /** ความกว้างใน PDF (pt) หรือ '*' = ที่เหลือ · ไม่ใส่ = ไม่แสดงใน PDF */
  pdfWidth?: number | '*';
  align?: 'left' | 'center' | 'right';
}

export type ExportValue = string | number | null | undefined;

export interface ExportReport {
  /** ชื่อรายงาน เช่น "รายงานอุปกรณ์รายชิ้น (SN)" */
  title: string;
  hospitalName: string;
  /** บรรทัดบอกเงื่อนไข เช่น "สถานะ: พร้อมใช้", "ช่วงเวลา: เดือนพฤศจิกายน 2569" */
  filters: string[];
  /** บรรทัดสรุปใต้เงื่อนไข เช่น "รวม 120 ชิ้น" */
  summary: string;
  columns: ExportColumn[];
  rows: ExportValue[][];
  /** ชื่อไฟล์ไม่รวมนามสกุล */
  fileName: string;
}

const stampNow = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear() + 543} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// ---------------------------------------------------------------- Excel

export async function exportExcel(r: ExportReport): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const cols = r.columns.map((c, i) => ({ c, i })).filter(({ c }) => c.xlsxWidth != null);
  const n = cols.length;
  const span = (value: string, extra: Record<string, unknown> = {}) => [
    { value, columnSpan: n, ...extra },
    ...Array(n - 1).fill(null),
  ];
  const head = cols.map(({ c }) => ({
    value: c.title,
    fontWeight: 'bold' as const,
    backgroundColor: '#E2E8F0',
    align: c.align ?? ('left' as const),
    borderStyle: 'thin',
    borderColor: '#94A3B8',
  }));
  const body = r.rows.map((row) =>
    cols.map(({ c, i }) => {
      const v = row[i];
      if (v == null || v === '') return null;
      return typeof v === 'number' ? { value: v, type: Number, align: c.align } : { value: v, type: String, align: c.align };
    }),
  );
  const sheetData = [
    span(r.title, { fontWeight: 'bold', fontSize: 14 }),
    span(r.hospitalName),
    span(r.filters.join(' · ')),
    span(`${r.summary} · ส่งออกเมื่อ ${stampNow()}`, { textColor: '#64748B' }),
    [],
    head,
    ...body,
  ];
  await writeXlsxFile(sheetData as never, {
    sheet: 'รายงาน',
    columns: cols.map(({ c }) => ({ width: c.xlsxWidth })),
    stickyRowsCount: 6,
    orientation: 'landscape',
    fontFamily: 'Tahoma',
    fontSize: 10,
  } as never).toFile(`${r.fileName}.xlsx`);
}

// ---------------------------------------------------------------- PDF

type PdfMake = {
  addFonts: (fonts: Record<string, Record<string, string>>) => void;
  setUrlAccessPolicy: (cb: (url: string) => boolean) => void;
  createPdf: (doc: any) => { download: (name: string) => Promise<void> };
};

let pdfMakePromise: Promise<PdfMake> | null = null;

/**
 * ฟอนต์ Sarabun (public/fonts) มาเป็น 2 ไฟล์ต่อน้ำหนัก: อักษรไทย กับ อักษรละติน/ตัวเลข
 * ข้อความจึงต้องแยกเป็นช่วง ๆ ตามชนิดอักษร (ดู thai())
 */
function loadPdfMake(): Promise<PdfMake> {
  pdfMakePromise ??= import('pdfmake/build/pdfmake').then((m: any) => {
    const pdfMake: PdfMake = m.default?.createPdf ? m.default : (m.default?.default ?? m);
    const url = (f: string) => new URL(`/fonts/${f}`, window.location.origin).href;
    pdfMake.addFonts({
      SarabunTH: { normal: url('sarabun-thai-400-normal.woff'), bold: url('sarabun-thai-600-normal.woff') },
      SarabunLA: { normal: url('sarabun-latin-400-normal.woff'), bold: url('sarabun-latin-600-normal.woff') },
    });
    // โหลดได้เฉพาะไฟล์จากเครื่องแม่ของโปรแกรมเอง
    pdfMake.setUrlAccessPolicy((u) => new URL(u).origin === window.location.origin);
    return pdfMake;
  });
  return pdfMakePromise.catch((e) => {
    pdfMakePromise = null;
    throw e;
  });
}

const THAI_RUN = /[฀-๿]+/g;
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

/**
 * ข้อความ → ช่วงข้อความที่ระบุฟอนต์ (ไทย / ละติน)
 * และแทรกจุดตัดคำที่มองไม่เห็น (U+200B) ระหว่างคำไทย ให้ขึ้นบรรทัดใหม่ตรงรอยต่อคำ ไม่ตัดกลางคำ
 */
function thai(s: string): { text: string; font: string }[] {
  if (segmenter && /[฀-๿]{6,}/.test(s)) {
    // แทรกเฉพาะระหว่างคำไทยกับคำไทย (ไม่ไปตัดกลางวันที่หรือ SN)
    const segs = Array.from(segmenter.segment(s), (x) => x.segment);
    s = segs.reduce((acc, seg, i) => (i && /[฀-๿]$/.test(segs[i - 1]) && /^[฀-๿]/.test(seg) ? `${acc}​${seg}` : acc + seg), '');
  }
  const out: { text: string; font: string }[] = [];
  let last = 0;
  for (const m of s.matchAll(THAI_RUN)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), font: 'SarabunLA' });
    out.push({ text: m[0], font: 'SarabunTH' });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), font: 'SarabunLA' });
  return out.length ? out : [{ text: '', font: 'SarabunLA' }];
}

const cell = (v: ExportValue, extra: Record<string, unknown> = {}) => ({
  text: thai(v == null || v === '' ? '-' : String(v)),
  ...extra,
});

export async function exportPdf(r: ExportReport): Promise<void> {
  const pdfMake = await loadPdfMake();
  const cols = r.columns.map((c, i) => ({ c, i })).filter(({ c }) => c.pdfWidth != null);
  const printed = stampNow();

  const doc = {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [28, 40, 28, 34],
    info: { title: r.title, creator: 'Single-Use Sticker' },
    defaultStyle: { font: 'SarabunLA', fontSize: 9, lineHeight: 1.05 },
    header: (page: number, pages: number) => ({
      margin: [28, 16, 28, 0],
      columns: [
        { text: thai(r.hospitalName), color: '#475569', fontSize: 9 },
        { text: thai(`หน้า ${page} / ${pages}`), alignment: 'right', color: '#475569', fontSize: 9 },
      ],
    }),
    footer: () => ({
      margin: [28, 10, 28, 0],
      text: thai(`${r.title} · ส่งออกเมื่อ ${printed}`),
      color: '#94a3b8',
      fontSize: 8,
    }),
    content: [
      { text: thai(r.title), bold: true, fontSize: 16, margin: [0, 0, 0, 2] },
      { text: thai(r.filters.join('   ·   ')), color: '#334155', fontSize: 10 },
      { text: thai(r.summary), color: '#334155', fontSize: 10, margin: [0, 2, 0, 8] },
      {
        table: {
          headerRows: 1,
          widths: cols.map(({ c }) => c.pdfWidth),
          body: [
            cols.map(({ c }) => cell(c.title, { bold: true, alignment: c.align ?? 'left' })),
            ...r.rows.map((row) => cols.map(({ c, i }) => cell(row[i], { alignment: c.align ?? 'left' }))),
          ],
        },
        layout: {
          hLineWidth: (i: number, node: any) => (i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.3),
          vLineWidth: () => 0,
          hLineColor: (i: number) => (i <= 1 ? '#64748b' : '#cbd5e1'),
          fillColor: (row: number) => (row === 0 ? '#e2e8f0' : row % 2 === 0 ? '#f8fafc' : null),
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 3,
          paddingBottom: () => 3,
        },
      },
    ],
  };
  await pdfMake.createPdf(doc).download(`${r.fileName}.pdf`);
}
