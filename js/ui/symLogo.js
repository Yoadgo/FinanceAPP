/* ================================================================
   SYM LOGO — הסמל של נייר, אותו אחד בכל מסך. נייר בלי קובץ = אותיות.
   ================================================================ */
import { h } from './dom.js';
import { logoUrl } from '../core/companies.js';

export const symLogo = (sym, cls = '') => { const url = logoUrl(sym); return h('span', { class: cls ? `st-logo ${cls}` : 'st-logo', 'aria-hidden': 'true' }, url ? h('img', { src: url, alt: '' }) : sym.slice(0, cls ? 2 : 4)); };
