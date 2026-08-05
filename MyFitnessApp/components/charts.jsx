// Shared chart + UI components
const { useState, useEffect, useRef, useMemo } = React;

function Delta({ value, suffix = '%', invert = false }) {
  const v = Number(value);
  const isUp = v > 0;
  const isFlat = v === 0 || isNaN(v);
  const positive = invert ? !isUp : isUp;
  const cls = isFlat ? 'flat' : positive ? 'up' : 'down';
  const arrow = isFlat ? '·' : isUp ? '↑' : '↓';
  return (
    <span className={`delta ${cls}`}>
      <span>{arrow}</span>
      <span>{isFlat ? '—' : `${Math.abs(v)}${suffix}`}</span>
    </span>
  );
}

function MetricNum({ value, unit, sub, sm, xs }) {
  const cls = xs ? 'metric-num-xs' : sm ? 'metric-num-sm' : 'metric-num';
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
      <span className={cls}>{value}</span>
      {unit && <span className="metric-unit">{unit}</span>}
      {sub}
    </div>
  );
}

function Tabs({ options, value, onChange, size }) {
  return (
    <div className="tabs">
      {options.map(opt => (
        <button
          key={opt.value || opt}
          className={`tab ${(opt.value || opt) === value ? 'active' : ''}`}
          style={size === 'sm' ? { padding: '6px 14px', fontSize: 12 } : {}}
          onClick={() => onChange(opt.value || opt)}
        >{opt.label || opt}</button>
      ))}
    </div>
  );
}

function TfTabs({ value, onChange }) {
  return <Tabs options={[
    { value: 'D', label: 'Giorno' },
    { value: 'W', label: 'Settimana' },
    { value: 'M', label: 'Mese' },
  ]} value={value} onChange={onChange} />;
}

function ActivityRings({ move, exercise, stand, size = 180, stroke = 14, gap = 4 }) {
  const cx = size / 2, cy = size / 2;
  const radii = [
    cx - stroke / 2 - 2,
    cx - stroke / 2 - stroke - gap - 2,
    cx - stroke / 2 - 2 * (stroke + gap) - 2,
  ];
  const colors = ['var(--c-move)', 'var(--c-exercise)', 'var(--c-stand)'];
  const values = [move, exercise, stand];
  return (
    <svg width={size} height={size}>
      {radii.map((r, i) => {
        const c = 2 * Math.PI * r;
        const v = Math.min(values[i], 1);
        return (
          <g key={i} transform={`rotate(-90 ${cx} ${cy})`}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke={colors[i]} strokeOpacity="0.15" strokeWidth={stroke} />
            <circle cx={cx} cy={cy} r={r} fill="none" stroke={colors[i]} strokeWidth={stroke}
              strokeDasharray={`${c * v} ${c}`} strokeLinecap="round"
              className="ring-arc" style={{ '--ring-circ': c }} />
          </g>
        );
      })}
    </svg>
  );
}

// SVG arc path from startDeg to endDeg (degrees, 0 = 3 o'clock, clockwise).
function arcPath(cx, cy, r, startDeg, endDeg) {
  const rad = (d) => (d * Math.PI) / 180;
  const x0 = cx + r * Math.cos(rad(startDeg)), y0 = cy + r * Math.sin(rad(startDeg));
  const x1 = cx + r * Math.cos(rad(endDeg)),   y1 = cy + r * Math.sin(rad(endDeg));
  const large = (endDeg - startDeg) > 180 ? 1 : 0;
  return `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1}`;
}

// Diagonal-line "barred" pattern (for goal-exceeded overflow), tinted to `color`.
function HatchPattern({ id, color }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
      <rect width="7" height="7" fill={color} />
      <line x1="0" y1="0" x2="0" y2="7" stroke="var(--bg-card)" strokeWidth="3" />
    </pattern>
  );
}

function ProgressArc({ value, size = 100, stroke = 8, color = 'var(--ink)', label, sublabel }) {
  const uid = useMemo(() => Math.random().toString(36).slice(2, 7), []);
  const cx = size / 2, cy = size / 2;
  const r = cx - stroke / 2 - 1;
  const c = 2 * Math.PI * r;
  const ratio = value || 0;
  const v = Math.min(Math.max(ratio, 0), 1);
  const over = ratio > 1 ? Math.min(ratio - 1, 0.9999) : 0;  // MyFitnessPal-style overflow
  const pid = `hatch-${uid}`;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size}>
        <defs><HatchPattern id={pid} color={color} /></defs>
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--rule-2)" strokeWidth={stroke} />
          <circle className="ring-arc" style={{ '--ring-circ': c }} cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
            strokeDasharray={`${c * v} ${c}`} strokeLinecap="round" />
          {over > 0 && (
            <path d={arcPath(cx, cy, r, 0, over * 360)} fill="none" stroke={`url(#${pid})`}
              strokeWidth={stroke} strokeLinecap="butt" />
          )}
        </g>
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontFamily: 'Instrument Serif, serif', fontSize: size / 4.5 }}>{label}</div>
        {sublabel && <div className="mono" style={{ fontSize: 9, color: 'var(--ink-3)', marginTop: 2 }}>{sublabel}</div>}
      </div>
    </div>
  );
}

function Sparkline({ data, w = 120, h = 36, color = 'var(--ink)', fill = true }) {
  if (!data || data.length < 2) return <svg width={w} height={h} />;
  const min = Math.min(...data), max = Math.max(...data);
  const rng = max - min || 1;
  const pts = data.map((v, i) => [
    (i / (data.length - 1)) * w,
    h - ((v - min) / rng) * (h - 4) - 2,
  ]);
  const d = pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  const area = `${d} L${w},${h} L0,${h} Z`;
  return (
    <svg width={w} height={h}>
      {fill && <path className="mfa-fade" d={area} fill={color} fillOpacity="0.08" />}
      <path className="mfa-line" d={d} stroke={color} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Generic line/area chart with optional goal line and labels
function LineChart({ data, w = 600, h = 220, valueKey = 'v', labelKey = 'label', color = 'var(--ink)', goal, unit = '', fmtY, area = true, showDots = true, hideLabels = false }) {
  const [hover, setHover] = useState(null);
  const gradId = useMemo(() => `lg-${Math.random().toString(36).slice(2,7)}`, []);
  if (!data || data.length === 0) return <svg width={w} height={h} />;
  const values = data.map(d => d[valueKey]).filter(v => v != null);
  const goalArr = goal != null ? [goal] : [];
  const min = Math.min(...values, ...goalArr) * 0.9;
  const max = Math.max(...values, ...goalArr) * 1.1;
  const rng = max - min || 1;
  const padBottom = hideLabels ? 12 : 28, padLeft = 40;
  const cw = w - padLeft - 10;
  const ch = h - padBottom - 14;
  const pts = data.map((d, i) => [
    padLeft + (i / Math.max(data.length - 1, 1)) * cw,
    14 + ch - ((d[valueKey] - min) / rng) * ch,
  ]);
  const path = pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  const areaPath = `${path} L${pts[pts.length-1][0]},${h-padBottom} L${pts[0][0]},${h-padBottom} Z`;
  const yTicks = [min, (min+max)/2, max];
  const yFmt = fmtY || ((v) => Math.round(v));
  const goalY = goal != null ? (14 + ch - ((goal - min) / rng) * ch) : null;

  const labelStride = Math.ceil(data.length / 8);

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.26" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {yTicks.map((t, i) => {
        const y = 14 + ch - ((t - min) / rng) * ch;
        return (
          <g key={i}>
            <line x1={padLeft} y1={y} x2={w - 10} y2={y} stroke="var(--rule)" strokeWidth="1" />
            <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{yFmt(t)}</text>
          </g>
        );
      })}
      {goalY != null && (
        <g>
          <line x1={padLeft} y1={goalY} x2={w - 10} y2={goalY} stroke="var(--good)" strokeWidth="1" strokeDasharray="4 4" />
          <text x={w - 10} y={goalY - 4} textAnchor="end" fontSize="10" fill="var(--good)" fontFamily="JetBrains Mono">obiettivo {yFmt(goal)}</text>
        </g>
      )}
      {area && <path className="mfa-fade" d={areaPath} fill={`url(#${gradId})`} />}
      <path className="mfa-line" d={path} stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={i}>
          {showDots && <circle className={hover === i ? 'mfa-dot-active' : 'mfa-dot'} cx={p[0]} cy={p[1]} r={hover === i ? 4 : 2.8} fill="var(--bg-card)" stroke={color} strokeWidth="1.5" />}
          <rect x={p[0] - 20} y="0" width="40" height={h - padBottom} fill="transparent" onMouseEnter={() => setHover(i)} />
          {!hideLabels && i % labelStride === 0 && (
            <text x={p[0]} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">
              {data[i][labelKey]}
            </text>
          )}
        </g>
      ))}
      {hover !== null && (
        <g>
          <line x1={pts[hover][0]} y1="14" x2={pts[hover][0]} y2={h - padBottom} stroke="var(--ink)" strokeWidth="1" strokeDasharray="2 3" opacity="0.4" />
          <rect x={pts[hover][0] - 48} y={Math.max(pts[hover][1] - 34, 2)} width="96" height="26" rx="6" fill="var(--ink)" />
          <text x={pts[hover][0]} y={Math.max(pts[hover][1] - 16, 20)} textAnchor="middle" fontSize="11" fill="var(--bg)" fontFamily="JetBrains Mono">
            {yFmt(data[hover][valueKey])}{unit}
          </text>
        </g>
      )}
    </svg>
  );
}

