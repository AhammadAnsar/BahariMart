import { useId, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type {
  BangladeshMapDivision,
  ChartGranularity,
  DivisionRevenueRow,
  TimeSeriesBucket,
} from '../../shared/adminAnalytics';
import {
  BANGLADESH_DIVISION_PATHS,
  BANGLADESH_MAP_VIEWBOX,
  DHAKA_CAPITAL_MARKER,
} from './bangladeshDivisionPaths';

function formatCompactBdt(val: number): string {
  if (val >= 1_000_000) {
    const n = val / 1_000_000;
    return `৳${Number.isInteger(n) ? n : n.toFixed(1)}M`;
  }
  if (val >= 1_000) {
    const n = val / 1_000;
    return `৳${Number.isInteger(n) ? n : n.toFixed(1)}k`;
  }
  return `৳${Math.round(val)}`;
}

/** Crisp mini-bar + baseline sparkline that handles zero-activity periods cleanly without fake curves. */
export function KpiTrendSparkline({
  series,
  accentColor,
  label,
}: {
  series: number[];
  accentColor: string;
  label: string;
}) {
  const width = 200;
  const height = 40;
  const maxVal = Math.max(0, ...series);
  const count = Math.max(1, series.length);
  const slotW = width / count;
  const barW = Math.max(3, Math.min(8, slotW * 0.52));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-[40px] block overflow-visible"
      role="img"
      aria-label={label}
    >
      {/* Subtle zero baseline */}
      <line
        x1={0}
        y1={height - 1}
        x2={width}
        y2={height - 1}
        stroke="#E2E8F0"
        strokeWidth={1}
      />

      {series.map((val, idx) => {
        const x = idx * slotW + (slotW - barW) / 2;
        if (maxVal === 0 || val <= 0) {
          return (
            <rect
              key={idx}
              x={x}
              y={height - 4}
              width={barW}
              height={3}
              rx={1.5}
              fill="#E2E8F0"
            />
          );
        }
        const barH = Math.max(5, Math.round((val / maxVal) * (height - 4)));
        const isLatest = idx === series.length - 1;
        return (
          <rect
            key={idx}
            x={x}
            y={height - barH - 1}
            width={barW}
            height={barH}
            rx={1.5}
            fill={accentColor}
            fillOpacity={isLatest ? 1 : 0.72}
          />
        );
      })}
    </svg>
  );
}

/**
 * Primary interactive Revenue & Order Performance chart.
 * Strictly renders real calendar buckets (Daily / Weekly / Monthly) with real Y-axis ticks,
 * responsive bars, hover crosshair & tooltip, and an honest empty state when 0 data exists.
 */
