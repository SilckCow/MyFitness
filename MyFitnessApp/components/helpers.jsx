// UI-only utilities. All domain aggregation is pre-computed in health_analyzer
// and read directly from window.APP_DATA. This module contains only:
//   • accessor (D_)                — sugar for window.APP_DATA
//   • series()                     — reshape {date,value}|{date,mean} → {date,v}
//   • fmt                          — formatters (dates, numbers)
//   • sliceAtOffset()              — UI windowing for period navigation
//   • ACT_LABEL                    — activity-type display labels

const D_ = () => window.APP_DATA;

// Get a metric series for a timeframe. tf: 'D' | 'W' | 'M'
function series(key, tf, field = 'value') {
  const m = D_().metrics[key];
  if (!m || !m[tf]) return [];
  return m[tf].map(r => ({ date: r.date, v: r[field] }));
}

// Formatters
const fmt = {
  int: (n) => n == null ? '—' : Math.round(n).toLocaleString('it'),
  dec1: (n) => n == null ? '—' : Number(n).toFixed(1),
  dec2: (n) => n == null ? '—' : Number(n).toFixed(2),
  km: (n) => n == null ? '—' : Number(n).toFixed(1),
  pct: (n) => n == null ? '—' : Math.round(n * 100) + '%',
  kcal: (n) => n == null ? '—' : Math.round(n).toLocaleString('it'),
  dayShort: (iso) => {
    if (!iso) return '';
    const d = new Date(iso + 'T12:00:00');
    return ['Dom','Lun','Mar','Mer','Gio','Ven','Sab'][d.getDay()] + ' ' + d.getDate();
  },
  dayInitial: (iso) => {
    if (!iso) return '';
    const d = new Date(iso + 'T12:00:00');
    return ['D','L','M','M','G','V','S'][d.getDay()];
  },
  weekLabel: (iso) => {
    const d = new Date(iso + 'T12:00:00');
    return `${d.getDate()}/${d.getMonth()+1}`;
  },
  monthLabel: (iso) => {
    const d = new Date(iso + 'T12:00:00');
    return ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'][d.getMonth()];
  },
  hourLabel: (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return String(d.getHours()).padStart(2, '0') + ':00';
  },
  dateOf: (iso) => {
    if (!iso) return '';
    return String(iso).slice(0, 10);
  },
};

// Slice array at a period offset: off=0 → last n; off=-1 → prev n; etc.
// step: how many items to shift per offset unit.
//   step=undefined or step=n → chunk mode (backward compat, used by Home).
//   step=1 → smooth sliding (used by detail pages).
function sliceAtOffset(arr, n, off, step) {
  if (!arr || !arr.length || n <= 0) return [];
  step = step || n;
  const absOff = Math.abs(Math.min(off || 0, 0));
  const end = arr.length - step * absOff;
  const start = end - n;
  if (end <= 0) return [];
  return arr.slice(Math.max(0, start), end);
}

const ACT_LABEL = {
  Walking: 'Camminata',
  Running: 'Corsa',
  Hiking: 'Escursionismo',
  TraditionalStrengthTraining: 'Palestra',
};

// Score series accessor: returns [{date, v}] from D_.scores[key][tf]
function scoreSeries(key, tf) {
  const s = D_().scores?.[key];
  if (!s || !s[tf]) return [];
  return s[tf].map(r => ({ date: r.date, v: r.value }));
}

// Training computed accessor
function trainingSeries(key, tf) {
  const s = D_().training_computed?.[key];
  if (!s || !s[tf]) return [];
  return s[tf].map(r => ({ date: r.date, v: r.value }));
}

// Latest value from a score series (daily)
function latestScore(key) {
  const arr = D_().scores?.[key]?.D;
  if (!arr || !arr.length) return null;
  return arr[arr.length - 1].value;
}

// Recovery score color
function recoveryColor(v) {
  if (v == null) return 'var(--ink-3)';
  if (v >= 67) return 'var(--good)';
  if (v >= 34) return 'var(--warn)';
  return 'var(--bad)';
}

