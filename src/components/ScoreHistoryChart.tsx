/**
 * Pure SVG Score History Chart
 * Visualizes a candidate's mock interview Overall Score and Practice Readiness Score over time
 * using zero external chart libraries so beginners can inspect every line of math.
 */

import { InterviewReport } from '../types';

interface ScoreHistoryChartProps {
  reports: InterviewReport[];
  compact?: boolean;
}

export function ScoreHistoryChart({ reports, compact = false }: ScoreHistoryChartProps) {
  // Sort oldest -> newest so progress reads left to right
  const chronological = [...reports].sort((a, b) => a.timestampMs - b.timestampMs);

  if (chronological.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-slate-700 dark:bg-slate-950">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No practice sessions yet</p>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Complete your first mock interview and your overall practice score will be plotted
          here, so you can see progress across sessions. No scores are shown until then.
        </p>
      </div>
    );
  }

  const width = 600;
  const height = compact ? 150 : 190;
  const padLeft = 36;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (index: number) => {
    if (chronological.length === 1) return padLeft + plotW / 2;
    return padLeft + (index / (chronological.length - 1)) * plotW;
  };

  const getY = (score: number) => {
    const clamped = Math.max(0, Math.min(100, score));
    return padTop + plotH - (clamped / 100) * plotH;
  };

  const points = chronological.map((rep, idx) => ({
    x: getX(idx),
    y: getY(rep.overallScore),
    score: rep.overallScore,
    label: rep.createdAt,
    company: rep.company,
  }));

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(
          1
        )} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const firstScore = chronological[0].overallScore;
  const latestScore = chronological[chronological.length - 1].overallScore;
  const delta = latestScore - firstScore;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Overall practice score per saved session · {chronological.length} {chronological.length === 1 ? 'session' : 'sessions'}
          {chronological.length === 1 ? ' — finish another session to see a trend line' : ''}
        </p>
        {chronological.length > 1 && (
          <p
            className={`font-mono text-xs font-semibold tabular-nums ${
              delta >= 0
                ? 'text-violet-600 dark:text-violet-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {delta >= 0 ? `+${delta}` : delta} pts since first session
          </p>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Mock interview overall practice scores: ${chronological.map((r) => `${r.company} ${r.overallScore} out of 100`).join(', ')}`}
        className="w-full h-auto overflow-visible"
      >
        <defs>
          <linearGradient id="scoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal Y-axis reference lines (25, 50, 75, 100) */}
        {[25, 50, 75, 100].map((gridVal) => {
          const yPos = getY(gridVal);
          return (
            <g key={gridVal}>
              <line
                x1={padLeft}
                y1={yPos}
                x2={width - padRight}
                y2={yPos}
                stroke="currentColor"
                strokeDasharray="3 3"
                className="text-slate-200 dark:text-slate-800"
              />
              <text
                x={padLeft - 8}
                y={yPos + 3}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {gridVal}
              </text>
            </g>
          );
        })}

        {/* Area & Line */}
        {areaPath && <path d={areaPath} fill="url(#scoreAreaGrad)" />}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#7c3aed"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data Points & Labels */}
        {points.map((pt, i) => (
          <g key={i}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="5"
              className="fill-[#7c3aed] stroke-white dark:stroke-slate-900"
              strokeWidth="2"
            />
            <text
              x={pt.x}
              y={pt.y - 10}
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-200 font-mono text-[11px] font-semibold"
            >
              {pt.score}%
            </text>
            <text
              x={pt.x}
              y={height - 8}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10px]"
            >
              {pt.company.slice(0, 12)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
