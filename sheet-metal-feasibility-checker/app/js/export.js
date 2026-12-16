// Hand-off files: flat pattern SVG (mm), DXF text, change list CSV, report HTML, JSON summary, Claude context.
import { G } from './geom2d.js';
import { esc } from './charts.js';

const r3 = x => Math.round(x * 1000) / 1000;
const money = (x, cur = 'USD') => new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: x < 10 ? 2 : 0 }).format(x);

export function flatSvgFile(res) {
  const d = res.design; const outer = d.outer[0].pts; const bb = G.bbox(outer); const m = 5;
  const W = bb.w + 2 * m, H = bb.h + 2 * m; const X = p => r3(p[0] - bb.x0 + m), Y = p => r3(bb.y1 - p[1] + m);
  const path = P => P.map((p, i) => (i ? 'L' : 'M') + X(p) + ' ' + Y(p)).join(' ') + ' Z';
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${r3(W)}mm" height="${r3(H)}mm" viewBox="0 0 ${r3(W)} ${r3(H)}">\n`;
  s += `<title>Flat pattern, ${r3(res.t)} mm ${esc(res.mat.name)}</title>\n<g id="CUT" fill="none" stroke="#000" stroke-width="0.1">\n<path d="${path(outer)}"/>\n${d.inner.map(h => `<path d="${path(h.pts)}"/>`).join('\n')}\n</g>\n`;
  for (const dir of ['up', 'down']) {
    const bs = d.bends.filter(b => b.direction === dir); if (!bs.length) continue;
    s += `<g id="BEND_${dir.toUpperCase()}" fill="none" stroke="${dir === 'up' ? '#0050c8' : '#c83200'}" stroke-width="0.1" stroke-dasharray="${dir === 'up' ? '4 1.5' : '1 1'}">\n`;
    for (const b of bs) { const c = b.center; s += `<line x1="${X(c[0])}" y1="${Y(c[0])}" x2="${X(c[1])}" y2="${Y(c[1])}"><title>Bend ${b.id + 1} ${dir} ${r3(b.angle)}° R${r3(b.R)}</title></line>\n`; }
    s += `</g>\n`;
  }
  return s + `</svg>\n`;
}

