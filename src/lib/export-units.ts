'use client';

import type { PeriodRange } from '@/components/PeriodPicker';
import { thaiDate, thaiDateTime, todayISO } from '@/lib/date';
import type { ExportColumn, ExportReport } from '@/lib/export-doc';
import type { UnitInfo } from '@/lib/store';
import { DISPOSE_REASON_LABEL, type UnitStatus } from '@/lib/types';
import { STATUS_META } from '@/lib/units';

/** แท็บสถานะในหน้าอุปกรณ์รายชิ้น */
export type UnitStatusFilter = 'all' | 'usable' | UnitStatus;

export const UNIT_FILTER_LABEL: Record<UnitStatusFilter, string> = {
  usable: 'พร้อมใช้',
  new: 'ชิ้นใหม่',
  active: 'ใช้งานได้',
  last: 'รอทำลาย',
  disposed: 'ทำลายแล้ว',
  all: 'ทั้งหมด',
};

/**
 * วันที่ที่ใช้กรองช่วงเวลา: แท็บ "ทำลายแล้ว" ใช้วันที่ทำลาย · แท็บอื่นใช้วันลงทะเบียน
 * (ตกลงกับหน้างาน — ดูว่าเดือนนี้ทำลายอะไรไปบ้าง / ลงทะเบียนอะไรเข้ามาบ้าง)
 */
export const periodDateOf = (i: UnitInfo, filter: UnitStatusFilter): string | undefined =>
  (filter === 'disposed' ? i.unit.disposedAt : i.unit.registeredAt)?.slice(0, 10);

export const periodBasisLabel = (filter: UnitStatusFilter) => (filter === 'disposed' ? 'นับจากวันที่ทำลาย' : 'นับจากวันลงทะเบียน');

const COLUMNS: ExportColumn[] = [
  { title: 'ลำดับ', xlsxWidth: 7, pdfWidth: 22, align: 'center' },
  { title: 'SN', xlsxWidth: 18, pdfWidth: 66 },
  { title: 'อุปกรณ์', xlsxWidth: 34, pdfWidth: '*' },
  { title: 'ใช้ไป/สูงสุด', pdfWidth: 36, align: 'center' },
  { title: 'ใช้ไป (รอบ)', xlsxWidth: 11, align: 'center' },
  { title: 'รอบสูงสุด', xlsxWidth: 10, align: 'center' },
  { title: 'คงเหลือ (รอบ)', xlsxWidth: 12, align: 'center' },
  { title: 'สถานะ', xlsxWidth: 20, pdfWidth: 74 },
  { title: 'วันลงทะเบียน', xlsxWidth: 13, pdfWidth: 50 },
  { title: 'Sterilize ล่าสุด', xlsxWidth: 17, pdfWidth: 76 },
  { title: 'หมดอายุ', xlsxWidth: 18, pdfWidth: 50 },
  { title: 'วันที่ทำลาย', xlsxWidth: 13, pdfWidth: 50 },
  { title: 'เหตุผลที่ทำลาย', xlsxWidth: 18, pdfWidth: 60 },
  { title: 'หมายเหตุ', xlsxWidth: 32, pdfWidth: 80 },
];

export function unitReport(
  rows: UnitInfo[],
  opts: { filter: UnitStatusFilter; range: PeriodRange | null; itemName?: string; q?: string; hospitalName: string },
): ExportReport {
  const today = todayISO();
  const label = UNIT_FILTER_LABEL[opts.filter];
  const filters = [
    `สถานะ: ${label}`,
    `ช่วงเวลา: ${opts.range ? `${opts.range.label} (${periodBasisLabel(opts.filter)})` : 'ทั้งหมด'}`,
    `อุปกรณ์: ${opts.itemName ?? 'ทุกรายการ'}`,
    ...(opts.q?.trim() ? [`ค้นหา SN: ${opts.q.trim()}`] : []),
  ];
  return {
    title: 'รายงานอุปกรณ์รายชิ้น (SN)',
    hospitalName: opts.hospitalName,
    filters,
    summary: `รวม ${rows.length.toLocaleString('th-TH')} ชิ้น`,
    columns: COLUMNS,
    fileName: `อุปกรณ์รายชิ้น-${label}-${today}`,
    rows: rows.map((r, idx) => {
      const u = r.unit;
      const expired = !!r.lastLog && r.lastLog.exp < today && r.status !== 'disposed';
      const note = [
        u.replacesSn && `ทดแทน ${u.replacesSn}`,
        u.disposeNote,
        !r.item && 'รายการอุปกรณ์ถูกลบ',
      ]
        .filter(Boolean)
        .join(' · ');
      return [
        idx + 1,
        u.sn,
        r.item?.name ?? '-',
        `${r.used}/${u.maxRound}`,
        r.used,
        u.maxRound,
        Math.max(u.maxRound - r.used, 0),
        STATUS_META[r.status].label,
        thaiDate(u.registeredAt.slice(0, 10)),
        r.lastLog ? thaiDateTime(r.lastLog.time) : '',
        r.lastLog ? `${thaiDate(r.lastLog.exp)}${expired ? ' (เลยกำหนด)' : ''}` : '',
        u.disposedAt ? thaiDate(u.disposedAt.slice(0, 10)) : '',
        u.disposeReason ? DISPOSE_REASON_LABEL[u.disposeReason] : '',
        note,
      ];
    }),
  };
}
