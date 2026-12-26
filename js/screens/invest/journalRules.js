/* ================================================================
   JOURNAL RULES — הכללים מול הטרייד שנבחר, במגירה שנפתחת משמאל.
   (יועד, 26.12.2026: לא בתוך עמוד הטרייד; "כפוף להמשך פיתוח".)
   המנוע: engines/tradeRules.js. כאן רק תצוגה, בלי כתיבה.
   ================================================================ */
import { h } from '../../ui/dom.js';
import { showSheet } from '../../ui/gestures.js';
import { tradeRules } from '../../engines/tradeRules.js';

const MARK = { ok: ['✓', 'עמד'], no: ['✗', 'לא עמד'], unknown: ['?', 'לא ידוע'], na: ['–', 'עוד לא רלוונטי'] };

export function openRules(t, D) {
  const root = document.getElementById('drawer-root'), rules = tradeRules(t, D.list), title = `הכללים: ${t.symbol}`;
  const leave = () => { hide(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', leave); };
  const onKey = e => { if (e.key === 'Escape') leave(); };
  const count = s => rules.filter(r => r.state === s).length, shut = h('button', { type: 'button', class: 'btn sm', onclick: leave }, 'סגירה');
  const body = h('div', { class: 'body' },
    h('p', { class: 'small' }, h('b', null, 'כפוף להמשך פיתוח. '), 'זו רשימת פתיחה: הכללים, הספים והניסוח באים מההמלצות של תחקיר 2026, ועוד לא אישרת אותם אחד אחד. הם ישתנו.'),
    rules.length ? [h('p', { class: 'small muted' }, `${count('ok')} עמד · ${count('no')} לא עמד · ${count('unknown') + count('na')} לא ידוע או עוד לא רלוונטי`),
      h('div', { class: 'jr-rule-list' }, rules.map(r => h('div', { class: `jr-rule ${r.state}` }, h('i', { title: MARK[r.state][1], 'aria-label': MARK[r.state][1] }, MARK[r.state][0]), h('b', null, r.label), h('small', null, r.text))))]
      : h('p', { class: 'small muted' }, t.pending ? 'הטרייד עוד מחכה לקנייה, ולכן אין מה לבדוק.' : 'הכללים הם של המסחר האקטיבי. הנייר הזה שייך לחלק אחר של התיק.'),
    h('p', { class: 'small muted' }, 'הבדיקה נשענת רק על מה שרשום ביומן ועל העסקאות מהקובץ. מה שלא נרשם מסומן "לא ידוע", ולא מנחשים.'));
  const hide = showSheet(root, h('div', { class: 'drawer-backdrop', onclick: leave }), h('aside', { class: 'drawer from-end jr-rules', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', null, h('h2', null, title), shut), body), leave);
  document.addEventListener('keydown', onKey); window.addEventListener('hashchange', leave);
  shut.focus({ preventScroll: true });
}
