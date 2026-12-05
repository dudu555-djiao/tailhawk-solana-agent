import React, { useState } from 'react';
import { formatPrice, formatUsd } from '../core/quantEngine';
import type { OhlcvCandle } from '../core/types';

export const SparklineSvg: React.FC<{
  data: number[];
  positive?: boolean;
  width?: number;
  height?: number;
}> = ({ data, positive = true, width = 112, height = 34 }) => {
  if (!data || data.length < 2) {
    return <div className="h-[34px] w-[112px] rounded bg-slate-900/60" />;
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pad = 2;

  const points = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const stroke = positive ? '#10b981' : '#f43f5e';
  const fillId = `spark-${positive ? 'pos' : 'neg'}-${data.length}-${Math.round(min * 100)}`;
  const areaPoints = `${pad},${height} ${points.join(' ')} ${width - pad},${height}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#${fillId})`} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
};

export const RiskGauge: React.FC<{
  score: number;
  label: string;
  invertColors?: boolean;
}> = ({ score, label, invertColors = false }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 32;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  let color = '#10b981';
  if (!invertColors) {
    if (clamped >= 68) color = '#f43f5e';
    else if (clamped >= 45) color = '#f59e0b';
  } else {
    if (clamped < 40) color = '#f43f5e';
    else if (clamped < 65) color = '#f59e0b';
  }

  return (
    <div className="flex flex-col items-center">
      <svg width="84" height="52" viewBox="0 0 84 52">
        <path
          d="M 10 46 A 32 32 0 0 1 74 46"
          fill="none"
          stroke="rgba(148,163,184,0.18)"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M 10 46 A 32 32 0 0 1 74 46"
          fill="none"
          stroke={color}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
        <text
          x="42"
          y="42"
          textAnchor="middle"
          className="fill-slate-100 font-mono text-[15px] font-bold"
        >
          {clamped}
        </text>
      </svg>
      <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
        {label}
      </span>
    </div>
  );
};

export const OhlcvCandleChart: React.FC<{
  candles: OhlcvCandle[];
  vwapProxyUsd?: number;
}> = ({ candles, vwapProxyUsd }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!candles || candles.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-slate-800 bg-slate-950/60 text-xs text-slate-400">
        No hourly OHLCV candles returned for this pool yet.
      </div>
    );
  }

  const width = 640;
  const priceHeight = 165;
  const volHeight = 42;
  const gap = 10;
  const totalHeight = priceHeight + gap + volHeight + 20;
  const padX = 12;
  const padY = 12;

  const minPrice = Math.min(...candles.map((c) => c.low));
  const maxPrice = Math.max(...candles.map((c) => c.high));
  const priceSpan = maxPrice - minPrice || maxPrice * 0.05 || 1;
  const maxVol = Math.max(...candles.map((c) => c.volume), 1);

  const slotW = (width - padX * 2) / candles.length;
  const candleW = Math.max(2.5, Math.min(11, slotW * 0.65));

  const yPrice = (p: number) =>
    padY + (1 - (p - minPrice) / priceSpan) * (priceHeight - padY * 2);

  const activeCandle = hoverIdx !== null ? candles[hoverIdx] : candles[candles.length - 1];
  const vwapY =
    vwapProxyUsd && vwapProxyUsd >= minPrice && vwapProxyUsd <= maxPrice
      ? yPrice(vwapProxyUsd)
      : null;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#080d14] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span className="text-slate-400">
            {new Date(activeCandle.timestamp * 1000).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          <span>O {formatPrice(activeCandle.open)}</span>
          <span className="text-emerald-400">H {formatPrice(activeCandle.high)}</span>
          <span className="text-rose-400">L {formatPrice(activeCandle.low)}</span>
          <span className="font-semibold text-slate-100">C {formatPrice(activeCandle.close)}</span>
          <span className="text-sky-400">Vol {formatUsd(activeCandle.volume)}</span>
        </div>
        {vwapProxyUsd ? (
          <span className="text-amber-400/90">VWAP Proxy: {formatPrice(vwapProxyUsd)}</span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${width} ${totalHeight}`}
        className="h-56 w-full select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padY + frac * (priceHeight - padY * 2);
          const priceLabel = maxPrice - frac * priceSpan;
          return (
            <g key={frac}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="rgba(148,163,184,0.09)"
                strokeDasharray="3 3"
              />
              <text
                x={width - padX}
                y={y - 2}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[9px]"
              >
                {formatPrice(priceLabel)}
              </text>
            </g>
          );
        })}

        {/* VWAP proxy dashed line */}
        {vwapY !== null ? (
          <line
            x1={padX}
            x2={width - padX}
            y1={vwapY}
            y2={vwapY}
            stroke="#f59e0b"
            strokeWidth="1.2"
            strokeDasharray="5 4"
            opacity="0.85"
          />
        ) : null}

        {/* Candles + Volume bars */}
        {candles.map((c, idx) => {
          const cx = padX + idx * slotW + slotW / 2;
          const up = c.close >= c.open;
          const color = up ? '#10b981' : '#f43f5e';
          const yHigh = yPrice(c.high);
          const yLow = yPrice(c.low);
          const yOpen = yPrice(c.open);
          const yClose = yPrice(c.close);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));

          const barH = (c.volume / maxVol) * volHeight;
          const volY = priceHeight + gap + (volHeight - barH);
          const isHovered = hoverIdx === idx;

          return (
            <g
              key={c.timestamp}
              onMouseEnter={() => setHoverIdx(idx)}
              className="cursor-crosshair"
            >
              {isHovered ? (
                <rect
                  x={cx - slotW / 2}
                  y={padY}
                  width={slotW}
                  height={priceHeight + gap + volHeight - padY}
                  fill="rgba(148,163,184,0.08)"
                />
              ) : null}
              <line x1={cx} x2={cx} y1={yHigh} y2={yLow} stroke={color} strokeWidth="1.1" />
              <rect
                x={cx - candleW / 2}
                y={bodyTop}
                width={candleW}
                height={bodyHeight}
                fill={color}
                rx="0.8"
              />
              <rect
                x={cx - candleW / 2}
                y={volY}
                width={candleW}
                height={Math.max(1, barH)}
                fill={up ? 'rgba(16,185,129,0.42)' : 'rgba(244,63,94,0.42)'}
              />
            </g>
          );
        })}

        {/* Bottom time ticks */}
        {[0, Math.floor(candles.length / 2), candles.length - 1].map((idx) => {
          const c = candles[idx];
          if (!c) return null;
          const x = padX + idx * slotW + slotW / 2;
          return (
            <text
              key={idx}
              x={x}
              y={totalHeight - 3}
              textAnchor={idx === 0 ? 'start' : idx === candles.length - 1 ? 'end' : 'middle'}
              className="fill-slate-500 font-mono text-[9px]"
            >
              {new Date(c.timestamp * 1000).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
              })}
            </text>
          );
        })}
      </svg>
    </div>
  );
};