// Recursively drop every dated record older than `start` (YYYY-MM-DD).
// - array items: dropped when their date/data field (or, for bare strings, the
//   string itself) is before `start`; surviving objects are filtered too.
// - object keys that look like dates (YYYY-MM-DD…) are dropped when before start.
// Backs the monitoring-start date on the goals page, which hides earlier data.
function deepDateFilter(v, start) {
  if (!start) return v;
  if (v == null) return v;
  if (Array.isArray(v)) {
    const out = [];
    for (const r of v) {
      if (typeof r === 'string') {
        if (/^\d{4}-\d{2}-\d{2}/.test(r) && r.slice(0, 10) < start) continue;
        out.push(r);
      } else if (r && typeof r === 'object' && !Array.isArray(r)) {
        const d = r.date || r.data;
        if (d && String(d).slice(0, 10) < start) continue;
        out.push(deepDateFilter(r, start));
      } else {
        out.push(deepDateFilter(r, start));
      }
    }
    return out;
  }
  if (typeof v === 'object') {
    const out = {};
    for (const k in v) {
      if (/^\d{4}-\d{2}-\d{2}/.test(k) && k.slice(0, 10) < start) continue;
      out[k] = deepDateFilter(v[k], start);
    }
    return out;
  }
  return v;
}

// Strip the derivation in parentheses from a weight string, keeping only the kg
// figure: "14kg (12.5+1.5 manubrio)" → "14kg"; "-" → "".
function kgOnly(raw) {
  if (!raw) return '';
  const s = String(raw).replace(/\s*\(.*?\)\s*/g, '').trim();
  return (s === '-' || s === '') ? '' : s;
}

// Numeric kg per set, parentheticals removed: "43kg(..)\45.5kg(..)" → [43, 45.5].
function kgSegments(raw) {
  if (!raw) return [];
  const s = String(raw).replace(/\([^)]*\)/g, '');
  const m = s.match(/\d+(?:[.,]\d+)?/g);
  return m ? m.map(x => parseFloat(x.replace(',', '.'))).filter(n => n > 0) : [];
}

// Reps per set parsed from the raw "Serie e Ripetizioni": "15\12\10" → [15,12,10],
// "10-8-6" → [10,8,6], "3x15" → [15,15,15]. Falls back to [reps] when unparseable.
function repsSegments(raw, fallbackReps) {
  if (raw) {
    const s = String(raw).trim();
    if (s.includes('\\')) {
      const parts = s.split('\\').map(p => {
        const m = p.match(/[xX]\s*(\d+)/) || p.match(/(\d+)\s*$/);
        return m ? parseInt(m[1], 10) : null;
      }).filter(x => x != null);
      if (parts.length) return parts;
    }
    const dash = s.split('-').map(x => x.trim());
    if (dash.length > 1 && dash.every(x => /^\d+$/.test(x))) return dash.map(Number);
    const mx = s.match(/^(\d+)\s*[xX]\s*(\d+)/);
    if (mx) return Array(parseInt(mx[1], 10)).fill(parseInt(mx[2], 10));
  }
  return (fallbackReps != null && fallbackReps > 0) ? [fallbackReps] : [];
}

// Heaviest single-set load of an exercise (kg).
function topKg(ex) {
  const k = kgSegments(ex && ex.weight_raw);
  return k.length ? Math.max(...k) : (ex && ex.weight_kg != null ? ex.weight_kg : null);
}

// Best estimated 1RM across sets via Epley: 1RM = kg × (1 + reps/30).
function best1RM(ex) {
  if (!ex) return null;
  const kgs = kgSegments(ex.weight_raw);
  if (!kgs.length) return null;
  const reps = repsSegments(ex.sets_reps_raw, ex.reps);
  let best = 0;
  kgs.forEach((kg, i) => {
    const r = reps[i] != null ? reps[i] : (reps[reps.length - 1] != null ? reps[reps.length - 1] : ex.reps);
    if (r > 0) best = Math.max(best, kg * (1 + r / 30));
  });
  return best || null;
}

Object.assign(window, {
  H: { series, fmt, sliceAtOffset, ACT_LABEL, scoreSeries, trainingSeries, latestScore, recoveryColor,
       deepDateFilter, kgOnly, kgSegments, repsSegments, topKg, best1RM },
});
