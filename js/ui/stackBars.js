/* ================================================================
   STACK BARS — עמודה לכל תקופה, מחולקת לצבעים. HTML ולא SVG: כל
   עמודה היא כפתור אמיתי (מקלדת, קורא מסך), והרוחב מסתדר לבד.
   הרבה תקופות → נגלל לצד ונפתח על החדשות.
   ================================================================ */
import { h } from './dom.js';
import { showTip, hideTip } from './tip.js';
import { switched } from './motion.js';

function step(max, n = 4) {
  const raw = max / n, pow = 10 ** Math.floor(Math.log10(raw)), m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
}

/* items: [{ key, label, name, total, parts: { מפתח: סכום } }] · order: סדר המפתחות מלמטה למעלה
   color(k) · line = { value, label } קו ממוצע
   לכל item, לא חובה: mark = קו קצר על העמודה (הכנסה מול הוצאה) · foot = { text, cls } מתחת לשם
   tip = { name(k), format, total, mark } לכרטיס הריחוף: total / mark = שם השורה, לא חובה
   from: 'start' = נפתח על התקופה הראשונה (לוח שמסתכל קדימה) */
export function stackBars({ items, order, color, format, selected = null, line = null, onPick, onHover, label, from = 'end', tip = null }) {
  const sums = items.map(i => order.reduce((a, k) => a + Math.max(0, i.parts[k] || 0), 0));
  const max = Math.max(1, ...sums, ...items.map(i => i.mark || 0), line ? line.value : 0);
  const st = step(max), top = Math.ceil((max * 1.08) / st) * st;
  const at = v => `${(v / top) * 100}%`;
  const ticks = [];
  for (let i = 0; i * st <= top + 1e-9; i++) ticks.push(i * st);
  const cols = items.map((it, i) => h('button', {
    type: 'button', class: `sb-col${it.key === selected ? ' on' : ''}`, 'aria-pressed': String(it.key === selected),
    'aria-label': `${it.name}: ${format(it.total)}`, onclick: () => onPick(it.key),
    onpointerenter: () => onHover(it.key), onfocus: () => onHover(it.key),
    onpointermove: e => { if (tip && e.pointerType === 'mouse') showTip(e.clientX, e.clientY, it.name, [
      ...(tip.mark && it.mark ? [{ color: '--fg', label: tip.mark, text: tip.format(it.mark) }] : []),
      ...order.filter(k => (it.parts[k] || 0) > 0).reverse().map(k => ({ color: color(k), label: tip.name(k), text: tip.format(it.parts[k]) })),
      ...(tip.total ? [{ color: '', label: tip.total, text: tip.format(it.total) }] : [])]); },
  }, h('span', { class: 'sb-area' },
    /* קו ההכנסה קרוב מדי מעל העמודה → הסכום עולה מעליו, במקום לכסות אותו */
    h('span', { class: 'sb-total', style: { bottom: at(it.mark > sums[i] && it.mark - sums[i] < top * 0.15 ? it.mark : sums[i]) } }, format(it.total)),
    h('span', { class: 'sb-stack', style: { height: at(sums[i]) } },
      order.filter(k => (it.parts[k] || 0) > 0).map(k => h('i', { style: { flexGrow: String(it.parts[k]), background: color(k) } })).reverse()),
    it.mark ? h('span', { class: 'sb-mark', style: { bottom: at(it.mark) } }) : null),
  h('span', { class: 'sb-label' }, it.label), it.foot ? h('span', { class: `sb-foot ${it.foot.cls || ''}` }, it.foot.text) : null));
  const scroll = h('div', { class: 'sb-scroll', onpointerleave: () => { onHover(null); hideTip(); } }, h('div', { class: 'sb-cols' },
    h('div', { class: 'sb-grid', 'aria-hidden': 'true' }, ticks.map(t => h('i', { style: { bottom: at(t) } })), line ? h('b', { style: { bottom: at(line.value) } }) : null), cols));
  if (from === 'end') requestAnimationFrame(() => { scroll.scrollLeft = scroll.scrollWidth; });
  return h('div', { class: ['sb', selected && 'picked', switched() && 'grow'].filter(Boolean).join(' '), role: 'group', 'aria-label': label },
    h('div', { class: 'sb-axis', 'aria-hidden': 'true' }, ticks.map(t => h('span', { style: { bottom: at(t) } }, format(t)))),
    scroll,
    line ? h('div', { class: 'sb-line' }, h('span', { style: { bottom: at(line.value) } }, line.label, h('b', null, format(line.value)))) : null);
}