export function RevenueOrdersChart({
  data,
  metricMode,
  granularity,
}: {
  data: TimeSeriesBucket[];
  metricMode: 'revenue' | 'orders';
  granularity: ChartGranularity;
}) {
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 680;
  const height = 256;
  const padLeft = 56;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = data.map((d) => (metricMode === 'revenue' ? d.revenueBdt : d.orders));
  const rawMax = Math.max(0, ...values);
  const hasAnyData = rawMax > 0;

  // Compute clean 4-step human-readable Y-axis ceiling so every gridline tick is an exact round number
  const niceMax = (() => {
    if (!hasAnyData) return metricMode === 'revenue' ? 1000 : 4;
    if (metricMode === 'orders') {
      return Math.max(4, Math.ceil(rawMax / 4) * 4);
    }
    const rawStep = (rawMax * 1.12) / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))));
    const norm = rawStep / mag;
    const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return niceNorm * mag * 4;
  })();

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const value = Math.round(niceMax * ratio);
    const y = padTop + plotH - ratio * plotH;
    return {
      value,
      y,
      label: metricMode === 'revenue' ? formatCompactBdt(value) : String(value),
    };
  });

  const count = Math.max(1, data.length);
  const slotW = plotW / count;
  const barW = Math.max(8, Math.min(34, slotW * 0.52));

  // Label thinning when daily series has 14–30 buckets
  const labelEvery = data.length > 20 ? 5 : data.length > 10 ? 2 : 1;

  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;
  const activeCenterX = hoveredIdx !== null ? padLeft + hoveredIdx * slotW + slotW / 2 : null;

  return (
    <div className="relative w-full select-none" data-testid="revenue-orders-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[236px] sm:h-[256px] block"
        role="img"
        aria-label={`${metricMode === 'revenue' ? 'Revenue' : 'Orders'} ${granularity} bar chart`}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.82" />
          </linearGradient>
        </defs>

        {/* Horizontal Y-axis gridlines and tabular labels */}
        {yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              stroke={tick.value === 0 ? '#CBD5E1' : '#EEF2F7'}
              strokeWidth={1}
              strokeDasharray={tick.value === 0 ? undefined : '3 3'}
            />
            <text
              x={padLeft - 8}
              y={tick.y + 3.5}
              textAnchor="end"
              fontSize={10}
              fill="#64748B"
              className="font-mono-tabular"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* Hover column highlight */}
        {hoveredIdx !== null && (
          <rect
            x={padLeft + hoveredIdx * slotW}
            y={padTop}
            width={slotW}
            height={plotH}
            fill="#EFF6FF"
            fillOpacity={0.65}
            rx={3}
          />
        )}

        {/* Bars */}
        {data.map((bucket, idx) => {
          const val = metricMode === 'revenue' ? bucket.revenueBdt : bucket.orders;
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const isHovered = hoveredIdx === idx;
          const barH = val > 0 ? Math.max(6, (val / niceMax) * plotH) : 3;
          const y = padTop + plotH - barH;
          return (
            <g key={bucket.key}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={3}
                fill={val > 0 ? (isHovered ? '#1D4ED8' : `url(#${gradId})`) : '#E2E8F0'}
                className="transition-colors duration-150"
              />
            </g>
          );
        })}

        {/* X-Axis Calendar Labels */}
        {data.map((bucket, idx) => {
          const showLabel = idx % labelEvery === 0 || idx === data.length - 1;
          if (!showLabel) return null;
          const cx = padLeft + idx * slotW + slotW / 2;
          const isHovered = hoveredIdx === idx;
          return (
            <text
              key={`lbl-${bucket.key}`}
              x={cx}
              y={height - 10}
              textAnchor="middle"
              fontSize={10}
              fill={isHovered ? '#0F172A' : '#64748B'}
              fontWeight={isHovered ? 600 : 500}
              className="font-mono-tabular"
            >
              {bucket.label}
            </text>
          );
        })}

        {/* Invisible interactive scrub columns */}
        {data.map((bucket, idx) => (
          <rect
            key={`hit-${bucket.key}`}
            x={padLeft + idx * slotW}
            y={padTop}
            width={slotW}
            height={plotH + padBottom}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHoveredIdx(idx)}
            onClick={() => setHoveredIdx(idx)}
          />
        ))}
      </svg>

      {!hasAnyData && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-5">
          <div className="bg-white/92 border border-[#E6EAF2] rounded-md px-4 py-2 text-center shadow-sm">
            <p className="text-xs font-medium text-[#334155]">
              No orders recorded in this timeframe yet
            </p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              Place a new order to see live revenue and volume plotted immediately.
            </p>
          </div>
        </div>
      )}

      {activePoint && activeCenterX !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 rounded-md bg-[#0F172A] px-3 py-2 text-[11px] text-white shadow-md min-w-[164px]"
          style={{
            left: `clamp(60px, calc(${(activeCenterX / width) * 100}% - 82px), calc(100% - 176px))`,
          }}
        >
          <p className="font-semibold text-[#F8FAFC] border-b border-white/10 pb-1 mb-1">
            {activePoint.fullLabel}
          </p>
          <div className="space-y-0.5 font-mono-tabular">
            <div className="flex justify-between gap-3">
              <span className="text-[#94A3B8]">Revenue</span>
              <span className="font-semibold text-white">
                ৳{activePoint.revenueBdt.toLocaleString('en-US')}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#94A3B8]">Orders</span>
              <span className="text-[#93C5FD]">
                {activePoint.orders} ({activePoint.itemsQty} qty)
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#94A3B8]">Net Payout</span>
              <span className="text-[#6EE7B7]">
                ৳{activePoint.netPayoutBdt.toLocaleString('en-US')}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Geographically accurate 8-Division Choropleth Map of Bangladesh.
 * Baseline divisions render in crisp cartographic slate-blue (#829AB1) with white borders
 * and the Dhaka capital marker (#EC1E79); active divisions deepen smoothly in proportion
 * to real regional order revenue.
 */
function getDivisionFill(intensity: number, isActive: boolean, isDimmed: boolean): string {
  if (isActive) return '#1E40AF';
  if (isDimmed) return '#CBD5E1';
  if (intensity <= 0) return '#829AB1';
  if (intensity >= 0.8) return '#2563EB';
  if (intensity >= 0.45) return '#3B82F6';
  return '#5B84B1';
}

export function BangladeshRevenueMap({
  rows,
  selectedDivision,
  onSelectDivision,
}: {
  rows: DivisionRevenueRow[];
  selectedDivision: BangladeshMapDivision | null;
  onSelectDivision: (division: BangladeshMapDivision | null) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [hoveredDiv, setHoveredDiv] = useState<BangladeshMapDivision | null>(null);

  const lookup = new Map<BangladeshMapDivision, DivisionRevenueRow>(
    rows.map((r) => [r.division, r])
  );
  const activeDiv = hoveredDiv ?? selectedDivision;
  const activeStats = activeDiv ? lookup.get(activeDiv) ?? null : null;

  return (
    <div className="relative h-[304px] w-full overflow-hidden rounded-md bg-white border border-[#EEF2F7]">
      <div className="absolute left-2.5 top-2.5 z-10 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(2))))}
          aria-label="Zoom in Bangladesh map"
          className="h-7 w-7 rounded border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#334155] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(2))))}
          aria-label="Zoom out Bangladesh map"
          className="h-7 w-7 rounded border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#334155] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        {zoom > 1 && (
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Reset map zoom"
            className="h-7 w-7 rounded border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#334155] flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {activeStats && (
        <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 rounded-md bg-[#0F172A]/95 px-3 py-2 text-[11.5px] text-white shadow-sm">
          <p className="font-semibold tracking-tight">{activeStats.division} Division</p>
          <p className="font-mono-tabular text-[#BFDBFE] mt-0.5">
            {activeStats.orders.toLocaleString('en-US')} order{activeStats.orders === 1 ? '' : 's'} ·{' '}
            {activeStats.sharePct}% · ৳{activeStats.earningsBdt.toLocaleString('en-US')}
          </p>
        </div>
      )}

      <div className="h-full w-full flex items-center justify-center p-2">
        <svg
          viewBox={BANGLADESH_MAP_VIEWBOX}
          className="h-full max-h-[286px] w-auto transition-transform duration-200 ease-out"
          style={{ transform: `scale(${zoom})` }}
          role="img"
          aria-label="Bangladesh 8-Division Live Sales Map"
        >
          {BANGLADESH_DIVISION_PATHS.map((shape) => {
            const stats = lookup.get(shape.division);
            const isSelected = selectedDivision === shape.division;
            const isHovered = hoveredDiv === shape.division;
            const isDimmed = Boolean(selectedDivision && !isSelected && !isHovered);
            const fill = getDivisionFill(stats?.intensity ?? 0, isSelected || isHovered, isDimmed);
            return (
              <path
                key={shape.division}
                d={shape.path}
                fill={fill}
                fillRule="evenodd"
                stroke="#FFFFFF"
                strokeWidth={0.9}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                role="button"
                tabIndex={0}
                aria-label={`${shape.division} Division: ${stats?.orders ?? 0} orders, ৳${(stats?.earningsBdt ?? 0).toLocaleString('en-US')}`}
                className="cursor-pointer outline-none transition-colors duration-150 focus-visible:stroke-[#0F172A]"
                onMouseEnter={() => setHoveredDiv(shape.division)}
                onMouseLeave={() => setHoveredDiv(null)}
                onFocus={() => setHoveredDiv(shape.division)}
                onBlur={() => setHoveredDiv(null)}
                onClick={() => onSelectDivision(isSelected ? null : shape.division)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDivision(isSelected ? null : shape.division);
                  }
                }}
              />
            );
          })}

          {/* Dhaka Capital City Marker matching reference cartography */}
          <rect
            x={DHAKA_CAPITAL_MARKER.x}
            y={DHAKA_CAPITAL_MARKER.y}
            width={DHAKA_CAPITAL_MARKER.width}
            height={DHAKA_CAPITAL_MARKER.height}
            fill="#EC1E79"
            stroke="#FFFFFF"
            strokeWidth={2.5}
            className="pointer-events-none"
          />
        </svg>
      </div>

      {/* Quiet bottom-left cartographic scale & capital key */}
      <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 flex items-center gap-3 text-[10.5px] text-[#64748B]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-[#EC1E79] border border-white shadow-xs" />
          Dhaka
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2.5 rounded-[1px] bg-[#829AB1]" />
          <span className="inline-block h-2 w-2.5 rounded-[1px] bg-[#5B84B1]" />
          <span className="inline-block h-2 w-2.5 rounded-[1px] bg-[#3B82F6]" />
          <span className="inline-block h-2 w-2.5 rounded-[1px] bg-[#2563EB]" />
          <span className="ml-0.5">Sales</span>
        </span>
      </div>
    </div>
  );
}
