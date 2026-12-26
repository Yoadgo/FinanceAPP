/* מפת המסכים: לשוניות, מתג, וקישורים ישנים */
import { section, ok, eq } from './lib.mjs';
import { WORLDS, parseHash } from '../js/core/routes.js';

section('ניווט');
WORLDS.filter(w => w.tabs).forEach(w => {
  ok(w.subs.every(s => w.tabs.some(t => t.id === s.tab)), `${w.id}: לכל מסך יש לשונית`);
  ok(w.tabs.every(t => w.subs.some(s => s.tab === t.id)), `${w.id}: אין לשונית ריקה`);
});
const at = h => { const { world, sub } = parseHash(h); return `${world.id}/${sub && sub.id}`; };
eq(at('#/spend/loans'), 'save/loans', 'קישור ישן להלוואות');
eq(at('#/spend/loans/abc'), 'save/loans', 'קישור ישן להלוואה אחת');
eq(at('#/invest'), 'invest/holdings', 'ברירת המחדל בהשקעות');
eq(at('#/spend/breakdown/2026-11'), 'spend/breakdown', 'קישור לחודש');