// Range band (min-max) with mean line — for FC daily that has min/mean/max
function RangeBand({ data, w = 600, h = 220, fmtY, unit = '' }) {
  if (!data || !data.length) return <svg width={w} height={h} />;
  const all = [...data.map(d => d.min), ...data.map(d => d.max)].filter(v => v != null && isFinite(v));
  if (!all.length) return <svg width={w} height={h} />;
  const min = Math.min(...all) * 0.95;
  const max = Math.max(...all) * 1.05;
  const rng = max - min;
  const padBottom = 28, padLeft = 40;
  const cw = w - padLeft - 10;
  const ch = h - padBottom - 14;
  const yFmt = fmtY || ((v) => Math.round(v));
  const yAt = (v) => 14 + ch - ((v - min) / rng) * ch;
  const xAt = (i) => padLeft + (i / Math.max(data.length - 1, 1)) * cw;

  const bandTop = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i)},${yAt(d.max)}`).join('');
  const bandBot = data.slice().reverse().map((d, i) => `L${xAt(data.length - 1 - i)},${yAt(d.min)}`).join('');
  const meanPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i)},${yAt(d.mean)}`).join('');
  const ticks = [min, (min+max)/2, max];

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={padLeft} y1={yAt(t)} x2={w - 10} y2={yAt(t)} stroke="var(--rule)" />
          <text x={padLeft - 6} y={yAt(t) + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{yFmt(t)}</text>
        </g>
      ))}
      <path className="mfa-fade" d={`${bandTop} ${bandBot} Z`} fill="var(--bad)" fillOpacity="0.1" />
      <path className="mfa-line" d={meanPath} stroke="var(--bad)" strokeWidth="2" fill="none" strokeLinecap="round" />
      {data.map((d, i) => {
        if (data.length > 10 && i % 2 !== 0) return null;
        return <text key={i} x={xAt(i)} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d.label}</text>;
      })}
    </svg>
  );
}

function BarChart({ data, w = 600, h = 220, valueKey = 'v', labelKey = 'label', color = 'var(--ink)', goal, unit = '' }) {
  const [hover, setHover] = useState(null);
  if (!data || !data.length) return <svg width={w} height={h} />;
  const values = data.map(d => d[valueKey] || 0);
  const max = (Math.max(...values, goal || 0) * 1.12) || 1;
  const bw = w / data.length * 0.55;
  const gap = w / data.length;
  const padBottom = 26;
  const goalY = goal != null ? h - padBottom - (goal / max) * (h - padBottom - 8) : null;
  // With many bars, labelling/annotating every one is unreadable — thin them out.
  const labelStride = Math.max(1, Math.ceil(data.length / 12));
  const showVals = data.length <= 16;
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      {goalY != null && (
        <>
          <line x1="0" y1={goalY} x2={w} y2={goalY}
            stroke="var(--good)" strokeWidth="1" strokeDasharray="3 4" />
          <text x={w} y={goalY - 4}
            textAnchor="end" fontSize="10" fill="var(--good)" fontFamily="JetBrains Mono">
            obiettivo {Math.round(goal)}
          </text>
        </>
      )}
      {data.map((d, i) => {
        const v = d[valueKey] || 0;
        const bh = (v / max) * (h - padBottom - 8);
        const x = i * gap + (gap - bw) / 2;
        const active = hover === i;
        return (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect className="mfa-bar" x={x} y={h - padBottom - bh}
              width={bw} height={bh} fill={color} rx="3"
              opacity={d.dim ? 0.3 : active ? 1 : 0.85} />
            {(showVals || active) && (
              <text x={i * gap + gap / 2} y={h - padBottom - bh - 5} textAnchor="middle"
                fontSize="10" fill="var(--ink-2)" fontFamily="JetBrains Mono">{Math.round(v)}{unit}</text>
            )}
            {i % labelStride === 0 && (
              <text x={i * gap + gap / 2} y={h - 8}
                textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d[labelKey]}</text>
            )}
            <rect x={i * gap} y="0" width={gap} height={h - padBottom} fill="transparent" />
          </g>
        );
      })}
      {hover !== null && (() => {
        const d = data[hover];
        const v = d[valueKey] || 0;
        const bh = (v / max) * (h - padBottom - 8);
        const cx = hover * gap + gap / 2;
        const ty = Math.max(h - padBottom - bh - 34, 2);
        return (
          <g style={{ pointerEvents: 'none' }}>
            <rect x={Math.min(Math.max(cx - 46, 2), w - 94)} y={ty} width="92" height="26" rx="6" fill="var(--ink)" />
            <text x={Math.min(Math.max(cx, 48), w - 48)} y={ty + 17} textAnchor="middle" fontSize="11" fill="var(--bg)" fontFamily="JetBrains Mono">
              {d[labelKey]} · {Math.round(v)}{unit}
            </text>
          </g>
        );
      })()}
    </svg>
  );
}

