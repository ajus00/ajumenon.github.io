// Small SVG chart kit: line charts with linear/log axes, markers, hover crosshair and tooltip, drawn at real width.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

function niceTicks(min, max, n = 5) {
  const span = max - min; if (!(span > 0)) return [min];
  const raw = span / n; const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const out = []; for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
function logTicks(min, max) {
  const out = []; for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= min * 0.999 && v <= max * 1.001) out.push(v); }
  return out;
}
// drop tick labels that would collide at narrow widths (log axes keep decades first)
const textW = (str, px = 6.6) => String(str).length * px;
function thinTicks(ticks, sx, f, log) {
  const fits = arr => arr.every((v, i) => i === 0 || sx(v) - sx(arr[i - 1]) >= (textW(f(v)) + textW(f(arr[i - 1]))) / 2 + 8);
  if (fits(ticks)) return ticks;
  if (log) {
    const mant = v => Math.round(v / 10 ** Math.floor(Math.log10(v) + 1e-9));
    for (const keep of [[1, 5], [1]]) { const a = ticks.filter(v => keep.includes(mant(v))); if (fits(a)) return a; }
    let a = ticks.filter(v => mant(v) === 1); while (a.length > 2 && !fits(a)) a = a.filter((_, i) => i % 2 === 0); return a;
  }
  let a = ticks; while (a.length > 2 && !fits(a)) a = a.filter((_, i) => i % 2 === 0); return a;
}
const defFmt = v => { const a = Math.abs(v); if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M'; if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k'; if (a >= 10) return v.toFixed(0); if (a >= 1) return v.toFixed(1).replace(/\.0$/, ''); if (a === 0) return '0'; return v.toPrecision(2).replace(/0+$/, '').replace(/\.$/, ''); };