export function flatDxf(res) {
  const d = res.design; const L = [];
  const add = (...a) => L.push(...a.map(String));
  add(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  add(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const [n, c] of [['CUT', 7], ['BEND_UP', 5], ['BEND_DOWN', 1]]) add(0, 'LAYER', 2, n, 70, 0, 62, c, 6, n === 'CUT' ? 'CONTINUOUS' : 'DASHED');
  add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const line = (lay, a, b) => add(0, 'LINE', 8, lay, 10, r3(a[0]), 20, r3(a[1]), 30, 0, 11, r3(b[0]), 21, r3(b[1]), 31, 0);
  for (const P of [d.outer[0].pts, ...d.inner.map(h => h.pts)]) for (let i = 0; i < P.length; i++) line('CUT', P[i], P[(i + 1) % P.length]);
  for (const b of d.bends) line(b.direction === 'up' ? 'BEND_UP' : 'BEND_DOWN', b.center[0], b.center[1]);
  add(0, 'ENDSEC', 0, 'EOF');
  return L.join('\n') + '\n';
}

export function changesCsv(app) {
  const rows = [['#', 'Change', 'Reason (finding)', 'Rule', 'Severity']];
  app.mods.forEach((m, i) => rows.push([i + 1, m.label, m.title, m.src || '', m.sev || '']));
  return rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
}

export function summaryJson(app) {
  const r = app.res; if (!r || !r.ok) return { file: app.fileName, verdict: r && r.verdict, issues: r && r.issues.map(i => ({ severity: i.sev, title: i.title })) };
  const best = r.rec.best ? r.rec.best.o : null;
  return {
    file: app.fileName, material: r.mat.name, thickness_mm: r.t, annual_volume: app.set.volume,
    verdict: { score: r.verdict.score, label: r.verdict.label },
    findings: r.issues.map(i => ({ severity: i.sev, title: i.title, detail: i.detail, rule: i.src, fixes: (i.fixes || []).map(f => f.label) })),
    applied_changes: app.mods.map(m => m.label),
    flat_blank_mm: [r3(r.meas.bbox.w), r3(r.meas.bbox.h)], net_area_mm2: Math.round(r.meas.area), cut_length_mm: Math.round(r.meas.cut),
    bends: r.design.bends.map(b => ({ n: b.id + 1, direction: b.direction, angle_deg: r3(b.angle), inside_radius_mm: r3(b.R), k_factor: r3(b.K), bend_allowance_mm: r3(b.BA), length_mm: r3(b.length) })),
    drawn: r.ctx.draw ? { punch_diameter_mm: r3(r.ctx.draw.d), blank_diameter_mm: r.ctx.draw.Dblank, draw_ratio: r3(r.ctx.draw.beta), draws: r.ctx.draw.stages.length, ldr: r3(r.ctx.draw.ldr) } : null,
    recommended_process: best ? { name: best.name, unit_cost: r3(r.rec.best.unit), tooling: Math.round(best.tool), lead_time: best.lead } : null,
    processes: r.opts.list.map(o => ({ name: o.name, feasible: o.ok, unit_cost_at_volume: r3(o.unit(app.set.volume)), tooling: Math.round(o.tool), lead_time: o.lead, notes: o.ok ? o.note : (o.why || []).join('; ') })),
    progressive_die: { stations: r.stations.map(s => s.name), press_tonnes: r.frc.press, pitch_mm: r3(r.strips.prog.best.p), strip_width_mm: r3(r.strips.prog.best.W), material_utilisation: r3(r.meas.area / (r.strips.prog.best.p * r.strips.prog.best.W)) },
    blanking_layout: { rows: r.strips.blank.best.rows.length, angle_deg: r.strips.blank.best.deg, pitch_mm: r3(r.strips.blank.best.p), strip_width_mm: r3(r.strips.blank.best.W), material_utilisation: r3(r.strips.blank.best.rows.length * r.meas.area / (r.strips.blank.best.p * r.strips.blank.best.W)) },
  };
}

export function reportHtml(app, svgs) {
  const r = app.res; const J = summaryJson(app); const cur = 'USD';
  const sev = { critical: 'Critical', major: 'Major', minor: 'Minor', info: 'Note' };
  const css = `body{font:15px/1.5 -apple-system,BlinkMacSystemFont,Inter,"Segoe UI",Roboto,Arial,sans-serif;color:#111216;max-width:960px;margin:40px auto;padding:0 24px}h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 10px}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e3e6eb;vertical-align:top}th{font-size:13px;color:#474b53}.r{text-align:right}.muted{color:#60656e}.chip{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:600;background:#eceef2}.critical{background:#fde8e8;color:#a3171c}.major{background:#fff1e0;color:#8a4500}.minor{background:#e8f0fd;color:#083f99}svg{max-width:100%;height:auto}.big{font-size:40px;font-weight:600}`;
  let h = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Feasibility report: ${esc(app.fileName)}</title><style>${css}</style></head><body>`;
  h += `<h1>Sheet metal feasibility report</h1><p class="muted">${esc(app.fileName)} · ${esc(r.mat.name)}, ${r.t} mm · ${new Intl.NumberFormat('en').format(app.set.volume)} parts a year · ${new Date().toISOString().slice(0, 10)}</p>`;
  h += `<p><span class="big">${r.verdict.score}</span> / 100 · <b>${esc(r.verdict.label)}</b></p>`;
  if (J.recommended_process) h += `<p>Recommended process: <b>${esc(J.recommended_process.name)}</b>, about ${money(J.recommended_process.unit_cost, cur)} a part including tooling of ${money(J.recommended_process.tooling, cur)} over ${app.set.years} years; tooling lead time ${esc(J.recommended_process.lead_time)}.</p>`;
  h += `<h2>Findings</h2><table><tr><th>Severity</th><th>Finding</th><th>Why</th><th>Rule</th></tr>${r.issues.map(i => `<tr><td><span class="chip ${i.sev}">${sev[i.sev]}</span></td><td>${esc(i.title)}</td><td>${esc(i.detail || '')}</td><td class="muted">${esc(i.src || '')}</td></tr>`).join('') || '<tr><td colspan="4">No findings.</td></tr>'}</table>`;
  if (app.mods.length) h += `<h2>Changes requested from design</h2><table><tr><th>#</th><th>Change</th><th>Reason</th></tr>${app.mods.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.label)}</td><td>${esc(m.title)}</td></tr>`).join('')}</table>`;
  if (svgs.flat) h += `<h2>Flat pattern</h2>${svgs.flat}`;
  if (J.bends.length) h += `<h2>Bends</h2><table><tr><th>Bend</th><th>Direction</th><th class="r">Angle</th><th class="r">Inside R</th><th class="r">K</th><th class="r">Allowance</th><th class="r">Length</th></tr>${J.bends.map(b => `<tr><td>${b.n}</td><td>${b.direction}</td><td class="r">${b.angle_deg}°</td><td class="r">${b.inside_radius_mm}</td><td class="r">${b.k_factor}</td><td class="r">${b.bend_allowance_mm}</td><td class="r">${b.length_mm}</td></tr>`).join('')}</table>`;
  h += `<h2>Process options at ${new Intl.NumberFormat('en').format(app.set.volume)} a year</h2><table><tr><th>Process</th><th class="r">Unit cost</th><th class="r">Tooling</th><th>Lead time</th><th>Notes</th></tr>${J.processes.slice().sort((a, b) => (b.feasible - a.feasible) || a.unit_cost_at_volume - b.unit_cost_at_volume).map(p => `<tr><td>${esc(p.name)}</td><td class="r">${p.feasible ? money(p.unit_cost_at_volume, cur) : '–'}</td><td class="r">${money(p.tooling, cur)}</td><td>${esc(p.lead_time)}</td><td class="muted">${p.feasible ? '' : 'Not feasible: '}${esc(p.notes)}</td></tr>`).join('')}</table>`;
  h += `<h2>Progressive die</h2><p>${J.progressive_die.stations.map((s, i) => `${i + 1}. ${esc(s)}`).join(' → ')}</p><p>Press about ${J.progressive_die.press_tonnes} t; pitch ${J.progressive_die.pitch_mm} mm; strip width ${J.progressive_die.strip_width_mm} mm; material utilisation ${Math.round(J.progressive_die.material_utilisation * 100)} %.</p>`;
  if (svgs.strip) h += svgs.strip;
  h += `<h2>Assumptions</h2><p class="muted">Early-stage estimate from public design guidelines and textbook forming models. Material data are typical values; replace them with mill certificate data. Costs use generic hourly rates and tooling formulas; confirm with your toolmaker before committing.</p>`;
  return h + `</body></html>`;
}

export function claudeContext(app) {
  return JSON.stringify(summaryJson(app));
}
