/* ================================================================
   LOTS — הקניות שעדיין מוחזקות (פרוסות FIFO פתוחות) של נייר בתיק אחד,
   עם שורת המקור. עבר לכאן ממסך האחזקות (22.12.2026) — מוצג בכרטיס הנייר.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { table } from '../../ui/components.js';
import { usd, qty as fq, pct, day, dirClass } from '../../core/format.js';

/* פרוסות FIFO פתוחות + שורות המקור שלהן */
export function lotsPanel(p, inv, price) {
  const buys = inv.rows.filter(r => r.Portfolio === p.portfolio && String(r.Symbol).toUpperCase() === p.symbol && r.subCategory === 'BUY_STOCK');
  return h('div', { style: { display: 'grid', gap: '8px', maxHeight: '340px', overflowY: 'auto' } },
    h('span', { class: 'eyebrow' }, `${p.portfolio} · ${p.lots.length} קניות פתוחות`),
    table({
      columns: [
        { key: 'date', label: 'תאריך קנייה', render: l => num(day(l.date)) },
        { key: 'qty', label: 'כמות פתוחה', num: true, render: l => num(fq(l.qty)) },
        { key: 'cps', label: 'מחיר קנייה', num: true, render: l => num(usd(l.costPerShare, { digits: 2 })) },
        { key: 'cost', label: 'עלות', num: true, render: l => num(usd(l.qty * l.costPerShare)) },
        { key: 'now', label: 'שווי היום', num: true, render: l => num(price === null ? '—' : usd(l.qty * price)) },
        { key: 'gain', label: 'רווח', num: true, render: l => (price === null ? '—' : num(pct((price / l.costPerShare - 1) * 100), dirClass(price - l.costPerShare))) },
        { key: 'src', label: 'מקור', render: l => {
          const src = buys.filter(b => b.Date === l.date).map(b => b._src && b._src.sheetRow).filter(Boolean);
          return src.length ? `גיליון, שורה ${src.join(', ')}` : '—';
        } },
      ],
      rows: p.lots.map((l, i) => ({ ...l, id: i })),
    }));
}
