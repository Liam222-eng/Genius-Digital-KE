import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, Wallet } from 'lucide-react';
import type { AnalyticsEventRecord } from '../../types/models';
import { formatKes } from '../../lib/format';

export interface TrafficSeriesPoint {
  key: string;
  label: string;
  views: number;
  uniqueVisitors: number;
}

export interface TrafficTrendChartProps {
  events: AnalyticsEventRecord[];
  startKey: string;
  endKey: string;
  isRestricted?: boolean;
  defaultGranularity?: 'daily' | 'monthly';
  onViewAnalytics?: () => void;
}

function buildDailySeries(
  events: AnalyticsEventRecord[],
  startKey: string,
  endKey: string,
): TrafficSeriesPoint[] {
  const pageViews = events.filter(
    (ev) => ev.type === 'page_view' && ev.dateKey >= startKey && ev.dateKey <= endKey,
  );

  const map = new Map<string, { views: number; visitors: Set<string> }>();
  for (const ev of pageViews) {
    let bucket = map.get(ev.dateKey);
    if (!bucket) {
      bucket = { views: 0, visitors: new Set<string>() };
      map.set(ev.dateKey, bucket);
    }
    bucket.views += 1;
    if (ev.visitorId) bucket.visitors.add(ev.visitorId);
  }

  const start = new Date(`${startKey}T12:00:00`);
  const end = new Date(`${endKey}T12:00:00`);
  const points: TrafficSeriesPoint[] = [];

  if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
    const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    if (diffDays >= 0 && diffDays <= 62) {
      const cursor = new Date(start);
      while (cursor.getTime() <= end.getTime()) {
        const y = cursor.getFullYear();
        const m = String(cursor.getMonth() + 1).padStart(2, '0');
        const d = String(cursor.getDate()).padStart(2, '0');
        const key = `${y}-${m}-${d}`;
        const bucket = map.get(key);
        points.push({
          key,
          label: cursor.toLocaleDateString('en-KE', { month: 'short', day: 'numeric' }),
          views: bucket ? bucket.views : 0,
          uniqueVisitors: bucket ? bucket.visitors.size : 0,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      return points;
    }
  }

  const sortedKeys = Array.from(map.keys()).sort();
  for (const key of sortedKeys) {
    const d = new Date(`${key}T12:00:00`);
    const bucket = map.get(key)!;
    points.push({
      key,
      label: Number.isNaN(d.getTime())
        ? key
        : d.toLocaleDateString('en-KE', { month: 'short', day: 'numeric' }),
      views: bucket.views,
      uniqueVisitors: bucket.visitors.size,
    });
  }
  return points;
}

function buildMonthlySeries(
  events: AnalyticsEventRecord[],
  startKey: string,
  endKey: string,
): TrafficSeriesPoint[] {
  const startMonth = startKey.slice(0, 7);
  const endMonth = endKey.slice(0, 7);
  const pageViews = events.filter(
    (ev) => ev.type === 'page_view' && ev.dateKey >= startKey && ev.dateKey <= endKey,
  );

  const map = new Map<string, { views: number; visitors: Set<string> }>();
  for (const ev of pageViews) {
    const monthKey = (ev.dateKey || '').slice(0, 7);
    if (!monthKey || monthKey.length !== 7) continue;
    let bucket = map.get(monthKey);
    if (!bucket) {
      bucket = { views: 0, visitors: new Set<string>() };
      map.set(monthKey, bucket);
    }
    bucket.views += 1;
    if (ev.visitorId) bucket.visitors.add(ev.visitorId);
  }

  const points: TrafficSeriesPoint[] = [];
  const startParts = startMonth.split('-').map(Number);
  const endParts = endMonth.split('-').map(Number);

  if (
    startParts.length === 2 &&
    endParts.length === 2 &&
    Number.isFinite(startParts[0]) &&
    Number.isFinite(endParts[0])
  ) {
    const cursor = new Date(startParts[0], startParts[1] - 1, 1);
    const limitDate = new Date(endParts[0], endParts[1] - 1, 1);
    let safety = 0;
    while (cursor.getTime() <= limitDate.getTime() && safety < 24) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const monthKey = `${y}-${m}`;
      const bucket = map.get(monthKey);
      points.push({
        key: monthKey,
        label: cursor.toLocaleDateString('en-KE', { month: 'short', year: '2-digit' }),
        views: bucket ? bucket.views : 0,
        uniqueVisitors: bucket ? bucket.visitors.size : 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
      safety += 1;
    }
    if (points.length > 0) return points;
  }

  for (const monthKey of Array.from(map.keys()).sort()) {
    const bucket = map.get(monthKey)!;
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, 1);
    points.push({
      key: monthKey,
      label: Number.isNaN(dt.getTime())
        ? monthKey
        : dt.toLocaleDateString('en-KE', { month: 'short', year: '2-digit' }),
      views: bucket.views,
      uniqueVisitors: bucket.visitors.size,
    });
  }
  return points;
}

export function TrafficTrendChart({
  events,
  startKey,
  endKey,
  isRestricted = false,
  defaultGranularity = 'daily',
  onViewAnalytics,
}: TrafficTrendChartProps) {
  const [granularity, setGranularity] = useState<'daily' | 'monthly'>(defaultGranularity);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    if (isRestricted) return [];
    return granularity === 'monthly'
      ? buildMonthlySeries(events, startKey, endKey)
      : buildDailySeries(events, startKey, endKey);
  }, [events, startKey, endKey, isRestricted, granularity]);

  const totalViews = useMemo(() => series.reduce((sum, pt) => sum + pt.views, 0), [series]);
  const maxVal = useMemo(() => Math.max(4, ...series.map((pt) => pt.views)), [series]);

  if (isRestricted) {
    return (
      <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-8 text-center space-y-1.5">
        <BarChart3 className="w-5 h-5 mx-auto text-[#64748B] dark:text-[#AABBC7]" />
        <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">
          Analytics restricted for your role
        </p>
        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
          Traffic trends are visible to administrators with Analytics access.
        </p>
      </div>
    );
  }

  const controls = (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-4 text-[#475569] dark:text-[#AABBC7]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#008975] dark:bg-[#00F6C5]" />
          Page Views
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#0284C7] dark:bg-[#38BDF8]" />
          Unique Visitors
        </span>
      </div>
      <div className="inline-flex rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929] p-0.5">
        {(['daily', 'monthly'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => {
              setGranularity(mode);
              setHoverIdx(null);
            }}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer ${
              granularity === mode
                ? 'gd-admin-btn-primary font-semibold'
                : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
            }`}
          >
            {mode}
          </button>
        ))}
      </div>
    </div>
  );

  if (totalViews === 0 || series.length === 0) {
    return (
      <div className="space-y-3">
        {controls}
        <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-8 text-center space-y-2">
          <BarChart3 className="w-5 h-5 mx-auto text-[#008975] dark:text-[#00F6C5]" />
          <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">
            No page view trend data recorded for this period
          </p>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
            As visitors browse public website pages, {granularity} page views and unique visitors appear here automatically.
          </p>
          {onViewAnalytics && (
            <button
              type="button"
              onClick={onViewAnalytics}
              className="mt-1 inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium gd-btn-secondary cursor-pointer"
            >
              Open Analytics Module
            </button>
          )}
        </div>
      </div>
    );
  }

  const width = 680;
  const height = 220;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (i: number) =>
    series.length === 1 ? padLeft + plotW / 2 : padLeft + (i / (series.length - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (val / maxVal) * plotH;

  const viewsLine = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.views).toFixed(1)}`)
    .join(' ');
  const visitorsLine = series
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.uniqueVisitors).toFixed(1)}`,
    )
    .join(' ');
  const areaPath =
    series.length > 1
      ? `${viewsLine} L ${getX(series.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxVal * ratio));
  const xLabelStep = Math.max(1, Math.ceil(series.length / 7));
  const activePoint = hoverIdx !== null ? series[hoverIdx] : null;

  return (
    <div className="space-y-3">
      {controls}

      <div className="flex items-center justify-end min-h-[24px]">
        {activePoint ? (
          <div className="text-[11px] font-medium text-[#091929] dark:text-[#F4F7FA] tabular-nums bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg px-2.5 py-1">
            {activePoint.label}:{' '}
            <span className="text-[#008975] dark:text-[#00F6C5] font-semibold">
              {activePoint.views} view{activePoint.views === 1 ? '' : 's'}
            </span>{' '}
            ·{' '}
            <span className="text-[#0284C7] dark:text-[#38BDF8] font-semibold">
              {activePoint.uniqueVisitors} visitor{activePoint.uniqueVisitors === 1 ? '' : 's'}
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7] tabular-nums">
            {totalViews.toLocaleString('en-KE')} total views ({granularity})
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[340px] h-[220px] select-none"
          role="img"
          aria-label={`Website ${granularity} page views and unique visitors chart`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="gdTrafficAreaLight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00BFA5" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#00BFA5" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={`${tick}-${idx}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-[#E2E8F0] dark:stroke-[#16404A]"
                  strokeDasharray={tick === 0 ? undefined : '4 4'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#64748B] dark:fill-[#AABBC7] text-[10px] tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#gdTrafficAreaLight)" />}
          <path
            d={viewsLine}
            fill="none"
            className="stroke-[#008975] dark:stroke-[#00F6C5]"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={visitorsLine}
            fill="none"
            className="stroke-[#0284C7] dark:stroke-[#38BDF8]"
            strokeWidth={2}
            strokeDasharray="5 4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {hoverIdx !== null && series[hoverIdx] && (
            <g>
              <line
                x1={getX(hoverIdx)}
                y1={padTop}
                x2={getX(hoverIdx)}
                y2={padTop + plotH}
                className="stroke-[#008975]/40 dark:stroke-[#00F6C5]/40"
                strokeWidth={1}
              />
              <circle
                cx={getX(hoverIdx)}
                cy={getY(series[hoverIdx].views)}
                r={4.5}
                className="fill-[#008975] dark:fill-[#00F6C5] stroke-white dark:stroke-[#091929]"
                strokeWidth={2}
              />
              <circle
                cx={getX(hoverIdx)}
                cy={getY(series[hoverIdx].uniqueVisitors)}
                r={4}
                className="fill-[#0284C7] dark:fill-[#38BDF8] stroke-white dark:stroke-[#091929]"
                strokeWidth={2}
              />
            </g>
          )}

          {series.map((pt, i) => {
            if (i % xLabelStep !== 0 && i !== series.length - 1) return null;
            return (
              <text
                key={pt.key}
                x={getX(i)}
                y={height - 10}
                textAnchor="middle"
                className="fill-[#64748B] dark:fill-[#AABBC7] text-[10px]"
              >
                {pt.label}
              </text>
            );
          })}

          {series.map((pt, i) => {
            const x = getX(i);
            const colW = series.length === 1 ? plotW : plotW / series.length;
            return (
              <rect
                key={`hit-${pt.key}`}
                x={Math.max(padLeft, x - colW / 2)}
                y={padTop}
                width={Math.max(8, colW)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export interface TrafficSourceEntry {
  name: string;
  count: number;
}

export interface TrafficSourcesDonutProps {
  sources: TrafficSourceEntry[];
  totalVisits: number;
  isRestricted?: boolean;
}

const SOURCE_COLORS: Array<{
  strokeClass: string;
  dotClass: string;
}> = [
  {
    strokeClass: 'stroke-[#008975] dark:stroke-[#00F6C5]',
    dotClass: 'bg-[#008975] dark:bg-[#00F6C5]',
  },
  {
    strokeClass: 'stroke-[#0284C7] dark:stroke-[#38BDF8]',
    dotClass: 'bg-[#0284C7] dark:bg-[#38BDF8]',
  },
  {
    strokeClass: 'stroke-[#00BFA5]',
    dotClass: 'bg-[#00BFA5]',
  },
  {
    strokeClass: 'stroke-[#D97706] dark:stroke-[#FBBF24]',
    dotClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
  },
  {
    strokeClass: 'stroke-[#7C3AED] dark:stroke-[#A78BFA]',
    dotClass: 'bg-[#7C3AED] dark:bg-[#A78BFA]',
  },
  {
    strokeClass: 'stroke-[#64748B] dark:stroke-[#94A3B8]',
    dotClass: 'bg-[#64748B] dark:bg-[#94A3B8]',
  },
];

function formatSourceLabel(name: string): string {
  if (name === 'Search') return 'Organic Search';
  return name;
}

function getSourceStyle(name: string, index: number) {
  const lower = name.toLowerCase();
  if (lower.includes('search') || lower.includes('organic')) return SOURCE_COLORS[0];
  if (lower.includes('direct')) return SOURCE_COLORS[1];
  if (lower.includes('social') || lower.includes('whatsapp')) return SOURCE_COLORS[2];
  if (lower.includes('referral')) return SOURCE_COLORS[3];
  if (lower.includes('campaign')) return SOURCE_COLORS[4];
  return SOURCE_COLORS[index % SOURCE_COLORS.length];
}

export function TrafficSourcesDonut({
  sources,
  totalVisits,
  isRestricted = false,
}: TrafficSourcesDonutProps) {
  if (isRestricted) {
    return (
      <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-6 text-center space-y-1.5">
        <PieChart className="w-5 h-5 mx-auto text-[#64748B] dark:text-[#AABBC7]" />
        <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Restricted</p>
        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
          Traffic sources require Analytics access.
        </p>
      </div>
    );
  }

  if (totalVisits === 0 || sources.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-6 text-center space-y-1.5">
        <PieChart className="w-5 h-5 mx-auto text-[#008975] dark:text-[#00F6C5]" />
        <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
          No traffic sources recorded yet
        </p>
        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
          Organic search, direct, social, referral, and campaign splits appear once visitors arrive.
        </p>
      </div>
    );
  }

  const size = 148;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = sources.map((entry, idx) => {
    const fraction = totalVisits > 0 ? entry.count / totalVisits : 0;
    const dash = fraction * circumference;
    const currentOffset = offset;
    offset += dash;
    return {
      ...entry,
      displayName: formatSourceLabel(entry.name),
      pct: Math.round(fraction * 100),
      dash,
      offset: currentOffset,
      style: getSourceStyle(entry.name, idx),
    };
  });

  return (
    <div className="flex flex-col sm:flex-row lg:flex-col items-center gap-5">
      <div className="relative w-[148px] h-[148px] shrink-0">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full h-full -rotate-90"
          role="img"
          aria-label="Traffic source breakdown donut chart"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-[#E2E8F0] dark:stroke-[#16404A]"
          />
          {segments.map((seg) => (
            <circle
              key={seg.name}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={strokeWidth}
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={-seg.offset}
              className={seg.style.strokeClass}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA] tabular-nums leading-none">
            {totalVisits.toLocaleString('en-KE')}
          </span>
          <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7] mt-1">Page Views</span>
        </div>
      </div>

      <ul className="w-full space-y-2">
        {segments.map((seg) => (
          <li key={seg.name} className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 min-w-0 text-[#334155] dark:text-[#AABBC7]">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.style.dotClass}`} />
              <span className="truncate">{seg.displayName}</span>
            </span>
            <span className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums shrink-0">
              {seg.count}{' '}
              <span className="font-normal text-[#64748B] dark:text-[#AABBC7]">({seg.pct}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface FinancialMixBarsProps {
  verifiedTotal: number;
  invoicedTotal: number;
  outstandingTotal: number;
  currency: string;
  isRestricted?: boolean;
}

function formatShortMoney(amount: number, currency: string): string {
  if (currency === 'KES') return formatKes(amount);
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${currency} ${safe.toLocaleString('en-KE')}`;
}

export function FinancialMixBars({
  verifiedTotal,
  invoicedTotal,
  outstandingTotal,
  currency,
  isRestricted = false,
}: FinancialMixBarsProps) {
  if (isRestricted) {
    return (
      <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-4 text-center text-xs text-[#64748B] dark:text-[#AABBC7] flex items-center justify-center gap-2">
        <Wallet className="w-4 h-4" />
        Financial comparison requires Invoices &amp; Payments access.
      </div>
    );
  }

  const maxVal = Math.max(1, verifiedTotal, invoicedTotal, outstandingTotal);
  const rows = [
    {
      label: 'Verified Payments',
      amount: verifiedTotal,
      barClass: 'bg-[#008975] dark:bg-[#00F6C5]',
      textClass: 'text-[#008975] dark:text-[#00F6C5]',
    },
    {
      label: 'Invoiced Amount',
      amount: invoicedTotal,
      barClass: 'bg-[#0284C7] dark:bg-[#38BDF8]',
      textClass: 'text-[#091929] dark:text-[#F4F7FA]',
    },
    {
      label: 'Outstanding Balance',
      amount: outstandingTotal,
      barClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
      textClass: 'text-[#B45309] dark:text-amber-200',
    },
  ];

  return (
    <div className="space-y-3">
      {rows.map((row) => {
        const pct = row.amount > 0 ? Math.max(4, Math.round((row.amount / maxVal) * 100)) : 0;
        return (
          <div key={row.label} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#475569] dark:text-[#AABBC7]">{row.label}</span>
              <span className={`font-semibold tabular-nums ${row.textClass}`}>
                {formatShortMoney(row.amount, currency)}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#E2E8F0] dark:bg-[#091929] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface PipelineBarItem {
  label: string;
  count: number;
  sub: string;
  barClass: string;
  restricted?: boolean;
  tab: string;
}

export interface BusinessPipelineBarsProps {
  items: PipelineBarItem[];
  onSelectTab: (tab: string) => void;
}

export function BusinessPipelineBars({ items, onSelectTab }: BusinessPipelineBarsProps) {
  const maxCount = Math.max(1, ...items.filter((i) => !i.restricted).map((i) => i.count));

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct =
          !item.restricted && item.count > 0
            ? Math.max(6, Math.round((item.count / maxCount) * 100))
            : 0;
        return (
          <button
            key={item.label}
            type="button"
            disabled={item.restricted}
            onClick={() => onSelectTab(item.tab)}
            className="w-full text-left group space-y-1.5 rounded-xl p-2 -mx-2 hover:bg-[#F4F7FA] dark:hover:bg-[#16404A]/35 transition-colors cursor-pointer disabled:cursor-default disabled:hover:bg-transparent"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#091929] dark:text-[#F4F7FA] group-hover:text-[#008975] dark:group-hover:text-[#00F6C5] transition-colors">
                {item.label}
              </span>
              <span className="tabular-nums text-[#091929] dark:text-[#F4F7FA] font-semibold">
                {item.restricted ? (
                  <span className="font-normal text-[#64748B] dark:text-[#AABBC7]">Restricted</span>
                ) : (
                  <>
                    {item.count}{' '}
                    <span className="font-normal text-[#64748B] dark:text-[#AABBC7]">
                      · {item.sub}
                    </span>
                  </>
                )}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#E2E8F0] dark:bg-[#091929] overflow-hidden">
              {!item.restricted && (
                <div
                  className={`h-full rounded-full transition-all duration-300 ${item.barClass}`}
                  style={{ width: `${pct}%` }}
                />
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