// Grouped bars for comparing categories (e.g. current vs previous, or two focus)
function GroupedBars({ data, groups, w = 600, h = 220, colors, labelKey = 'label' }) {
  // data = [{label, v0, v1}]; groups = ['This', 'Last']
  if (!data || !data.length) return <svg width={w} height={h} />;
  const keys = ['v0', 'v1'];
  const max = Math.max(...data.flatMap(d => keys.map(k => d[k] || 0))) * 1.15 || 1;
  const slot = w / data.length;
  const barW = (slot * 0.65) / 2;
  const padBottom = 38;
  const ch = h - padBottom - 14;
  const cs = colors || ['var(--ink)', 'var(--ink-4)'];
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {data.map((d, i) => {
        const x0 = i * slot + slot / 2 - barW;
        return (
          <g key={i}>
            {keys.map((k, ki) => {
              const v = d[k] || 0;
              const bh = (v / max) * ch;
              const x = x0 + ki * barW;
              return (
                <g key={k}>
                  <rect className="mfa-bar" x={x} y={h - padBottom - bh} width={barW - 2} height={bh} fill={cs[ki]} rx="2" />
                  {bh > 14 && <text x={x + (barW - 2) / 2} y={h - padBottom - bh - 3} textAnchor="middle" fontSize="9" fill="var(--ink-2)" fontFamily="JetBrains Mono">{Math.round(v)}</text>}
                </g>
              );
            })}
            <text x={i * slot + slot / 2} y={h - 18} textAnchor="middle" fontSize="10" fill="var(--ink-2)" fontFamily="Inter" fontWeight="500">{d[labelKey]}</text>
          </g>
        );
      })}
      {groups && (
        <g>
          {groups.map((g, i) => (
            <g key={i} transform={`translate(${w - 180 + i * 90}, ${h - 4})`}>
              <rect x="0" y="-9" width="10" height="10" fill={cs[i]} rx="2" />
              <text x="14" y="0" fontSize="10" fill="var(--ink-2)" fontFamily="Inter">{g}</text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

// Horizontal bar list — for focus / workout type comparison
function HBarList({ items, w = 600, unit = '', fmtV, color = 'var(--ink)', max, gap = 10 }) {
  const maxV = max != null ? max : Math.max(...items.map(i => i.value)) * 1.1 || 1;
  const fv = fmtV || ((v) => Math.round(v));
  return (
    <div style={{ width: w }}>
      {items.map((it, i) => {
        const pct = (it.value / maxV) * 100;
        return (
          <div key={i} style={{ marginBottom: gap }}>
            <div style={{ marginBottom: 4 }}>
              <div className="row-between">
                <span style={{ fontSize: 13 }}>{it.label}</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{fv(it.value)}{unit}</span>
              </div>
              {it.sub && <div className="mono muted" style={{ fontSize: 10, marginTop: 2 }}>{it.sub}</div>}
            </div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--rule)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: it.color || color, transition: 'width 0.5s' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DualLineChart({ current, previous, w = 600, h = 220, valueKey = 'v', labelKey = 'label', currentColor = 'var(--ink)', previousColor = 'var(--ink-4)', unit = '' }) {
  const all = [...current, ...previous].map(d => d[valueKey]);
  const min = Math.min(...all) * 0.92;
  const max = Math.max(...all) * 1.08;
  const rng = max - min || 1;
  const padBottom = 28, padLeft = 40;
  const cw = w - padLeft - 10;
  const ch = h - padBottom - 14;
  const lineFor = (data) => data.map((d, i) => {
    const x = padLeft + (i / Math.max(data.length - 1, 1)) * cw;
    const y = 14 + ch - ((d[valueKey] - min) / rng) * ch;
    return [x, y];
  });
  const cur = lineFor(current);
  const prev = lineFor(previous);
  const path = (pts) => pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  const area = (pts) => `${path(pts)} L${pts[pts.length-1][0]},${h-padBottom} L${pts[0][0]},${h-padBottom} Z`;
  const ticks = [min, (min+max)/2, max];
  const [hover, setHover] = useState(null);
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      {ticks.map((t, i) => {
        const y = 14 + ch - ((t - min) / rng) * ch;
        return <g key={i}>
          <line x1={padLeft} y1={y} x2={w - 10} y2={y} stroke="var(--rule)" />
          <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{Math.round(t)}</text>
        </g>;
      })}
      <path className="mfa-fade" d={area(cur)} fill={currentColor} fillOpacity="0.08" />
      <path d={path(prev)} stroke={previousColor} strokeWidth="1.5" fill="none" strokeDasharray="4 4" />
      <path className="mfa-line" d={path(cur)} stroke={currentColor} strokeWidth="2" fill="none" strokeLinecap="round" />
      {cur.map((p, i) => (
        <g key={i}>
          <circle cx={p[0]} cy={p[1]} r="3" fill="var(--bg-card)" stroke={currentColor} strokeWidth="1.5" />
          <rect x={p[0] - 20} y="0" width="40" height={h - padBottom} fill="transparent" onMouseEnter={() => setHover(i)} />
          <text x={p[0]} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{current[i][labelKey]}</text>
        </g>
      ))}
      {hover !== null && previous[hover] && (
        <g>
          <rect x={cur[hover][0] - 55} y={Math.max(cur[hover][1] - 46, 2)} width="110" height="38" rx="6" fill="var(--ink)" />
          <text x={cur[hover][0]} y={Math.max(cur[hover][1] - 28, 18)} textAnchor="middle" fontSize="11" fill="var(--bg)" fontFamily="JetBrains Mono">{Math.round(current[hover][valueKey])}{unit}</text>
          <text x={cur[hover][0]} y={Math.max(cur[hover][1] - 14, 32)} textAnchor="middle" fontSize="9" fill="var(--ink-4)" fontFamily="JetBrains Mono">prec: {Math.round(previous[hover][valueKey])}{unit}</text>
        </g>
      )}
      <g transform={`translate(${w - 180}, 6)`}>
        <rect x="0" y="0" width="10" height="10" fill={currentColor} rx="2" /><text x="14" y="9" fontSize="10" fill="var(--ink-2)">Corrente</text>
        <rect x="70" y="4" width="10" height="2" fill={previousColor} /><text x="84" y="9" fontSize="10" fill="var(--ink-3)">Precedente</text>
      </g>
    </svg>
  );
}

// SetsReps — structured rendering of a "Serie e Ripetizioni" cell.
// Highlights super sets / pyramids instead of flattening them to sets×reps.
//   "3x15"        → 3×15
//   "15\12\10"    → 15 › 12 › 10        (super set, backslash-separated)
//   "10-8-6"      → 10 › 8 › 6          (piramidale, dash-separated reps)
function SetsReps({ raw, sets, reps, compact = false }) {
  const s = (raw == null ? '' : String(raw)).trim();
  if (!s || s === '-') {
    if (sets || reps) return <span>{(sets || '?') + '×' + (reps || '?')}</span>;
    return <span>—</span>;
  }
  let parts = null, kind = 'simple';
  if (s.includes('\\')) { parts = s.split('\\').map(x => x.trim()).filter(Boolean); kind = 'super'; }
  else {
    const dash = s.split('-').map(x => x.trim());
    if (dash.length > 1 && dash.every(x => /^\d+$/.test(x))) { parts = dash; kind = 'pyr'; }
  }
  if (!parts || parts.length < 2) return <span>{s.replace(/[xX]/g, '×')}</span>;

  const label = kind === 'pyr' ? 'piramidale' : 'super set';
  if (compact) {
    return (
      <span title={label}>
        {parts.map(p => p.replace(/[xX]/g, '×')).join(' › ')}
        <span style={{ color: 'var(--c-exercise)', marginLeft: 3 }}>⊃</span>
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span style={{ color: 'var(--ink-4)', fontSize: 9 }}>›</span>}
          <span style={{ padding: '1px 6px', borderRadius: 4, background: 'var(--rule)', fontSize: 11 }}>
            {p.replace(/[xX]/g, '×')}
          </span>
        </React.Fragment>
      ))}
      <span className="mono" style={{ fontSize: 8, color: 'var(--c-exercise)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
    </span>
  );
}

function MacroBar({ carb, fat, protein, height = 10 }) {
  const total = carb + fat + protein || 1;
  return (
    <div style={{ display: 'flex', height, borderRadius: height / 2, overflow: 'hidden', background: 'var(--rule)' }}>
      <div style={{ width: `${(carb / total) * 100}%`, background: 'var(--c-carb)' }} />
      <div style={{ width: `${(fat / total) * 100}%`, background: 'var(--c-fat)' }} />
      <div style={{ width: `${(protein / total) * 100}%`, background: 'var(--c-prot)' }} />
    </div>
  );
}

function ECGTrace({ w = 600, h = 120, bpm = 68, samples: rawSamples = null }) {
  const syntheticCount = 600;
  const beatPeriod = 60 / bpm;
  const totalSeconds = 4;
  const path = useMemo(() => {
    if (rawSamples && rawSamples.length > 1) {
      const n = rawSamples.length;
      const minV = Math.min(...rawSamples);
      const maxV = Math.max(...rawSamples);
      const range = maxV - minV || 1;
      const mid = (minV + maxV) / 2;
      return rawSamples.map((v, i) => {
        const x = (i / (n - 1)) * w;
        const yPx = h / 2 - ((v - mid) / range) * (h * 0.75);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yPx.toFixed(1)}`;
      }).join(' ');
    }
    const pts = [];
    for (let i = 0; i < syntheticCount; i++) {
      const t = (i / syntheticCount) * totalSeconds;
      const phase = (t % beatPeriod) / beatPeriod;
      let y = 0;
      if (phase > 0.05 && phase < 0.15) y = Math.sin((phase - 0.05) / 0.1 * Math.PI) * 0.15;
      else if (phase > 0.18 && phase < 0.22) y = -0.2;
      else if (phase > 0.22 && phase < 0.26) y = 1.0;
      else if (phase > 0.26 && phase < 0.30) y = -0.4;
      else if (phase > 0.36 && phase < 0.50) y = Math.sin((phase - 0.36) / 0.14 * Math.PI) * 0.3;
      y += (Math.random() - 0.5) * 0.02;
      const x = (i / syntheticCount) * w;
      const yPx = h / 2 - y * (h * 0.35);
      pts.push([x, yPx]);
    }
    return pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  }, [bpm, w, h, rawSamples]);
  const gridX = [], gridY = [];
  for (let x = 0; x < w; x += 20) gridX.push(x);
  for (let y = 0; y < h; y += 20) gridY.push(y);
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ background: '#fdf6e8', borderRadius: 8, display: 'block' }}>
      {gridX.map(x => <line key={`x${x}`} x1={x} y1="0" x2={x} y2={h} stroke="rgba(184,90,74,0.18)" strokeWidth="0.5" />)}
      {gridY.map(y => <line key={`y${y}`} x1="0" y1={y} x2={w} y2={y} stroke="rgba(184,90,74,0.18)" strokeWidth="0.5" />)}
      {gridX.filter(x => x % 100 === 0).map(x => <line key={`xb${x}`} x1={x} y1="0" x2={x} y2={h} stroke="rgba(184,90,74,0.35)" strokeWidth="0.7" />)}
      {gridY.filter(y => y % 100 === 0).map(y => <line key={`yb${y}`} x1="0" y1={y} x2={w} y2={y} stroke="rgba(184,90,74,0.35)" strokeWidth="0.7" />)}
      <path d={path} stroke="#1a1a1a" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Sleep stages stacked bars
function SleepStack({ data, w = 600, h = 200, labelKey = 'label' }) {
  if (!data || !data.length) return <svg width={w} height={h} />;
  const max = Math.max(...data.map(d => d.total || d.asleep || 0)) * 1.15 || 1;
  const bw = w / data.length * 0.55;
  const gap = w / data.length;
  const padBottom = 32;
  const ch = h - padBottom - 14;
  const colors = { deep: '#3a4a6a', core: '#5a7a9a', rem: '#9ab5c9', awake: '#c9bfa8' };
  const labelStride = Math.max(1, Math.ceil(data.length / 12));
  const showTotals = data.length <= 16;
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {[0, max/2, max].map((t, i) => {
        const y = 14 + ch - (t / max) * ch;
        return <g key={i}>
          <line x1="34" y1={y} x2={w - 4} y2={y} stroke="var(--rule)" />
          <text x="30" y={y + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{t.toFixed(1)}h</text>
        </g>;
      })}
      {data.map((d, i) => {
        let y = h - padBottom;
        const x = i * gap + (gap - bw) / 2 + 20;
        const total = (d.deep || 0) + (d.core || 0) + (d.rem || 0) + (d.awake || 0);
        return (
          <g key={i}>
            {['awake', 'rem', 'core', 'deep'].map(stage => {
              const sh = ((d[stage] || 0) / max) * ch;
              y -= sh;
              return <rect className="mfa-fade" key={stage} x={x} y={y} width={bw} height={sh} fill={colors[stage]} rx="2" />;
            })}
            {i % labelStride === 0 && <text x={x + bw / 2} y={h - 18} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d[labelKey]}</text>}
            {showTotals && <text x={x + bw / 2} y={h - padBottom - (total / max) * ch - 5} textAnchor="middle" fontSize="10" fill="var(--ink-2)" fontFamily="JetBrains Mono">{total.toFixed(1)}h</text>}
          </g>
        );
      })}
      <g transform={`translate(${w - 260}, ${h - 2})`}>
        {[['deep','Profondo','#3a4a6a'],['core','Core','#5a7a9a'],['rem','REM','#9ab5c9'],['awake','Sveglio','#c9bfa8']].map(([k,l,c], i) => (
          <g key={k} transform={`translate(${i * 65}, -12)`}>
            <rect width="8" height="8" fill={c} rx="1" />
            <text x="12" y="7" fontSize="9" fill="var(--ink-3)" fontFamily="Inter">{l}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

function HBar({ value, goal, label, unit, invert = false, color = 'var(--ink)' }) {
  const numVal = parseFloat(value) || 0;
  const pct = invert
    ? (goal === 0
        ? Math.max(0, 100 - numVal * 20)
        : Math.min((goal / numVal) * 100, 100))
    : Math.min((numVal / (goal || 1)) * 100, 100);
  const reached = invert ? numVal <= goal : numVal >= goal;
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="row-between" style={{ marginBottom: 5 }}>
        <span style={{ fontSize: 13 }}>{label}</span>
        <span className="mono" style={{ fontSize: 12, color: 'var(--ink-2)' }}>
          {value}{unit} <span className="muted">/ {goal}{unit}</span>
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'var(--rule)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: reached ? 'var(--good)' : color, transition: 'width 0.5s' }} />
      </div>
    </div>
  );
}

// StatCard small
function StatCard({ label, value, unit, sub, spark, sparkColor, delta, invert, layout }) {
  if (layout === 'h') {
    return (
      <div className="card card-tight">
        <div className="eyebrow">{label}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <div style={{ flex: 1 }}>
            <MetricNum value={value} unit={unit} sm />
            {sub && <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>{sub}</div>}
          </div>
          {spark && <Sparkline data={spark} w={88} h={44} color={sparkColor || 'var(--ink)'} />}
          {delta != null && <Delta value={delta} invert={invert} />}
        </div>
      </div>
    );
  }
  return (
    <div className="card card-tight">
      <div className="row-between">
        <div className="eyebrow">{label}</div>
        {delta != null && <Delta value={delta} invert={invert} />}
      </div>
      <div style={{ marginTop: 8 }}><MetricNum value={value} unit={unit} sm /></div>
      {sub && <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>{sub}</div>}
      {spark && <div style={{ marginTop: 8 }}><Sparkline data={spark} w={180} h={30} color={sparkColor || 'var(--ink)'} /></div>}
    </div>
  );
}

// Simple page header (no timeframe tabs built-in)
function PageHeader({ title, subtitle, right }) {
  return (
    <div className="row-between" style={{ marginBottom: 28, alignItems: 'flex-end', gap: 24 }}>
      <div style={{ maxWidth: 720 }}>
        <div className="eyebrow" style={{ marginBottom: 10 }}>20 aprile 2026</div>
        <h1 className="serif" style={{ fontSize: 48, margin: 0, lineHeight: 1.08, letterSpacing: -0.5 }}>{title}</h1>

      </div>
      {right}
    </div>
  );
}

// Multi-ring concentric chart: each ring = one indicator, arc = value/goal
// rings = [{label, value, goal, color, unit, fmtV}]
// Per-ring modes:
//   • progress (ring.start != null): fills from 0 at the starting value to full
//     at the goal — `v = (value-start)/(goal-start)`. Used for composition,
//     where the bar should track progress toward the target, not just value/goal.
//   • invert: lower-is-better ratio (goal/value).
//   • accumulate (default): value/goal, with a hatched overflow arc when the
//     goal is exceeded (MyFitnessPal-style), overwriting the ring's start.
function MultiRingChart({ rings, size = 180, stroke = 14, gap = 5 }) {
  const uid = useMemo(() => Math.random().toString(36).slice(2, 7), []);
  const cx = size / 2, cy = size / 2;
  const radii = rings.map((_, i) => cx - stroke / 2 - i * (stroke + gap) - 2);
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size}>
        <defs>
          {rings.map((r, i) => <HatchPattern key={i} id={`hatch-${uid}-${i}`} color={r.color} />)}
        </defs>
        {rings.map((r, i) => {
          const rad = radii[i];
          const c = 2 * Math.PI * rad;
          let v, over = 0;
          if (r.start != null && r.goal != null) {
            const denom = r.goal - r.start;
            v = denom !== 0 ? (r.value - r.start) / denom : (r.value >= r.goal ? 1 : 0);
            v = Math.min(Math.max(v, 0), 1);
          } else if (r.invert) {
            v = Math.min(Math.max((r.goal || 0) / Math.max(r.value || 1, 1), 0), 1);
          } else {
            const ratio = (r.value || 0) / Math.max(r.goal || 1, 1);
            v = Math.min(ratio, 1);
            over = ratio > 1 ? Math.min(ratio - 1, 0.9999) : 0;
          }
          return (
            <g key={i} transform={`rotate(-90 ${cx} ${cy})`}>
              <circle cx={cx} cy={cy} r={rad} fill="none" stroke={r.color} strokeOpacity="0.15" strokeWidth={stroke} />
              <circle className="ring-arc" style={{ '--ring-circ': c }} cx={cx} cy={cy} r={rad} fill="none" stroke={r.color} strokeWidth={stroke}
                strokeDasharray={`${c * v} ${c}`} strokeLinecap="round" />
              {over > 0 && (
                <path d={arcPath(cx, cy, rad, 0, over * 360)} fill="none" stroke={`url(#hatch-${uid}-${i})`}
                  strokeWidth={stroke} strokeLinecap="butt" />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// Stacked bar chart — each bar = sum of segments stacked
// data = [{label, segments: [{v, color}]}]
function StackedBarChart({ data, w = 1100, h = 220, goal, goalLabel = 'obiettivo', goalLines }) {
  const [hover, setHover] = useState(null);
  if (!data || !data.length) return <svg width={w} height={h} />;
  const totals = data.map(d => d.segments.reduce((s, sg) => s + (sg.v || 0), 0));
  const mergedGoalLines = [
    ...(goalLines || []),
    ...(goal != null ? [{ value: goal, color: 'var(--good)', label: goalLabel }] : []),
  ];
  const maxVal = Math.max(...totals, ...mergedGoalLines.map(g => g.value || 0)) * 1.12 || 1;
  const padBottom = 28;
  const ch = h - padBottom - 8;
  const slot = w / data.length;
  const bw = slot * 0.55;
  const labelStride = Math.ceil(data.length / 14);
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      {mergedGoalLines.map((gl, gi) => {
        const goalY = h - padBottom - (gl.value / maxVal) * ch;
        return (
          <g key={gi}>
            <line x1="0" y1={goalY} x2={w} y2={goalY} stroke={gl.color || 'var(--good)'} strokeWidth="1" strokeDasharray="3 4" />
            <text x={w - 4} y={goalY - 4} textAnchor="end" fontSize="10" fill={gl.color || 'var(--good)'} fontFamily="JetBrains Mono">{gl.label} {Math.round(gl.value)}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const x = i * slot + (slot - bw) / 2;
        let yBase = h - padBottom;
        const segs = [...d.segments].reverse();
        return (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {segs.map((sg, si) => {
              const bh = ((sg.v || 0) / maxVal) * ch;
              yBase -= bh;
              return <rect className="mfa-fade" key={si} x={x} y={yBase} width={bw} height={bh} fill={sg.color} rx={si === segs.length - 1 ? 3 : 0} opacity="0.85" />;
            })}
            {i % labelStride === 0 && (
              <text x={x + bw / 2} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d.label}</text>
            )}
            {d.n != null && (
              <text x={x + bw / 2} y={h - padBottom - (totals[i] / maxVal) * ch - 5} textAnchor="middle" fontSize="9" fill="var(--ink-2)" fontFamily="JetBrains Mono">{d.n}×</text>
            )}
          </g>
        );
      })}
      {hover !== null && (() => {
        const d = data[hover];
        const total = totals[hover];
        const x = hover * slot + slot / 2;
        const ty = h - padBottom - (total / maxVal) * ch - 10;
        return (
          <g>
            <rect x={x - 52} y={Math.max(ty - 28, 2)} width="104" height={20 + d.segments.length * 13} rx="5" fill="var(--ink)" />
            {d.segments.map((sg, si) => (
              <text key={si} x={x} y={Math.max(ty - 12, 16) + si * 13} textAnchor="middle" fontSize="10" fill="var(--bg)" fontFamily="JetBrains Mono">
                {sg.label}: {Math.round(sg.v)}g
              </text>
            ))}
          </g>
        );
      })()}
    </svg>
  );
}

// DualBarChart: show two series as grouped bars side by side
function DualBarChart({ data, w = 1100, h = 220, colors, labels, goalLine, goalLines }) {
  if (!data || !data.length) return <svg width={w} height={h} />;
  const cs = colors || ['var(--c-move)', 'var(--c-carb)'];
  const mergedGoalLines = [
    ...(goalLines || []),
    ...(goalLine != null ? [{ value: goalLine, color: 'var(--good)', label: 'ob.' }] : []),
  ];
  const allVals = data.flatMap(d => [d.v0 || 0, d.v1 || 0]);
  const maxVal = Math.max(...allVals, ...mergedGoalLines.map(g => g.value || 0)) * 1.12 || 1;
  const slot = w / data.length;
  const bw = slot * 0.35;
  const padBottom = 28;
  const ch = h - padBottom - 8;
  const labelStride = Math.ceil(data.length / 14);
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {mergedGoalLines.map((gl, gi) => {
        const goalY = h - padBottom - (gl.value / maxVal) * ch;
        return (
          <g key={gi}>
            <line x1="0" y1={goalY} x2={w} y2={goalY} stroke={gl.color || 'var(--good)'} strokeWidth="1" strokeDasharray="3 4" />
            <text x={w - 4} y={goalY - 4} textAnchor="end" fontSize="10" fill={gl.color || 'var(--good)'} fontFamily="JetBrains Mono">{gl.label} {Math.round(gl.value)}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const x0 = i * slot + (slot - bw * 2 - 2) / 2;
        return (
          <g key={i}>
            {[d.v0 || 0, d.v1 || 0].map((v, vi) => {
              const bh = (v / maxVal) * ch;
              const x = x0 + vi * (bw + 2);
              return <rect className="mfa-bar" key={vi} x={x} y={h - padBottom - bh} width={bw} height={bh} fill={cs[vi]} rx="2" opacity="0.85" />;
            })}
            {i % labelStride === 0 && (
              <text x={i * slot + slot / 2} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d.label}</text>
            )}
          </g>
        );
      })}
      {labels && (
        <g transform={`translate(${w - 200}, 6)`}>
          {labels.map((l, i) => (
            <g key={i} transform={`translate(${i * 100}, 0)`}>
              <rect width="8" height="8" fill={cs[i]} rx="2" />
              <text x="12" y="7" fontSize="10" fill="var(--ink-2)" fontFamily="Inter">{l}</text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

// StackedDualBarChart: left bar is stacked (bottom+top), right bar is single
// data = [{label, v_bottom, v_top, v2}]
function StackedDualBarChart({ data, w = 1100, h = 220, colors3, labels, goalLines }) {
  if (!data || !data.length) return <svg width={w} height={h} />;
  const cs = colors3 || ['var(--c-stand)', 'var(--c-move)', 'var(--c-carb)'];
  const mergedGoalLines = goalLines || [];
  const allVals = data.flatMap(d => [(d.v_bottom||0)+(d.v_top||0), d.v2||0]);
  const maxVal = Math.max(...allVals, ...mergedGoalLines.map(g => g.value || 0)) * 1.12 || 1;
  const slot = w / data.length;
  const bw = slot * 0.35;
  const padBottom = 28;
  const ch = h - padBottom - 8;
  const labelStride = Math.ceil(data.length / 14);
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {mergedGoalLines.map((gl, gi) => {
        const goalY = h - padBottom - (gl.value / maxVal) * ch;
        return (
          <g key={gi}>
            <line x1="0" y1={goalY} x2={w} y2={goalY} stroke={gl.color || 'var(--good)'} strokeWidth="1" strokeDasharray="3 4" />
            <text x={w - 4} y={goalY - 4} textAnchor="end" fontSize="10" fill={gl.color || 'var(--good)'} fontFamily="JetBrains Mono">{gl.label} {Math.round(gl.value)}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const x0 = i * slot + (slot - bw * 2 - 2) / 2;
        const botH = ((d.v_bottom||0) / maxVal) * ch;
        const topH = ((d.v_top||0) / maxVal) * ch;
        const v2H  = ((d.v2||0) / maxVal) * ch;
        return (
          <g key={i}>
            <rect className="mfa-fade" x={x0} y={h-padBottom-botH-topH} width={bw} height={topH} fill={cs[1]} rx="2" opacity="0.85" />
            <rect className="mfa-fade" x={x0} y={h-padBottom-botH}       width={bw} height={botH} fill={cs[0]} rx="0" opacity="0.85" />
            <rect className="mfa-fade" x={x0+bw+2} y={h-padBottom-v2H}   width={bw} height={v2H}  fill={cs[2]} rx="2" opacity="0.85" />
            {i % labelStride === 0 && (
              <text x={i * slot + slot / 2} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d.label}</text>
            )}
          </g>
        );
      })}
      {labels && (
        <g transform={`translate(${w - 340}, 6)`}>
          {labels.map((l, i) => (
            <g key={i} transform={`translate(${i * 114}, 0)`}>
              <rect width="8" height="8" fill={cs[i]} rx="2" />
              <text x="12" y="7" fontSize="10" fill="var(--ink-2)" fontFamily="Inter">{l}</text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

// PeriodNav: navigate backward/forward through time periods
function PeriodNav({ offset, setOffset, label, minOffset }) {
  const canGoPrev = minOffset == null || offset > minOffset;
  const canGoNext = offset < 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button onClick={() => setOffset(o => o - 1)} disabled={!canGoPrev}
        style={{ background: 'none', border: '1px solid var(--rule-2)', borderRadius: 6, padding: '4px 10px',
          cursor: canGoPrev ? 'pointer' : 'default', opacity: canGoPrev ? 1 : 0.3, fontSize: 14 }}>‹</button>
      <span className="mono" style={{ fontSize: 11, color: 'var(--ink-2)', minWidth: 180, textAlign: 'center' }}>{label}</span>
      <button onClick={() => setOffset(o => o + 1)} disabled={!canGoNext}
        style={{ background: 'none', border: '1px solid var(--rule-2)', borderRadius: 6, padding: '4px 10px',
          cursor: canGoNext ? 'pointer' : 'default', opacity: canGoNext ? 1 : 0.3, fontSize: 14 }}>›</button>
    </div>
  );
}

// Muscle group frequency heatmap
// records = [{date, focus, n_sets}] from training_focus.W
// records = [{date, focus, n_sets}]; optional sessions = [{date, n_sessions}].
// The optional "Sessioni" top strip folds session-count info into the heatmap,
// so one chart conveys both group-frequency (cells) and sessions/period (strip).
function MuscleHeatmap({ records, sessions, w = 1100, h = 200 }) {
  if (!records || !records.length) return (
    <div className="mono muted" style={{ fontSize: 12 }}>Nessun dato di allenamento disponibile.</div>
  );
  const focuses = [...new Set(records.map(r => r.focus))].sort();
  const weeks   = [...new Set(records.map(r => r.date))].sort();
  const LABEL_W = 130;
  const CELL_W = Math.min(Math.floor((w - LABEL_W) / Math.max(weeks.length, 1)), 44);
  const CELL_H = Math.min(Math.floor((h - 28) / Math.max(focuses.length, 1)), 34);
  const maxSets = Math.max(...records.map(r => r.n_sets || 0), 1);
  const stride = Math.max(1, Math.ceil(weeks.length / 12));
  const sessMap = {}; (sessions || []).forEach(s => { sessMap[s.date] = s.n_sessions; });
  const hasSess = !!(sessions && sessions.length);
  const maxSess = Math.max(...Object.values(sessMap).map(Number), 1);
  const TOP = 16, STRIP_H = hasSess ? 30 : 0, gridTop = TOP + STRIP_H;
  const chartW = LABEL_W + CELL_W * weeks.length;
  const chartH = gridTop + CELL_H * focuses.length + 4;
  return (
    <svg width={chartW} height={chartH}>
      {weeks.map((week, wi) => wi % stride === 0 ? (
        <text key={week} x={LABEL_W + wi * CELL_W + CELL_W / 2} y={12}
          textAnchor="middle" fontSize="9" fill="var(--ink-3)" fontFamily="JetBrains Mono">
          {week.slice(5)}
        </text>
      ) : null)}
      {hasSess && (
        <g>
          <text x={LABEL_W - 8} y={TOP + STRIP_H / 2 + 3} textAnchor="end" fontSize="10" fill="var(--ink-2)" fontFamily="Inter">Sessioni</text>
          {weeks.map((week, wi) => {
            const n = sessMap[week] || 0;
            const op = n > 0 ? 0.25 + (n / maxSess) * 0.7 : 0;
            return (
              <g key={week}>
                <rect className="mfa-fade" x={LABEL_W + wi * CELL_W} y={TOP + 2} width={CELL_W - 2} height={STRIP_H - 6}
                  rx="3" fill={n > 0 ? 'var(--c-move)' : 'var(--rule)'} fillOpacity={n > 0 ? op : 0.5}>
                  <title>{week} · {n} sessioni</title>
                </rect>
                <text x={LABEL_W + wi * CELL_W + (CELL_W - 2) / 2} y={TOP + STRIP_H / 2 + 3} textAnchor="middle"
                  fontSize="10" fill={n > 0 ? 'var(--ink)' : 'var(--ink-4)'} fontFamily="JetBrains Mono">{n}</text>
              </g>
            );
          })}
        </g>
      )}
      {focuses.map((focus, fi) => (
        <g key={focus}>
          <text x={LABEL_W - 8} y={gridTop + fi * CELL_H + CELL_H * 0.64}
            textAnchor="end" fontSize="11" fill="var(--ink-2)" fontFamily="Inter">{focus}</text>
          {weeks.map((week, wi) => {
            const rec = records.find(r => r.date === week && r.focus === focus);
            const sets = rec?.n_sets || 0;
            const opacity = sets > 0 ? 0.15 + (sets / maxSets) * 0.75 : 0;
            return (
              <rect className="mfa-fade" key={week} x={LABEL_W + wi * CELL_W} y={gridTop + fi * CELL_H}
                width={CELL_W - 2} height={CELL_H - 2}
                fill={sets > 0 ? 'var(--c-exercise)' : 'var(--rule)'}
                fillOpacity={sets > 0 ? opacity : 0.5}
                rx="3">
                <title>{focus} · {week} · {sets} serie</title>
              </rect>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

// BandedLineChart — LineChart with horizontal colored bands (zones)
// bands = [{from, to, color, label?}]
function BandedLineChart({ data, w = 600, h = 220, valueKey = 'v', labelKey = 'label', color = 'var(--ink)', bands = [], unit = '', fmtY, showDots = true }) {
  const [hover, setHover] = useState(null);
  const clipId = useMemo(() => `blc-${Math.random().toString(36).slice(2,7)}`, []);
  if (!data || data.length === 0) return <svg width={w} height={h} />;
  const values = data.map(d => d[valueKey]).filter(v => v != null);
  if (values.length === 0) return <svg width={w} height={h} />;
  const bandExtremes = bands.flatMap(b => [b.from, b.to]).filter(v => v != null && isFinite(v));
  const _vMin = Math.min(...values, ...bandExtremes);
  const _vMax = Math.max(...values, ...bandExtremes);
  const _vRng = _vMax - _vMin || 1;
  const min = _vMin - _vRng * 0.1;
  const max = _vMax + _vRng * 0.1;
  const rng = max - min || 1;
  const padBottom = 28, padLeft = 40, padTop = 14;
  const cw = w - padLeft - 10;
  const ch = h - padBottom - padTop;
  const yAt = (v) => padTop + ch - ((v - min) / rng) * ch;
  const pts = data.map((d, i) => [
    padLeft + (i / Math.max(data.length - 1, 1)) * cw,
    d[valueKey] != null ? yAt(d[valueKey]) : null,
  ]);
  const pathSegs = pts.reduce((acc, p, i) => {
    if (p[1] == null) return acc + '';
    const prev = pts[i - 1];
    return acc + ((!prev || prev[1] == null) ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`);
  }, '');
  const yFmt = fmtY ? (v) => (v != null ? fmtY(v) : '—') : (v) => (v != null ? Math.round(v) : '—');
  const yTicks = [min, (min + max) / 2, max];
  const labelStride = Math.ceil(data.length / 8);

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      <defs>
        <clipPath id={clipId}>
          <rect x={padLeft} y={padTop} width={cw} height={ch} />
        </clipPath>
      </defs>
      {bands.map((b, bi) => {
        const y1 = Math.max(yAt(b.to), padTop);
        const y2 = Math.min(yAt(b.from), h - padBottom);
        return (
          <g key={bi}>
            <rect x={padLeft} y={y1} width={cw} height={Math.max(0, y2 - y1)} fill={b.color || 'var(--good)'} fillOpacity="0.10" />
            {b.label && <text x={padLeft + 6} y={y1 + 11} textAnchor="start" fontSize="9" fill={b.color || 'var(--good)'} fontFamily="JetBrains Mono" opacity="0.8">{b.label}</text>}
          </g>
        );
      })}
      {yTicks.map((t, i) => {
        const y = yAt(t);
        return (
          <g key={i}>
            <line x1={padLeft} y1={y} x2={w - 10} y2={y} stroke="var(--rule)" strokeWidth="1" />
            <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{yFmt(t)}</text>
          </g>
        );
      })}
      <path className="mfa-line" d={pathSegs} stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" clipPath={`url(#${clipId})`} />
      {pts.map((p, i) => (
        <g key={i}>
          {showDots && p[1] != null && <circle cx={p[0]} cy={p[1]} r="2.8" fill="var(--bg-card)" stroke={color} strokeWidth="1.5" />}
          <rect x={p[0] - 20} y="0" width="40" height={h - padBottom} fill="transparent" onMouseEnter={() => setHover(i)} />
          {i % labelStride === 0 && (
            <text x={p[0]} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{data[i][labelKey]}</text>
          )}
        </g>
      ))}
      {hover !== null && pts[hover][1] != null && data[hover][valueKey] != null && (
        <g>
          <rect x={pts[hover][0] - 48} y={Math.max(pts[hover][1] - 34, 2)} width="96" height="26" rx="6" fill="var(--ink)" />
          <text x={pts[hover][0]} y={Math.max(pts[hover][1] - 16, 20)} textAnchor="middle" fontSize="11" fill="var(--bg)" fontFamily="JetBrains Mono">{yFmt(data[hover][valueKey])}{unit}</text>
        </g>
      )}
    </svg>
  );
}

// CorrelationScatter — scatter plot X vs Y for cross-correlations
function CorrelationScatter({ data, w = 400, h = 300, xKey = 'x', yKey = 'y', labelX = '', labelY = '', colorX = 'var(--c-exercise)', colorY = 'var(--c-move)' }) {
  const [hover, setHover] = useState(null);
  if (!data || data.length < 2) return <svg width={w} height={h}><text x={w/2} y={h/2} textAnchor="middle" fontSize="12" fill="var(--ink-3)">Dati insufficienti</text></svg>;
  const xs = data.map(d => d[xKey]).filter(v => v != null);
  const ys = data.map(d => d[yKey]).filter(v => v != null);
  const xMin = Math.min(...xs) * 0.95, xMax = Math.max(...xs) * 1.05;
  const yMin = Math.min(...ys) * 0.95, yMax = Math.max(...ys) * 1.05;
  const xRng = xMax - xMin || 1, yRng = yMax - yMin || 1;
  const padL = 50, padB = 36, padT = 14, padR = 14;
  const cw = w - padL - padR, ch = h - padB - padT;
  const xAt = (v) => padL + ((v - xMin) / xRng) * cw;
  const yAt = (v) => padT + ch - ((v - yMin) / yRng) * ch;

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      {[xMin, (xMin+xMax)/2, xMax].map((t, i) => (
        <g key={`x${i}`}>
          <line x1={xAt(t)} y1={padT} x2={xAt(t)} y2={h - padB} stroke="var(--rule)" />
          <text x={xAt(t)} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{Math.round(t)}</text>
        </g>
      ))}
      {[yMin, (yMin+yMax)/2, yMax].map((t, i) => (
        <g key={`y${i}`}>
          <line x1={padL} y1={yAt(t)} x2={w - padR} y2={yAt(t)} stroke="var(--rule)" />
          <text x={padL - 6} y={yAt(t) + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{Math.round(t)}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = xAt(d[xKey]); const y = yAt(d[yKey]);
        return (
          <g key={i}>
            <circle className="mfa-dot" cx={x} cy={y} r={hover === i ? 5 : 3.5} fill={colorX} fillOpacity="0.75"
              stroke="var(--bg-card)" strokeWidth="1" onMouseEnter={() => setHover(i)} />
          </g>
        );
      })}
      {hover !== null && (
        <g>
          <rect x={xAt(data[hover][xKey]) - 60} y={Math.max(yAt(data[hover][yKey]) - 36, 2)} width="120" height="28" rx="6" fill="var(--ink)" />
          <text x={xAt(data[hover][xKey])} y={Math.max(yAt(data[hover][yKey]) - 16, 18)} textAnchor="middle" fontSize="10" fill="var(--bg)" fontFamily="JetBrains Mono">
            {labelX}:{Math.round(data[hover][xKey])} · {labelY}:{Math.round(data[hover][yKey])}
          </text>
        </g>
      )}
      <text x={w / 2} y={h - 2} textAnchor="middle" fontSize="10" fill="var(--ink-3)">{labelX}</text>
      <text x={10} y={h / 2} textAnchor="middle" fontSize="10" fill="var(--ink-3)" transform={`rotate(-90 10 ${h/2})`}>{labelY}</text>
    </svg>
  );
}

// CenteredBar — bars that grow from zero both up (positive) and down (negative)
function CenteredBar({ data, w = 600, h = 220, valueKey = 'v', labelKey = 'label', colorPos = 'var(--good)', colorNeg = 'var(--bad)', unit = '', refLines = [] }) {
  if (!data || !data.length) return <svg width={w} height={h} />;
  const values = data.map(d => d[valueKey] || 0);
  const absMax = Math.max(Math.abs(Math.min(...values)), Math.abs(Math.max(...values))) * 1.15 || 1;
  const slot = w / data.length;
  const bw = slot * 0.55;
  const padBottom = 26;
  const ch = h - padBottom - 14;
  const zeroY = 14 + ch / 2;
  const labelStride = Math.ceil(data.length / 12);

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      <line x1="0" y1={zeroY} x2={w} y2={zeroY} stroke="var(--ink-3)" strokeWidth="0.5" strokeDasharray="2 3" />
      {refLines.map((rl, ri) => {
        const y = zeroY - (rl.value / absMax) * (ch / 2);
        if (y < 0 || y > h) return null;
        return (
          <g key={ri}>
            <line x1="0" y1={y} x2={w} y2={y} stroke={rl.color || 'var(--rule-2)'} strokeWidth="1" strokeDasharray="4 3" />
            <text x={w - 4} y={y - 3} textAnchor="end" fontSize="9" fill={rl.color || 'var(--ink-3)'} fontFamily="JetBrains Mono">{rl.label}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const v = d[valueKey] || 0;
        const bh = Math.abs(v) / absMax * (ch / 2);
        const y = v >= 0 ? zeroY - bh : zeroY;
        const col = v >= 0 ? colorPos : colorNeg;
        return (
          <g key={i}>
            <rect className="mfa-fade" x={i * slot + (slot - bw) / 2} y={y} width={bw} height={bh} fill={col} rx="2" opacity="0.8" />
            {i % labelStride === 0 && (
              <text x={i * slot + slot / 2} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d[labelKey]}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// DualAxisLineChart — two series with independent Y axes (left + right)
function DualAxisLineChart({ dataA, dataB, w = 600, h = 220, colorA = 'var(--c-exercise)', colorB = 'var(--c-move)', labelA = '', labelB = '', unitA = '', unitB = '', labelKey = 'label' }) {
  const clipId = useMemo(() => `dc-${Math.random().toString(36).slice(2,7)}`, []);
  if ((!dataA || !dataA.length) && (!dataB || !dataB.length)) return <svg width={w} height={h} />;
  const a = dataA || [];
  const b = dataB || [];
  const len = Math.max(a.length, b.length);
  const padBottom = 28, padLeft = 45, padRight = 45, padTop = 26;
  const cw = w - padLeft - padRight;
  const ch = h - padBottom - padTop;

  const aVals = a.map(d => d.v).filter(v => v != null);
  const bVals = b.map(d => d.v).filter(v => v != null);
  const _aMin = aVals.length ? Math.min(...aVals) : 0;
  const _aMax = aVals.length ? Math.max(...aVals) : 1;
  const _aRng = (_aMax - _aMin) || 1;
  const aMin = _aMin - _aRng * 0.1;
  const aMax = _aMax + _aRng * 0.1;
  const _bMin = bVals.length ? Math.min(...bVals) : 0;
  const _bMax = bVals.length ? Math.max(...bVals) : 1;
  const _bRng = (_bMax - _bMin) || 1;
  const bMin = _bMin - _bRng * 0.1;
  const bMax = _bMax + _bRng * 0.1;
  const aRng = aMax - aMin || 1, bRng = bMax - bMin || 1;

  const yA = (v) => padTop + ch - ((v - aMin) / aRng) * ch;
  const yB = (v) => padTop + ch - ((v - bMin) / bRng) * ch;
  const xAt = (i, total) => padLeft + (i / Math.max(total - 1, 1)) * cw;

  const pathA = a.map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i, a.length)},${yA(d.v)}`).join(' ');
  const pathB = b.map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i, b.length)},${yB(d.v)}`).join(' ');
  const labelStride = Math.ceil(len / 8);
  const labels = a.length >= b.length ? a : b;

  return (
    <div>
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
        <defs>
          <clipPath id={clipId}>
            <rect x={padLeft} y={padTop} width={cw} height={ch} />
          </clipPath>
        </defs>
        {[aMin, (aMin+aMax)/2, aMax].map((t, i) => (
          <g key={`a${i}`}>
            <line x1={padLeft} y1={yA(t)} x2={w - padRight} y2={yA(t)} stroke="var(--rule)" />
            <text x={padLeft - 6} y={yA(t) + 3} textAnchor="end" fontSize="9" fill={colorA} fontFamily="JetBrains Mono">{Math.round(t)}</text>
          </g>
        ))}
        {[bMin, (bMin+bMax)/2, bMax].map((t, i) => (
          <text key={`b${i}`} x={w - padRight + 6} y={yB(t) + 3} textAnchor="start" fontSize="9" fill={colorB} fontFamily="JetBrains Mono">{Math.round(t)}</text>
        ))}
        {a.length > 0 && <path className="mfa-line" d={pathA} stroke={colorA} strokeWidth="2" fill="none" strokeLinecap="round" clipPath={`url(#${clipId})`} />}
        {b.length > 0 && <path d={pathB} stroke={colorB} strokeWidth="2" fill="none" strokeDasharray="4 3" clipPath={`url(#${clipId})`} />}
        {labels.map((d, i) => i % labelStride === 0 ? (
          <text key={i} x={xAt(i, labels.length)} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d[labelKey]}</text>
        ) : null)}
      </svg>
      <div style={{ display: 'flex', gap: 20, marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ width: 16, height: 3, background: colorA, borderRadius: 2 }} />
          <span style={{ fontSize: 10, fontFamily: 'Inter', color: 'var(--ink-2)' }}>{labelA}{unitA && ` (${unitA})`}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <svg width="16" height="4"><line x1="0" y1="2" x2="16" y2="2" stroke={colorB} strokeWidth="2" strokeDasharray="4 3" /></svg>
          <span style={{ fontSize: 10, fontFamily: 'Inter', color: 'var(--ink-3)' }}>{labelB}{unitB && ` (${unitB})`}</span>
        </div>
      </div>
    </div>
  );
}

// FlipDesc — structured description panel for the back of a FlipCard
// sections = [{label, text}]
function FlipDesc({ title, sections }) {
  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 12 }}>{title}</div>
      {sections.map((s, i) => (
        <div key={i} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{s.label}</div>
          <pre style={{ margin: 0, fontFamily: 'JetBrains Mono, monospace', fontSize: 11, color: 'var(--ink-2)', whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{s.text}</pre>
        </div>
      ))}
    </div>
  );
}

// FlipCard — wraps a chart card with a click-to-flip description panel
// Usage: <FlipCard className="col-6" title="..." front={<chart>} back={<description>} />
function FlipCard({ front, back, className, style }) {
  const [flipped, setFlipped] = React.useState(false);
  return (
    <div className={`flip-card-scene ${className || ''}`} style={style}>
      <div className={`flip-card-inner${flipped ? ' flipped' : ''}`}>
        <div className="flip-card-front">
          <div className="card" style={{ height: '100%' }}>
            <button className="flip-card-hint" onClick={() => setFlipped(true)} title="Mostra formula e calcolo">ⓘ</button>
            {front}
          </div>
        </div>
        <div className="flip-card-back">
          <button
            onClick={() => setFlipped(false)}
            style={{ position: 'absolute', top: 10, right: 12, background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: 'var(--ink-3)', lineHeight: 1 }}
            title="Torna al grafico">✕</button>
          {back}
        </div>
      </div>
    </div>
  );
}

// GroupedBarChart — side-by-side bars per group (carb / prot / fat etc.)
// data: [{ label, bars: [{v, color, label}] }]
function GroupedBarChart({ data, w = 600, h = 220, unit = '', goalLines = [] }) {
  const [hover, setHover] = useState(null);
  if (!data || data.length === 0) return <svg width={w} height={h} />;
  const nBars = data[0].bars.length;
  const padBottom = 28, padLeft = 44, padTop = 10;
  const cw = w - padLeft - 10;
  const ch = h - padBottom - padTop;
  const allVals = data.flatMap(d => d.bars.map(b => b.v || 0));
  const maxVal = Math.max(...allVals, ...goalLines.map(g => g.value || 0), 1);
  const yAt = (v) => padTop + ch - (Math.max(v, 0) / maxVal) * ch;
  const slot = cw / data.length;
  const groupPad = Math.max(slot * 0.2, 4);
  const barW = Math.max((slot - groupPad * 2) / nBars - 1, 2);
  const labelStride = Math.ceil(data.length / 8);

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }} onMouseLeave={() => setHover(null)}>
      {[0, maxVal * 0.5, maxVal].map((t, i) => (
        <g key={i}>
          <line x1={padLeft} y1={yAt(t)} x2={w - 10} y2={yAt(t)} stroke="var(--rule)" strokeWidth="1" />
          <text x={padLeft - 6} y={yAt(t) + 3} textAnchor="end" fontSize="10" fill="var(--ink-3)" fontFamily="JetBrains Mono">{Math.round(t)}</text>
        </g>
      ))}
      {goalLines.map((gl, gi) => {
        const y = yAt(gl.value);
        // Stagger labels horizontally so lines at the same height don't collide.
        const lx = padLeft + 4 + gi * Math.min(150, cw / Math.max(goalLines.length, 1));
        return (
          <g key={gi}>
            <line x1={padLeft} y1={y} x2={w - 10} y2={y} stroke={gl.color || 'var(--good)'} strokeWidth="1.5" strokeDasharray="4 3" />
            <text x={lx} y={y - 3} fontSize="9" fill={gl.color || 'var(--good)'} fontFamily="JetBrains Mono">{gl.label}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const gx = padLeft + i * slot + groupPad;
        return (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {d.bars.map((b, bi) => {
              const bh = ((b.v || 0) / maxVal) * ch;
              return <rect className="mfa-bar" key={bi} x={gx + bi * (barW + 1)} y={yAt(b.v || 0)} width={barW} height={bh} fill={b.color} rx={2} opacity="0.85" />;
            })}
            {i % labelStride === 0 && (
              <text x={gx + (nBars * (barW + 1)) / 2} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--ink-3)" fontFamily="Inter">{d.label}</text>
            )}
          </g>
        );
      })}
      {hover !== null && (() => {
        const d = data[hover];
        const gx = padLeft + hover * slot + groupPad;
        const txW = 86, txH = 16 + d.bars.length * 14;
        const txX = Math.min(gx, w - txW - 6);
        const minBarY = Math.min(...d.bars.map(b => yAt(b.v || 0)));
        const ty = Math.max(minBarY - txH - 4, 2);
        return (
          <g>
            <rect x={txX} y={ty} width={txW} height={txH} rx="5" fill="var(--ink)" />
            {d.bars.map((b, bi) => (
              <text key={bi} x={txX + txW / 2} y={ty + 14 + bi * 14} textAnchor="middle" fontSize="10" fill="var(--bg)" fontFamily="JetBrains Mono">
                {b.label}: {Math.round(b.v || 0)}{unit}
              </text>
            ))}
          </g>
        );
      })()}
    </svg>
  );
}

Object.assign(window, {
  Delta, MetricNum, Tabs, TfTabs, ActivityRings, ProgressArc,
  Sparkline, LineChart, BarChart, DualLineChart, RangeBand,
  GroupedBars, HBarList,
  MacroBar, ECGTrace, SleepStack, HBar, StatCard, PageHeader, SetsReps,
  MultiRingChart, StackedBarChart, DualBarChart, StackedDualBarChart, PeriodNav, MuscleHeatmap,
  BandedLineChart, CorrelationScatter, CenteredBar, DualAxisLineChart, FlipCard, FlipDesc,
  GroupedBarChart,
});
