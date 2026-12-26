// Plan checks against Swedish rules and common guidance. Boverket's new building rules apply from
// 1 July 2025 (BBR fully repealed 1 Oct 2026). Many old BBR numbers are no longer requirements but are
// still the usual benchmark, so they are shown as guidance, not as pass/fail law.
import { wallDir, itemCorners, distToSeg, pointInPoly } from './geom.js';
import { itemSpec } from './lighting.js';
import { roomHeight, loftsOf, isRaised, raisedOf, baseOf, stairLoft, LOFT_SLAB } from './model.js';

export const SOURCES = [
  { id: 'new', label: 'Boverket: the new building rules (from 1 July 2025)', url: 'https://www.boverket.se/sv/PBL-kunskapsbanken/regler-om-byggande/nya-byggregler/' },
  { id: 'height', label: 'Boverket: room height (rumshöjd)', url: 'https://www.boverket.se/sv/PBL-kunskapsbanken/regler-om-byggande/boverkets-byggregler/rumshojd/' },
  { id: 'area', label: 'Skatteverket: how floor area is measured (1.90 m rule)', url: 'https://www.skatteverket.se/privat/fastigheterochbostad/fastighetstaxering/deklarerasmahus/matreglerforsmahus.4.5cbdbba811c9a768f0c80002011.html' },
  { id: 'bbr3', label: 'Boverket: old BBR section 3 guidance (accessibility, dwelling design, room height)', url: 'https://www.boverket.se/globalassets/publikationer/dokument/2026/boverkets-byggregler-bbr-avsnitt-3---tillganglighet-bostadsutformning-rumshojd-och-driftutrymmen.pdf' },
];
const T = {
  en: {
    height: (h) => `Ceiling height ${h.toFixed(2)} m`, heightOk: 'At or above 2.40 m, the old BBR value for homes. The new rules only say "sufficient".', heightLow: 'Below 2.40 m, the old BBR value for permanent homes (2.10 m was accepted for rooms used briefly). The new rules ask for a "sufficient" height, so check with the municipality for new builds.',
    glass: (n, p) => `${n}: window glass ≈ ${p}% of floor area`, glassOk: 'Meets the old rule of thumb of 10% glass to floor area.', glassLow: 'Under the old 10% rule of thumb. The new rule is a daylight factor of at least 1% over half the home\'s area, which needs a daylight calculation.', noWindow: (n) => `${n} has no window`, noWindowD: 'Rooms for living and sleeping need daylight.',
    door: (w, need) => `Door with about ${Math.round(w * 100)} cm free width`, doorD: (need) => `Free passage should be at least ${Math.round(need * 100)} cm (entrance doors 80 cm, other doors 76 cm). Free width is taken as the opening minus 10 cm for frame and leaf.`,
    turn: (n, d) => `${n}: largest free circle ${d.toFixed(2)} m`, turnOk: 'Room for a 1.3 m wheelchair turning circle.', turnLow: 'No free 1.3 m turning circle with this furniture. This is the accessibility benchmark for new homes; it matters most in the hall, bathroom and one bedroom.',
    smokeNone: (f) => `${f}: no smoke alarm`, smokeNoneD: 'Every floor needs at least one smoke alarm, in or next to the bedrooms. Add one from Safety in the catalogue.',
    smokeArea: (f, n, need) => `${f}: ${n} smoke alarm(s) for this area, ${need} recommended`, smokeAreaD: 'One alarm covers about 60 m².',
    smokeWall: 'Smoke alarm closer than 0.5 m to a wall', smokeWallD: 'Place alarms on the ceiling at least 0.5 m from walls.',
    smokeOk: (f, n) => `${f}: ${n} smoke alarm(s)`, smokeOkD: 'Covers the area and is placed away from walls.',
    rail: (h) => `Balcony railing ${h.toFixed(2)} m`, railOk: 'Meets the usual 1.1 m for balconies.', railLow: 'Balcony railings are normally at least 1.1 m high, with no gaps over 10 cm and nothing to climb in the lowest 0.8 m.',
    loftOver: (n, h) => `${n}: ${h.toFixed(2)} m headroom on top`, loftOverOk: 'At least 1.90 m, so it counts as measured floor area.', loftOverLow: 'Under 1.90 m, so it does not count as measured floor area. Fine for sleeping, not for standing.',
    loftUnder: (n, h) => `${n}: ${h.toFixed(2)} m headroom under it`, loftUnderOk: 'At or above 2.10 m, the old BBR value where you need to stand.', loftUnderLow: 'Under 2.10 m, the old BBR value where you need to stand. Below 1.90 m the floor under the loft is left out of the measured area.',
    loftStair: (n) => `${n}: no stair`, loftStairD: 'Add one from Kitchen & bath > Loft stair on the floor below.',
    clashUp: (n) => `${n} is partly under the raised floor`, clashUpD: 'Move it so it stands clear of the platform, or drag it all the way onto it.',
    clashEdge: (n) => `${n} hangs over the edge of the raised floor`, clashEdgeD: 'Move it so it stands on the platform and leaves the stair opening free.',
    stairs: 'More than one floor but no stair', stairsD: 'Add a stair from Kitchen & bath > Straight stair. Indoor stairs need handrails at about 0.9 m.',
    clashWall: (n) => `${n} overlaps a wall`, clashWallD: 'Move or rotate it so it fits inside the room.',
    clashDoor: (n) => `${n} is in a door's swing`, clashDoorD: 'The door cannot open fully.',
    daylightRule: 'Daylight under the new rules', daylightRuleD: 'From 1 July 2025 the requirement is a daylight factor of at least 1.0% for at least half of the home\'s floor area. The glass-ratio check above is only a quick estimate.',
  },
  sv: {
    height: (h) => `Rumshöjd ${h.toFixed(2)} m`, heightOk: 'Minst 2,40 m, det gamla BBR-måttet för bostäder. De nya reglerna säger bara "tillräcklig".', heightLow: 'Under 2,40 m, det gamla BBR-måttet för permanentbostäder (2,10 m godtogs för rum som används kort tid). De nya reglerna kräver "tillräcklig" höjd, så stäm av med kommunen vid nybygge.',
    glass: (n, p) => `${n}: glasyta ≈ ${p} % av golvytan`, glassOk: 'Klarar den gamla tumregeln om 10 % glas mot golvyta.', glassLow: 'Under den gamla tumregeln om 10 %. Nya kravet är dagsljusfaktor minst 1 % på halva bostadens area, vilket kräver en dagsljusberäkning.', noWindow: (n) => `${n} saknar fönster`, noWindowD: 'Rum för vistelse och sömn behöver dagsljus.',
    door: (w) => `Dörr med cirka ${Math.round(w * 100)} cm fri bredd`, doorD: (need) => `Fri passage bör vara minst ${Math.round(need * 100)} cm (entrédörr 80 cm, övriga 76 cm). Fri bredd räknas som öppningen minus 10 cm för karm och dörrblad.`,
    turn: (n, d) => `${n}: största fria cirkel ${d.toFixed(2)} m`, turnOk: 'Plats för en vändcirkel på 1,3 m för rullstol.', turnLow: 'Ingen fri vändcirkel på 1,3 m med de här möblerna. Det är tillgänglighetsmåttet för nya bostäder och viktigast i hall, badrum och ett sovrum.',
    smokeNone: (f) => `${f}: ingen brandvarnare`, smokeNoneD: 'Varje våningsplan behöver minst en brandvarnare, i eller nära sovrummen. Lägg till en under Säkerhet i katalogen.',
    smokeArea: (f, n, need) => `${f}: ${n} brandvarnare för ytan, ${need} rekommenderas`, smokeAreaD: 'En brandvarnare täcker cirka 60 m².',
    smokeWall: 'Brandvarnare närmare än 0,5 m från vägg', smokeWallD: 'Sätt brandvarnare i taket minst 0,5 m från väggar.',
    smokeOk: (f, n) => `${f}: ${n} brandvarnare`, smokeOkD: 'Täcker ytan och sitter en bit från väggarna.',
    rail: (h) => `Balkongräcke ${h.toFixed(2)} m`, railOk: 'Klarar de vanliga 1,1 m för balkonger.', railLow: 'Balkongräcken är normalt minst 1,1 m höga, utan öppningar över 10 cm och utan klätterbara delar de nedersta 0,8 m.',
    loftOver: (n, h) => `${n}: ${h.toFixed(2)} m fri höjd ovanpå`, loftOverOk: 'Minst 1,90 m, så ytan räknas som mätvärd area.', loftOverLow: 'Under 1,90 m, så ytan räknas inte som mätvärd area. Bra för att sova, inte för att stå.',
    loftUnder: (n, h) => `${n}: ${h.toFixed(2)} m fri höjd under`, loftUnderOk: 'Minst 2,10 m, det gamla BBR-måttet där ståhöjd behövs.', loftUnderLow: 'Under 2,10 m, det gamla BBR-måttet där ståhöjd behövs. Under 1,90 m räknas golvet under loftet inte in i arean.',
    loftStair: (n) => `${n}: ingen trappa`, loftStairD: 'Lägg till en under Kök & bad > Loft stair på våningen under.',
    clashUp: (n) => `${n} står delvis under det upphöjda golvet`, clashUpD: 'Flytta den så att den går fri, eller dra upp den helt på plattformen.',
    clashEdge: (n) => `${n} sticker ut över kanten på det upphöjda golvet`, clashEdgeD: 'Flytta den så att den står på plattformen och lämnar trapphålet fritt.',
    stairs: 'Flera våningar men ingen trappa', stairsD: 'Lägg till en trappa under Kök & bad > Rak trappa. Trappor inomhus behöver ledstänger på cirka 0,9 m.',
    clashWall: (n) => `${n} går in i en vägg`, clashWallD: 'Flytta eller vrid den så att den får plats i rummet.',
    clashDoor: (n) => `${n} står i en dörrs slagyta`, clashDoorD: 'Dörren kan inte öppnas helt.',
    daylightRule: 'Dagsljus enligt de nya reglerna', daylightRuleD: 'Från 1 juli 2025 gäller dagsljusfaktor minst 1,0 % för minst halva bostadens golvarea. Glasytekontrollen ovan är bara en snabb uppskattning.',
  },
};
const proj = (pts, ax) => { let mn = Infinity, mx = -Infinity; for (const p of pts) { const v = p[0] * ax[0] + p[1] * ax[1]; mn = Math.min(mn, v); mx = Math.max(mx, v); } return [mn, mx]; };
function overlap(A, B, margin = 0.01) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], ax = [-(q[1] - p[1]), q[0] - p[0]], l = Math.hypot(...ax) || 1; ax[0] /= l; ax[1] /= l;
    const [a0, a1] = proj(A, ax), [b0, b1] = proj(B, ax);
    if (a1 - margin <= b0 || b1 - margin <= a0) return false;
  }
  return true;
}
const skip = (it, sp) => sp.listOnly || sp.mount === 'ceiling' || sp.mount === 'wall' || ['rug', 'curtain', 'officeChair'].includes(sp.model) || (it.elev || 0) > 0.3;
// does an item stand in a wall? Low furniture under a window sill is fine. z: height of the level it stands on
function hitsWall(walls, it, sp, pts, z = 0) {
  return walls.some((w) => {
    const [dx, dy] = wallDir(w), nx = -dy, ny = dx, h = w.t / 2 - 0.01, q = [[w.a[0] + nx * h, w.a[1] + ny * h], [w.b[0] + nx * h, w.b[1] + ny * h], [w.b[0] - nx * h, w.b[1] - ny * h], [w.a[0] - nx * h, w.a[1] - ny * h]];
    if (!overlap(pts, q, 0.02)) return false;
    const u = (it.x - w.a[0]) * dx + (it.y - w.a[1]) * dy;
    return !(w.openings || []).some((o) => Math.abs(u - o.pos) < o.w / 2 && o.type === 'window' && z + sp.h < (o.sill || 0));
  });
}
const convexParts = (pts) => { if (pts.length <= 4) return [pts]; const out = []; for (let i = 1; i < pts.length - 1; i++) out.push([pts[0], pts[i], pts[i + 1]]); return out; };

