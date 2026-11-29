'use client';

import {
  AppstoreOutlined,
  CheckCircleOutlined,
  DownloadOutlined,
  ExclamationCircleOutlined,
  FilterOutlined,
  PlusCircleOutlined,
  SearchOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { Button, Card, Col, Empty, Flex, Input, Row, Segmented, Select, Statistic, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useMemo, useState } from 'react';
import CsvImport from '@/components/CsvImport';
import ExportUnitsModal from '@/components/ExportUnitsModal';
import { PeriodPicker, rangeOf, type Period } from '@/components/PeriodPicker';
import RegisterUnitModal from '@/components/RegisterUnitModal';
import UnitTable from '@/components/UnitTable';
import { dayjs } from '@/lib/date';
import { periodDateOf, type UnitStatusFilter } from '@/lib/export-units';
import { useStore, type UnitInfo } from '@/lib/store';

const { Text } = Typography;
const STATUS_VALUES: UnitStatusFilter[] = ['all', 'usable', 'last', 'disposed'];

/** ชิ้นนี้อยู่ในแท็บสถานะนี้ไหม */
const matchStatus = (i: UnitInfo, f: UnitStatusFilter) =>
  f === 'all' || (f === 'usable' ? i.status === 'new' || i.status === 'active' : i.status === f);

export default function UnitsPage() {
  return (
    <Suspense>
      <UnitsView />
    </Suspense>
  );
}

function UnitsView() {
  const { units, items, getUnitInfo } = useStore();
  const params = useSearchParams();
  // เปิดจากหน้ารายการอุปกรณ์ด้วย ?item=<id>&status=<usable|last|disposed|all>
  const [status, setStatus] = useState<UnitStatusFilter>(() => {
    const s = params.get('status') as UnitStatusFilter | null;
    return s && STATUS_VALUES.includes(s) ? s : 'usable';
  });
  const [itemFilter, setItemFilter] = useState<number | undefined>(() => {
    const id = Number(params.get('item'));
    return id > 0 ? id : undefined;
  });
  const [q, setQ] = useState('');
  const [register, setRegister] = useState(false);
  // ช่วงเวลา — ค่าเริ่มต้น "ทั้งหมด" (เห็นทุกชิ้นเหมือนเดิม)
  const [period, setPeriod] = useState<Period>('all');
  const [ref, setRef] = useState<Dayjs>(() => dayjs());
  const [exportOpen, setExportOpen] = useState(false);

  const range = rangeOf(period, ref);
  const all = useMemo(() => units.map(getUnitInfo), [units, getUnitInfo]);

  /** อยู่ในช่วงเวลาที่เลือกไหม (แท็บทำลายแล้ว = วันที่ทำลาย · แท็บอื่น = วันลงทะเบียน) */
  const [start, end] = [range?.start, range?.end];
  const inRange = useCallback(
    (i: UnitInfo, f: UnitStatusFilter) => {
      if (!start || !end) return true;
      const d = periodDateOf(i, f);
      return !!d && d >= start && d <= end;
    },
    [start, end],
  );

  const counts = useMemo(() => {
    // นับตามรายการและช่วงเวลาที่เลือก ให้ตัวเลขบนการ์ดตรงกับตารางของแท็บนั้น
    const c: Record<'usable' | 'last' | 'disposed' | 'all', number> = { usable: 0, last: 0, disposed: 0, all: 0 };
    all.forEach((i) => {
      if (itemFilter && i.unit.itemId !== itemFilter) return;
      (['usable', 'last', 'disposed', 'all'] as const).forEach((f) => matchStatus(i, f) && inRange(i, f) && c[f]++);
    });
    return c;
  }, [all, itemFilter, inRange]);

  /** รายการของสถานะหนึ่ง ตามช่วงเวลา + รายการอุปกรณ์ + คำค้น (ใช้ทั้งตารางและหน้าต่างส่งออก) */
  const rowsOf = useCallback(
    (f: UnitStatusFilter) => {
      const kw = q.trim().toLowerCase();
      return all
        .filter((i) => {
          if (!matchStatus(i, f)) return false;
          if (itemFilter && i.unit.itemId !== itemFilter) return false;
          if (!inRange(i, f)) return false;
          if (kw && !i.unit.sn.toLowerCase().includes(kw)) return false;
          return true;
        })
        .reverse();
    },
    [all, itemFilter, q, inRange],
  );
  const rows = useMemo(() => rowsOf(status), [rowsOf, status]);

  const statCard = (title: string, value: number, icon: React.ReactNode, filter: UnitStatusFilter, color: string) => (
    <Card
      hoverable
      onClick={() => setStatus(filter)}
      style={{ borderColor: status === filter ? color : undefined }}
    >
      <Statistic title={title} value={value} suffix="ชิ้น" prefix={<span style={{ color }}>{icon}</span>} />
    </Card>
  );

  return (
    <Flex vertical gap={20}>
      {/* ช่วงเวลา + ส่งออก */}
      <Card>
        <Flex wrap gap={12} align="center" justify="space-between">
          <Flex wrap gap={12} align="center">
            <FilterOutlined style={{ color: '#64748b' }} />
            <PeriodPicker period={period} value={ref} onChange={(p, r) => (setPeriod(p), setRef(r))} />
          </Flex>
          <Button icon={<DownloadOutlined />} onClick={() => setExportOpen(true)}>
            ส่งออก Excel / PDF
          </Button>
        </Flex>
        {range && (
          <Text type="secondary" style={{ display: 'block', marginTop: 10 }}>
            ช่วงเวลา: {range.label} · ทำลายแล้ว นับจากวันที่ทำลาย · พร้อมใช้ / รอทำลาย / ทั้งหมด นับจากวันลงทะเบียน
          </Text>
        )}
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}>
          {statCard('พร้อมใช้งาน', counts.usable, <CheckCircleOutlined />, 'usable', '#16a34a')}
        </Col>
        <Col xs={12} lg={6}>
          {statCard('ครบรอบ — รอทำลาย', counts.last, <ExclamationCircleOutlined />, 'last', '#ef4444')}
        </Col>
        <Col xs={12} lg={6}>
          {statCard('ทำลายแล้ว', counts.disposed, <StopOutlined />, 'disposed', '#64748b')}
        </Col>
        <Col xs={12} lg={6}>
          {statCard('ทั้งหมด', counts.all, <AppstoreOutlined />, 'all', '#2563eb')}
        </Col>
      </Row>

      <Card
        title="อุปกรณ์รายชิ้น"
        extra={
          <Flex gap={8} wrap>
            <CsvImport kind="units" />
            <Button type="primary" icon={<PlusCircleOutlined />} onClick={() => setRegister(true)}>
              ลงทะเบียนอุปกรณ์
            </Button>
          </Flex>
        }
      >
        <Flex wrap gap={8} style={{ marginBottom: 16 }}>
          <Segmented<UnitStatusFilter>
            value={status}
            onChange={setStatus}
            options={[
              { value: 'usable', label: 'พร้อมใช้' },
              { value: 'last', label: 'รอทำลาย' },
              { value: 'disposed', label: 'ทำลายแล้ว' },
              { value: 'all', label: 'ทั้งหมด' },
            ]}
          />
          <Select
            allowClear
            placeholder="ทุกรายการ"
            style={{ width: 200 }}
            value={itemFilter}
            onChange={setItemFilter}
            options={items.map((i) => ({ value: i.id, label: i.name }))}
          />
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="ค้นหา SN"
            style={{ width: 200 }}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </Flex>
        <UnitTable
          // ทำลายหลายชิ้นพร้อมกัน — เปิดเฉพาะแท็บรอทำลาย
          selectable={status === 'last'}
          rows={rows}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} ชิ้น` }}
          emptyText={
            <Empty description={range ? 'ไม่มีอุปกรณ์ในกลุ่มนี้ในช่วงเวลาที่เลือก' : 'ไม่มีอุปกรณ์ในกลุ่มนี้'}>
              <Button type="primary" icon={<PlusCircleOutlined />} onClick={() => setRegister(true)}>
                ลงทะเบียนอุปกรณ์
              </Button>
            </Empty>
          }
        />
      </Card>

      <RegisterUnitModal open={register} onClose={() => setRegister(false)} defaultItemId={itemFilter} />
      <ExportUnitsModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        defaultStatus={status}
        rowsOf={rowsOf}
        period={period}
        periodRef={ref}
        range={range}
        onPeriodChange={(p, r) => (setPeriod(p), setRef(r))}
        itemName={items.find((i) => i.id === itemFilter)?.name}
        q={q}
      />
    </Flex>
  );
}
