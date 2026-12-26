// Small building blocks shared by the panels: icons, figures, questions with their answer, rules with their source.
import { esc } from './charts.js';
import { cap, dot, val, sourcesOf, STATE } from './explain.js';

export const $ = (q, root = document) => root.querySelector(q), $$ = (q, root = document) => [...root.querySelectorAll(q)];
export const NB = '\u00a0';
const nfs = new Map();
export const num = (x, d = 0) => { if (!nfs.has(d)) nfs.set(d, new Intl.NumberFormat('en', { minimumFractionDigits: d, maximumFractionDigits: d })); return nfs.get(d).format(x); };
// as many decimals as the value needs, at most d
export const n = (x, d = 1) => num(+(+x).toFixed(d), Math.min(d, (String(+(+x).toFixed(d)).split('.')[1] || '').length));
export const mm = (x, d) => n(x, d ?? (Math.abs(x) >= 100 ? 0 : 1)) + NB + 'mm';
export const plural = (k, one, many = one + 's') => `${num(k)} ${k === 1 ? one : many}`;
export const list = L => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`);
// text for the page: a number keeps its unit on the same line. attr: the value of an attribute, exactly as it is
const UNIT = /(\d) (?=(?:mm²?|µm|kN|MPa|kg|g|t|%|°)(?![\w²]))/g;
export const clean = s => esc(String(s ?? '').replace(UNIT, `$1${NB}`)), attr = s => esc(String(s ?? ''));

// ---------- icons: 24 px grid, one stroke ----------
const PATH = {
  yes: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>', if: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>', ask: '<circle cx="12" cy="12" r="10"/><path d="M9.2 9.3a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.4-2.8 4M12 17.4h.01"/>', no: '<path d="M8.5 2h7L22 8.5v7L15.5 22h-7L2 15.5v-7z"/><path d="m15 9-6 6M9 9l6 6"/>',
  critical: '<path d="M8.5 2h7L22 8.5v7L15.5 22h-7L2 15.5v-7z"/><path d="m15 9-6 6M9 9l6 6"/>', major: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>', minor: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  good: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>', warn: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>', bad: '<path d="M8.5 2h7L22 8.5v7L15.5 22h-7L2 15.5v-7z"/><path d="m15 9-6 6M9 9l6 6"/>',
  open: '<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>', next: '<path d="m9 5 7 7-7 7"/>', prev: '<path d="m15 5-7 7 7 7"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/>', shop: '<path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/>', book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M19 19v2H6"/>', down: '<path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/>', plus: '<path d="M12 5v14M5 12h14"/>', tick: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  delta: '<path d="M12 4.5 21 20H3z"/>', part: '<path d="M3 17h10l4-4V5"/><path d="M3 17v2h11l5-5V5h-2"/>', findings: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M9 11h6M9 15.5h4"/>', material: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5"/>', process: '<path d="M5 20v-8M12 20V4M19 20v-5"/><path d="M2 20h20"/>', strip: '<path d="M2 7h20v10H2z"/><circle cx="6.5" cy="12" r="1.6"/><path d="M11.5 7v10M17 7v3M17 14v3"/>', die: '<path d="M4 3h16v4H4zM4 17h16v4H4z"/><path d="M8 7v5h8V7M8 17v-2M16 17v-2"/>', meeting: '<path d="M21 14a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z"/><path d="M9 8.5h7M9 12h4"/>',
};
export const icon = (id, size = 20, color = 'currentColor', label = '') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${clean(label)}"` : 'aria-hidden="true"'}>${PATH[id] || ''}</svg>`;
export const TONE = { yes: 'var(--good)', if: 'var(--warn)', ask: 'var(--accent)', no: 'var(--bad)' };
export const SEV = { critical: { word: 'Has to change', color: 'var(--bad)', cls: 'crit' }, major: { word: 'Has to change', color: 'var(--bad)', cls: 'crit' }, ask: { word: 'Ask tooling', color: 'var(--accent)', cls: 'ask' }, minor: { word: 'Better to change', color: 'var(--warn)', cls: 'minor' }, info: { word: 'Good to know', color: 'var(--ink-3)', cls: 'info' } };
export const stateMark = st => icon(st, 20, `var(--${st})`, STATE[st]);

// ---------- figures ----------
export const stat = ([b, u, s]) => `<div class="fig"><b${String(b).length > 13 ? ' class="long"' : ''}>${clean(b)}${u ? (u === '°' ? '°' : u === '%' ? `<small>${NB}%</small>` : `<small>${NB}${clean(u)}</small>`) : ''}</b><span>${clean(s)}</span></div>`;
export const figures = L => `<div class="figs">${L.filter(Boolean).map(stat).join('')}</div>`;
export const facts = L => `<dl class="facts">${L.filter(Boolean).map(([k, v]) => `<div><dt>${clean(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

// ---------- questions and rules ----------
export const source = ids => sourcesOf(ids).map(s => (s.u ? `<a href="${s.u}" target="_blank" rel="noopener">${clean(s.t)}</a>` : clean(s.t))).join('; ');
// one line of reasoning: what, how much, the rule, the numbers in it, why it matters, who says so
export const ruleHtml = r => `<li class="rule"><div><b>${clean(r.name)}</b><span class="num">${clean(val(r))}</span></div><p>${clean(dot(cap(r.how)))}${r.sub && r.sub !== r.how ? ` <span class="calc">${clean(r.sub)}</span>` : ''}</p>${r.why ? `<p>${clean(r.why)}</p>` : ''}<p class="src">${source(r.src)}</p></li>`;
// a question whose short answer is always visible; how it was found opens
export const qa = (q, a, body, key = q) => `<details class="qa" data-k="${clean(key)}"><summary><span><b>${clean(q)}</b><em>${clean(a)}</em></span></summary><div>${body}</div></details>`;
export const whyHtml = L => L.map(r => qa(r.q, r.a, `<p>${clean(r.how)}</p>${r.src ? `<p class="src">${source(r.src)}</p>` : ''}`)).join('');
export const fold = (title, body, key = title, open = false, cls = '') => `<details class="more ${cls}" data-k="${clean(key)}"${open ? ' open' : ''}><summary>${clean(title)}</summary><div>${body}</div></details>`;
// "in CAD: now … needs …"
export function cadLine(c) {
  if (!c || c.need == null) return ''; const f = x => n(x, Math.abs(x) < 0.1 ? 3 : 2) + NB + 'mm';
  return `<div class="cad"><span>${c.tol ? 'Tolerance on the drawing' : 'Dimension in CAD'}</span><b>${clean(c.what)}</b><p>${c.now != null ? `<i>now</i> ${f(c.now)} ` : ''}<i>${c.exact ? 'needs exactly' : c.most ? 'needs at most' : 'needs at least'}</i> <strong>${f(c.need)}</strong></p></div>`;
}
export const seg = (name, opts, value, label) => `<div class="seg" role="group" aria-label="${clean(label || name)}">${opts.map(([v, t]) => `<button type="button" data-act="${name}" data-v="${attr(v)}" aria-pressed="${String(v) === String(value)}">${clean(t)}</button>`).join('')}</div>`;
export const field = (id, label, value, unit = '', x = {}) => `<label class="fld"><span>${clean(label)}</span><span class="field"><input data-f="${attr(id)}" type="${x.text ? 'text' : 'number'}" ${x.text ? '' : `inputmode="decimal" step="${x.step || 'any'}" ${x.min != null ? `min="${x.min}"` : ''}`} value="${attr(value ?? '')}" placeholder="${clean(x.ph || '')}">${unit ? `<span class="unit">${clean(unit)}</span>` : ''}</span>${x.err ? `<span class="hint err">${clean(x.err)}</span>` : x.hint ? `<span class="hint">${clean(x.hint)}</span>` : ''}</label>`;
export const numberOf = el => { const v = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(v) ? v : null; };
