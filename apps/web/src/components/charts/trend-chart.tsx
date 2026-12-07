'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrendPoint } from '@/lib/types';

function shortDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(
    new Date(value),
  );
}

export function TrendChart({ data, height = 250 }: { data: TrendPoint[]; height?: number }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: -20 }}>
          <defs>
            <linearGradient id="created-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ink)" stopOpacity={0.14} />
              <stop offset="100%" stopColor="var(--ink)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="resolved-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--signal-strong)" stopOpacity={0.62} />
              <stop offset="100%" stopColor="var(--signal-strong)" stopOpacity={0.04} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--ink-tertiary)', fontSize: 10, fontFamily: 'var(--font-mono)' }}
            minTickGap={24}
            dy={8}
          />
          <YAxis
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            width={40}
            tick={{ fill: 'var(--ink-tertiary)', fontSize: 10, fontFamily: 'var(--font-mono)' }}
          />
          <Tooltip
            cursor={{ stroke: 'var(--border-strong)', strokeDasharray: '3 4' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="rounded-xl border border-border bg-surface-raised px-3 py-2 shadow-float">
                  <p className="mb-1.5 font-mono text-[10px] tracking-[0.08em] text-ink-tertiary uppercase">
                    {typeof label === 'string' ? shortDate(label) : ''}
                  </p>
                  {payload.map((entry) => (
                    <p
                      key={String(entry.dataKey)}
                      className="flex items-center justify-between gap-6 text-[11.5px] text-ink"
                    >
                      <span className="text-ink-secondary capitalize">{String(entry.dataKey)}</span>
                      <span className="font-mono tabular-nums">{Number(entry.value ?? 0)}</span>
                    </p>
                  ))}
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="created"
            stroke="var(--ink)"
            strokeWidth={2}
            fill="url(#created-fill)"
            activeDot={{ r: 3.5, fill: 'var(--ink)', stroke: 'var(--surface)', strokeWidth: 2 }}
          />
          <Area
            type="monotone"
            dataKey="resolved"
            stroke="var(--signal-strong)"
            strokeWidth={2}
            fill="url(#resolved-fill)"
            activeDot={{
              r: 3.5,
              fill: 'var(--signal-strong)',
              stroke: 'var(--surface)',
              strokeWidth: 2,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