export function lineChart(host, cfg) {
  host._cfg = cfg;
  if (!host._ro) { host._ro = new ResizeObserver(() => { const w = host.clientWidth; if (w && w !== host._w) draw(host); }); host._ro.observe(host); }
  draw(host);
}
function draw(host) {
  const cfg = host._cfg; const W = host.clientWidth || 600; host._w = W; const H = cfg.height || 300;
  const m = { l: cfg.padLeft || 56, r: 18, t: 30, b: 46 };
  let pw = Math.max(40, W - m.l - m.r), ph = H - m.t - m.b;
  if (cfg.square) { const sq = Math.min(pw, ph); m.l += (pw - sq) / 2; pw = sq; ph = sq; }
  const ax = cfg.x, ay = cfg.y;
  const sx = ax.log ? v => m.l + (Math.log10(v) - Math.log10(ax.min)) / (Math.log10(ax.max) - Math.log10(ax.min)) * pw : v => m.l + (v - ax.min) / (ax.max - ax.min) * pw;
  const sy = ay.log ? v => m.t + ph - (Math.log10(Math.max(v, ay.min * 1e-3)) - Math.log10(ay.min)) / (Math.log10(ay.max) - Math.log10(ay.min)) * ph : v => m.t + ph - (v - ay.min) / (ay.max - ay.min) * ph;
  const ix = ax.log ? px => 10 ** (Math.log10(ax.min) + (px - m.l) / pw * (Math.log10(ax.max) - Math.log10(ax.min))) : px => ax.min + (px - m.l) / pw * (ax.max - ax.min);
  const fx = ax.fmt || defFmt, fy = ay.fmt || defFmt;
  const xt = thinTicks(ax.ticks || (ax.log ? logTicks(ax.min, ax.max) : niceTicks(ax.min, ax.max, Math.max(3, Math.round(pw / 90)))), sx, fx, ax.log);
  const yt = ay.ticks || (ay.log ? logTicks(ay.min, ay.max) : niceTicks(ay.min, ay.max, Math.max(3, Math.round(ph / 55))));
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.aria || '')}" style="display:block;overflow:visible">`;
  s += `<defs><clipPath id="${host.id}-clip"><rect x="${m.l}" y="${m.t - 4}" width="${pw}" height="${ph + 8}"/></clipPath></defs>`;
  // grid
  for (const v of yt) { const y = sy(v); if (y < m.t - 1 || y > m.t + ph + 1) continue; s += `<line x1="${m.l}" x2="${m.l + pw}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="1"/><text x="${m.l - 8}" y="${y}" dy="0.32em" text-anchor="end" class="tk">${esc(fy(v))}</text>`; }
  for (const v of xt) { const x = sx(v); if (x < m.l - 1 || x > m.l + pw + 1) continue; s += `<line x1="${x}" x2="${x}" y1="${m.t + ph}" y2="${m.t + ph + 5}" stroke="var(--ink-3)" stroke-width="1"/><text x="${x}" y="${m.t + ph + 20}" text-anchor="middle" class="tk">${esc(fx(v))}</text>`; }
  s += `<line x1="${m.l}" x2="${m.l + pw}" y1="${m.t + ph}" y2="${m.t + ph}" stroke="var(--ink-3)" stroke-width="1"/>`;
  if (ax.label) s += `<text x="${m.l + pw}" y="${H - 6}" text-anchor="end" class="al">${esc(ax.label)}</text>`;
  if (ay.label) s += `<text x="${Math.max(0, m.l - 48)}" y="14" class="al" text-anchor="start">${esc(ay.label)}</text>`;
  s += `<g clip-path="url(#${host.id}-clip)">`;
  for (const a of cfg.areas || []) s += `<path d="${a.pts.map((p, i) => (i ? 'L' : 'M') + sx(p[0]).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join('')}Z" fill="${a.fill}" stroke="none"/>`;
  for (const v of cfg.vlines || []) { const x = sx(v.x); s += `<line x1="${x}" x2="${x}" y1="${m.t}" y2="${m.t + ph}" stroke="${v.color || 'var(--ink-3)'}" stroke-width="${v.width || 1}" stroke-dasharray="${v.dash || '4 4'}"/>`; }
  for (const se of cfg.series) { const d = se.pts.filter(p => isFinite(p[0]) && isFinite(p[1])).map((p, i) => (i ? 'L' : 'M') + sx(p[0]).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join(''); s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.width || 2}" stroke-linejoin="round" stroke-linecap="round"${se.dash ? ` stroke-dasharray="${se.dash}"` : ''}${se.opacity ? ` opacity="${se.opacity}"` : ''}/>`; }
  s += `</g>`;
  for (const v of cfg.vlines || []) if (v.label) { const x = sx(v.x), left = x > m.l + pw - 90; s += `<text x="${left ? x - 6 : x + 6}" y="${m.t + 12}"${left ? ' text-anchor="end"' : ''} class="al" style="fill:var(--ink-2)">${esc(v.label)}</text>`; }
  for (const k of cfg.marks || []) { const x = sx(k.x), y = sy(k.y); if (!isFinite(x) || !isFinite(y)) continue; s += `<circle cx="${x}" cy="${y}" r="${k.r || 5}" fill="${k.color || 'var(--accent)'}" stroke="var(--surface)" stroke-width="2"/>`; if (k.label && k.show !== false) { let lx = x + (k.dx ?? 9), anc = k.anchor || 'start'; if (anc === 'start' && lx + textW(k.label, 7) > W - 2) { lx = x - Math.abs(k.dx ?? 9); anc = 'end'; } if (anc === 'end' && lx - textW(k.label, 7) < 2) { lx = x + Math.abs(k.dx ?? 9); anc = 'start'; } s += `<text x="${lx}" y="${y + (k.dy ?? -8)}" class="ml" text-anchor="${anc}">${esc(k.label)}</text>`; } }
  for (const l of cfg.labels || []) { let x = sx(l.x); const y = sy(l.y); const tw = textW(l.text, 7); if ((l.anchor || 'start') === 'start') x = Math.max(m.l + 2, Math.min(x, W - 4 - tw)); else if (l.anchor === 'end') x = Math.max(x, Math.min(W - 4, tw + 4)); s += `<text x="${x}" y="${y}" class="ml" ${l.anchor ? `text-anchor="${l.anchor}"` : ''} style="fill:var(--ink-2)">${esc(l.text)}</text>`; }
  s += `<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${m.t + ph}" stroke="var(--ink-2)" stroke-width="1" visibility="hidden"/><g class="xd"></g>`;
  s += `</svg>`;
  let legend = '';
  if (cfg.legend !== false && cfg.series.filter(x => !x.noLegend).length > 1) legend = `<div class="legend">${cfg.series.filter(x => !x.noLegend).map(se => `<span><i style="background:${se.color};${se.dash ? 'background:none;border-top:2px dashed ' + se.color + ';height:0' : ''}"></i>${esc(se.name)}</span>`).join('')}</div>`;
  host.innerHTML = legend + `<div class="plot">${s}<div class="tip" hidden></div></div>`;
  const svg = host.querySelector('svg'), tip = host.querySelector('.tip'), xh = host.querySelector('.xh'), xd = host.querySelector('.xd');
  const interp = (pts, x) => { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if ((x >= a[0] && x <= b[0]) || (x <= a[0] && x >= b[0])) { const f = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]); return ay.log ? 10 ** (Math.log10(a[1]) + f * (Math.log10(b[1]) - Math.log10(a[1]))) : a[1] + f * (b[1] - a[1]); } } return null; };
  const move = (ev) => {
    const r = svg.getBoundingClientRect(); const px = ev.clientX - r.left, py = ev.clientY - r.top;
    if (px < m.l || px > m.l + pw || py < 0 || py > H) { leave(); return; }
    // nearest mark first
    let best = null, bd = 18;
    for (const k of cfg.marks || []) { const d = Math.hypot(sx(k.x) - px, sy(k.y) - py); if (d < bd) { bd = d; best = k; } }
    let rows = [], title = '';
    if (best) { title = best.tipTitle || best.label || ''; rows = best.tip || []; xh.setAttribute('visibility', 'hidden'); xd.innerHTML = ''; }
    else if (!cfg.noCrosshair) {
      const x = ix(px); xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.setAttribute('visibility', 'visible');
      title = cfg.tipTitle ? cfg.tipTitle(x) : fx(x);
      const vals = cfg.series.filter(se => !se.parametric && !se.noTip).map(se => ({ se, y: interp(se.pts, x) })).filter(o => o.y != null && isFinite(o.y));
      if (cfg.tipSort === 'asc') vals.sort((a, b) => a.y - b.y); else if (cfg.tipSort === 'desc') vals.sort((a, b) => b.y - a.y);
      rows = vals.map(o => [o.se.name, (cfg.tipFmt || fy)(o.y), o.se.color]);
      xd.innerHTML = vals.map(o => `<circle cx="${px}" cy="${sy(o.y)}" r="4" fill="${o.se.color}" stroke="var(--surface)" stroke-width="2"/>`).join('');
    } else { leave(); return; }
    if (!title && !rows.length) { leave(); return; }
    tip.innerHTML = `<b>${esc(title)}</b>` + rows.map(rw => `<div><i style="background:${rw[2] || 'var(--ink-3)'}"></i><span>${esc(rw[0])}</span><em>${esc(rw[1])}</em></div>`).join('');
    tip.hidden = false; const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = px + 14; if (left + tw > W - 4) left = px - tw - 14; let top = py - th / 2; top = Math.max(0, Math.min(H - th, top));
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  };
  const leave = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); xd.innerHTML = ''; };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerleave', leave); svg.addEventListener('pointerdown', move);
}

// compact data table for a chart (the accessible view)
const isNum = c => /^[\d$−\-+.Ø~]|^V\d/.test(String(c).trim());
export function dataTable(head, rows) {
  const numCol = head.map((_, i) => i > 0 && rows.length > 0 && rows.every(r => r[i] == null || r[i] === '–' || isNum(r[i])));
  return `<div class="scroll"><table><thead><tr>${head.map((h, i) => `<th${numCol[i] ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${numCol[i] ? ' class="r"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