export function runChecks(project, analyses, lang, nameOf, floorName = (i) => project.floors[i].name || `Floor ${i + 1}`) {
  const L = T[lang] || T.en, out = [];
  const push = (level, title, detail, where, src) => out.push({ level, title, detail, where, src });
  project.floors.forEach((fl, fi) => {
    const A = analyses[fi]; if (!A) return;
    const fname = floorName(fi);
    if (fl.loft) {
      const over = roomHeight(project, fi), under = fl.loft.z - LOFT_SLAB, c = fl.loft.pts.reduce((q, p) => [q[0] + p[0] / fl.loft.pts.length, q[1] + p[1] / fl.loft.pts.length], [0, 0]), where = { fi, x: c[0], y: c[1] };
      push(over >= 1.9 ? 'ok' : 'info', L.loftOver(fname, over), over >= 1.9 ? L.loftOverOk : L.loftOverLow, where, 'area');
      if (!isRaised(fl)) push(under >= 2.1 ? 'ok' : 'info', L.loftUnder(fname, under), under >= 2.1 ? L.loftUnderOk : L.loftUnderLow, where, 'height');
      const b = baseOf(project, fi), stairs = project.floors[b].items.map((it) => [it, itemSpec(it, project.custom)]).filter(([it, sp]) => sp.model === 'loftStair' && stairLoft(project, b, it, sp.d) === fi).map(([it, sp]) => itemCorners(it.x, it.y, sp.w, sp.d, it.rot));
      for (const it of fl.items) {
        const sp = itemSpec(it, project.custom); if (skip(it, sp)) continue;
        const pts = itemCorners(it.x, it.y, sp.w, sp.d, it.rot), at = { fi, x: it.x, y: it.y, item: it.id };
        if (hitsWall(project.floors[b].walls, it, sp, pts, fl.loft.z)) push('warn', L.clashWall(sp.name), L.clashWallD, at);
        else if (pts.some((p) => !pointInPoly([p[0] + (it.x - p[0]) * 0.04, p[1] + (it.y - p[1]) * 0.04], fl.loft.pts)) || stairs.some((q) => overlap(pts, q, 0.03))) push('warn', L.clashEdge(sp.name), L.clashEdgeD, at);
      }
      return;
    }
    for (const l of loftsOf(project, fi)) if (!fl.items.some((it) => itemSpec(it, project.custom).model === 'loftStair')) push('warn', L.loftStair(floorName(l)), L.loftStairD, null, 'new');
    if (!fl.walls.length) return;
    push(fl.height >= 2.4 ? 'ok' : 'warn', L.height(fl.height), fl.height >= 2.4 ? L.heightOk : L.heightLow, null, 'height');
    const rooms = A.rooms.filter((r) => r.area >= 1.5);
    // windows per room
    const glass = new Map();
    for (const inf of A.openingsInfo) {
      if (!inf.roomRid || !['window', 'balconyDoor'].includes(inf.o.type)) continue;
      const g = Math.max(0, inf.o.w - 0.12) * Math.max(0, inf.o.h - 0.12) * (inf.o.type === 'balconyDoor' ? 0.55 : 0.85);
      glass.set(inf.roomRid, (glass.get(inf.roomRid) || 0) + g);
    }
    for (const r of rooms) {
      if (!['living', 'bedroom', 'kitchen'].includes(r.type)) continue;
      const n = nameOf(r), g = glass.get(r.rid) || 0, where = { fi, x: r.cx, y: r.cy };
      if (!g) { push('warn', L.noWindow(n), L.noWindowD, where, 'bbr3'); continue; }
      const pct = (g / r.area) * 100;
      push(pct >= 10 ? 'ok' : 'warn', L.glass(n, pct.toFixed(0)), pct >= 10 ? L.glassOk : L.glassLow, where, 'new');
    }
    // doors
    for (const w of fl.walls) for (const o of w.openings || []) {
      if (!['door', 'entrance', 'sliding', 'balconyDoor'].includes(o.type)) continue;
      const free = o.w - 0.1, need = o.type === 'entrance' ? 0.8 : 0.76;
      if (free < need - 0.005) { const [dx, dy] = wallDir(w); push('warn', L.door(free), L.doorD(need), { fi, x: w.a[0] + dx * o.pos, y: w.a[1] + dy * o.pos }, 'bbr3'); }
    }
    // turning circle
    for (const r of rooms) {
      if (!['living', 'bedroom', 'kitchen', 'bath', 'hall'].includes(r.type)) continue;
      const ok = r.freeD >= 1.3;
      push(ok ? 'ok' : 'warn', L.turn(nameOf(r), r.freeD), ok ? L.turnOk : L.turnLow, { fi, x: r.freeAt[0], y: r.freeAt[1] }, 'bbr3');
    }
    // smoke alarms
    const alarms = fl.items.filter((it) => itemSpec(it, project.custom).model === 'smokeAlarm');
    const area = rooms.reduce((s, r) => s + r.area, 0);
    if (!alarms.length) push('warn', L.smokeNone(fname), L.smokeNoneD, null, 'new');
    else {
      const need = Math.max(1, Math.ceil(area / 60));
      let bad = false;
      if (alarms.length < need) { push('warn', L.smokeArea(fname, alarms.length, need), L.smokeAreaD, null, 'new'); bad = true; }
      for (const a of alarms) { const d = Math.min(...fl.walls.map((w) => distToSeg([a.x, a.y], w.a, w.b) - w.t / 2)); if (d < 0.5) { push('warn', L.smokeWall, L.smokeWallD, { fi, x: a.x, y: a.y }, 'new'); bad = true; } }
      if (!bad) push('ok', L.smokeOk(fname, alarms.length), L.smokeOkD, null, 'new');
    }
    // balconies
    for (const b of fl.balconies || []) { const h = b.railing ?? 1.1; const c = b.pts.reduce((s, p) => [s[0] + p[0] / b.pts.length, s[1] + p[1] / b.pts.length], [0, 0]); push(h >= 1.1 ? 'ok' : 'warn', L.rail(h), h >= 1.1 ? L.railOk : L.railLow, { fi, x: c[0], y: c[1] }, 'new'); }
    // clashes
    const platforms = raisedOf(project, fi).filter((i) => !project.floors[i].loft.open).map((i) => project.floors[i].loft.pts), swings = [];
    for (const w of fl.walls) for (const o of w.openings || []) {
      if (!['door', 'balconyDoor'].includes(o.type)) continue;
      const [dx, dy] = wallDir(w), nx = -dy, ny = dx, s = o.side || 1, hu = o.hinge ? o.pos + o.w / 2 : o.pos - o.w / 2, ou = o.hinge ? -1 : 1;
      const hx = w.a[0] + dx * hu + nx * s * (w.t / 2), hy = w.a[1] + dy * hu + ny * s * (w.t / 2), r = o.w - 0.05, pts = [[hx, hy]];
      for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2, ux = Math.cos(a), vx = Math.sin(a); pts.push([hx + (dx * ou * ux + nx * s * vx) * r, hy + (dy * ou * ux + ny * s * vx) * r]); }
      swings.push(pts);
    }
    for (const it of fl.items) {
      const sp = itemSpec(it, project.custom);
      if (skip(it, sp)) continue;
      const pts = itemCorners(it.x, it.y, sp.w, sp.d, it.rot), where = { fi, x: it.x, y: it.y, item: it.id };
      if (hitsWall(fl.walls, it, sp, pts)) push('warn', L.clashWall(sp.name), L.clashWallD, where);
      else if (sp.model !== 'loftStair' && platforms.some((q) => convexParts(q).some((part) => overlap(pts, part, 0.03)))) push('warn', L.clashUp(sp.name), L.clashUpD, where);
      else if (swings.some((sw) => convexParts(sw).some((part) => overlap(pts, part, 0.03)))) push('warn', L.clashDoor(sp.name), L.clashDoorD, where);
    }
  });
  const full = project.floors.filter((f) => !f.loft);
  if (full.length > 1 && !full.slice(0, -1).some((f) => f.items.some((it) => itemSpec(it, project.custom).model === 'stairs'))) push('info', L.stairs, L.stairsD, null, 'new');
  push('info', L.daylightRule, L.daylightRuleD, null, 'new');
  return out;
}
