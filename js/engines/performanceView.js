/* ================================================================
   PERFORMANCE VIEW — המספרים של מסך "ביצועים מול מדד". טהור, נבדק ב-node.
   (יועד, 23.12.2026 — ניקוי המסך בשפה של תחקיר המסחר.)

     returnLines — תשואה וירידה מהשיא באחוזים, לתיק (TWR, מ-drawdown.js)
                   ולניירות להשוואה, על אותם ימים ומאותה נקודת פתיחה.
     topEdges    — הניירות שהזיזו הכי הרבה את הפער מול המדד, והשאר בשורה אחת.
                   סכום השורות = הפער כולו.
   ================================================================ */
import { closeAt } from './series.js';

/* תחילת הטווח שבוחרים במסך: '1M' · '3M' · 'YTD' · 'ALL'. last = היום האחרון בנתונים. */
export function rangeStart(range, last) {
  if (range === 'ALL') return '0000';
  if (range === 'YTD') return `${last.slice(0, 4)}-01-01`;
  const d = new Date(`${last}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - (range === '1M' ? 1 : 3));
  return d.toISOString().slice(0, 10);
}

/* points = pnlDrawdown(...) · closes = [{date, close}] · טווח [from, to].
   הבסיס = היום שלפני הטווח (או היום הראשון), לשני הצדדים. */
export function returnLines(points, closesBySym, from = '0000', to = '9999') {
  const inR = (points || []).filter(p => p.time >= from && p.time <= to);
  if (!inR.length) return { days: [], portfolio: null, others: {} };
  const before = [...points].reverse().find(p => p.time < from) || null;
  const base = before || inR[0];
  const line = f => inR.map(p => ({ time: p.time, value: f(p) }));
  const portfolio = { ret: line(p => (p.index / base.index - 1) * 100), dd: line(p => p.ddPct) };
  const others = {};
  Object.entries(closesBySym || {}).forEach(([sym, closes]) => {
    /* השיא של הנייר נמדד מאז שהתיק קיים, כמו השיא של התיק */
    const start = closeAt(closes, base.time);
    let peak = 0;
    const px = new Map();
    points.forEach(p => { const c = closeAt(closes, p.time); if (c) { peak = Math.max(peak, c); px.set(p.time, { c, dd: (c / peak - 1) * 100 }); } });
    const have = inR.filter(p => px.has(p.time));
    if (!have.length) return;
    const b = start || px.get(have[0].time).c;
    others[sym] = { ret: have.map(p => ({ time: p.time, value: (px.get(p.time).c / b - 1) * 100 })), dd: have.map(p => ({ time: p.time, value: px.get(p.time).dd })) };
  });
  return { days: inR.map(p => p.time), portfolio, others };
}

/* bySymbol = efficiency().bySymbol → { up, down, rest: { count, edge } | null, max } */
export function topEdges(bySymbol, { up = 3, down = 4 } = {}) {
  const list = (bySymbol || []).map(s => ({ symbol: s.symbol, edge: s.edge, incomplete: !!s.incomplete }));
  const ups = list.filter(s => s.edge > 0).sort((a, b) => b.edge - a.edge).slice(0, up);
  const downs = list.filter(s => s.edge < 0).sort((a, b) => a.edge - b.edge).slice(0, down);
  const shown = new Set([...ups, ...downs].map(s => s.symbol));
  const others = list.filter(s => !shown.has(s.symbol));
  const rest = others.length ? { count: others.length, edge: others.reduce((a, s) => a + s.edge, 0) } : null;
  const max = Math.max(0, ...[...ups, ...downs, ...(rest ? [rest] : [])].map(s => Math.abs(s.edge)));
  return { up: ups, down: downs, rest, max };
}
