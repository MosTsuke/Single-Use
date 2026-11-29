'use client';

import { DownloadOutlined, FileExcelOutlined, FilePdfOutlined } from '@ant-design/icons';
import { Alert, App, Button, Flex, Modal, Segmented, Space, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { PeriodPicker, type Period, type PeriodRange } from '@/components/PeriodPicker';
import { useBrand } from '@/lib/brand-context';
import { exportExcel, exportPdf } from '@/lib/export-doc';
import { periodBasisLabel, UNIT_FILTER_LABEL, unitReport, type UnitStatusFilter } from '@/lib/export-units';
import type { UnitInfo } from '@/lib/store';

const { Text } = Typography;
const CHOICES: UnitStatusFilter[] = ['usable', 'last', 'disposed', 'all'];

interface Props {
  open: boolean;
  onClose: () => void;
  /** แท็บที่เปิดอยู่ในหน้า — ใช้เป็นค่าเริ่มต้น */
  defaultStatus: UnitStatusFilter;
  /** รายการของแต่ละสถานะ ตามช่วงเวลา + ตัวกรองในตาราง */
  rowsOf: (status: UnitStatusFilter) => UnitInfo[];
  /** ช่วงเวลา — ค่าเดียวกับตัวเลือกด้านบนของหน้า */
  period: Period;
  periodRef: Dayjs;
  range: PeriodRange | null;
  onPeriodChange: (period: Period, ref: Dayjs) => void;
  itemName?: string;
  q?: string;
}

/** เลือกสถานะ + ช่วงเวลา แล้วส่งออกเป็น Excel / PDF */
export default function ExportUnitsModal({ open, onClose, defaultStatus, rowsOf, period, periodRef, range, onPeriodChange, itemName, q }: Props) {
  const { brand } = useBrand();
  const { message } = App.useApp();
  const [status, setStatus] = useState<UnitStatusFilter>(defaultStatus);
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);

  useEffect(() => {
    if (open) setStatus(CHOICES.includes(defaultStatus) ? defaultStatus : 'all');
  }, [open, defaultStatus]);

  const rows = rowsOf(status);
  const keyword = q?.trim();

  const run = async (kind: 'xlsx' | 'pdf') => {
    setBusy(kind);
    try {
      const report = unitReport(rows, { filter: status, range, itemName, q: keyword, hospitalName: brand.hospitalName });
      await (kind === 'xlsx' ? exportExcel(report) : exportPdf(report));
      message.success(`ส่งออก ${UNIT_FILTER_LABEL[status]} ${rows.length.toLocaleString('th-TH')} ชิ้นแล้ว`);
      onClose();
    } catch (e) {
      console.error(e);
      message.error('ส่งออกไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={busy ? undefined : onClose}
      title={
        <Space>
          <DownloadOutlined style={{ color: '#2563eb' }} />
          ส่งออกรายชื่ออุปกรณ์รายชิ้น
        </Space>
      }
      width={620}
      footer={
        <Flex justify="space-between" align="center" wrap gap={8}>
          <Text type="secondary">{rows.length.toLocaleString('th-TH')} ชิ้น</Text>
          <Space>
            <Button onClick={onClose} disabled={!!busy}>
              ยกเลิก
            </Button>
            <Button
              icon={<FileExcelOutlined />}
              disabled={!rows.length || (!!busy && busy !== 'xlsx')}
              loading={busy === 'xlsx'}
              onClick={() => run('xlsx')}
              style={{ color: rows.length ? '#15803d' : undefined }}
            >
              Excel (.xlsx)
            </Button>
            <Button
              icon={<FilePdfOutlined />}
              disabled={!rows.length || (!!busy && busy !== 'pdf')}
              loading={busy === 'pdf'}
              onClick={() => run('pdf')}
              style={{ color: rows.length ? '#b91c1c' : undefined }}
            >
              PDF
            </Button>
          </Space>
        </Flex>
      }
    >
      <Text strong style={{ display: 'block', marginBottom: 6 }}>
        สถานะที่ต้องการ
      </Text>
      <Segmented<UnitStatusFilter>
        block
        value={status}
        onChange={setStatus}
        options={CHOICES.map((s) => ({
          value: s,
          label: (
            <span style={{ whiteSpace: 'nowrap' }}>
              {UNIT_FILTER_LABEL[s]} <Text type="secondary">({rowsOf(s).length.toLocaleString('th-TH')})</Text>
            </span>
          ),
        }))}
      />

      <Text strong style={{ display: 'block', margin: '16px 0 6px' }}>
        ช่วงเวลา
      </Text>
      <Flex wrap gap={8} align="center">
        <PeriodPicker period={period} value={periodRef} onChange={onPeriodChange} />
      </Flex>
      <Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 13 }}>
        {range ? `${range.label} · ${periodBasisLabel(status)}` : 'ทุกช่วงเวลา'}
      </Text>

      {(itemName || keyword) && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 16 }}
          title={[itemName && `เฉพาะ ${itemName}`, keyword && `SN ที่มีคำว่า "${keyword}"`].filter(Boolean).join(' · ')}
          description="ใช้ตัวกรองเดียวกับตาราง — ถ้าต้องการทั้งหมด ให้ล้างตัวกรองในตารางก่อน"
        />
      )}
    </Modal>
  );
}
