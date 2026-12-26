// The built-in plans: nothing stands in a wall, a door swing or half off a raised floor, and the loft flat matches the
// numbers printed on its plan (41.2 m² + 11.4 m² loft, a stair with five treads). Run: node test/flat.mjs
import { TEMPLATES, templateById } from '../src/templates.js';
import { analyzeFloor, homeArea, itemCorners, pointInPoly } from '../src/geom.js';
import { baseOf, raisedOf, isRaised, floorElev, roomHeight, layersOf, findItem, stairLoft } from '../src/model.js';
import { itemSpec } from '../src/lighting.js';
import { runChecks } from '../src/checks.js';

let bad = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, info); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const analyse = (p) => p.floors.map((f, i) => {
  const obs = f.items.map((it) => [it, itemSpec(it, p.custom)]).filter(([, s]) => !s.listOnly && !s.mount && s.model !== 'rug').map(([it, s]) => itemCorners(it.x, it.y, s.w, s.d, it.rot));
  return f.loft ? analyzeFloor({ ...f, walls: p.floors[baseOf(p, i)].walls }, obs, { outline: f.loft.pts, above: f.loft.z }) : analyzeFloor(f, obs, { raised: raisedOf(p, i).map((l) => p.floors[l].loft.pts) });
});
for (const t of TEMPLATES) {
  const p = t.make(), clashes = runChecks(p, analyse(p), 'en', (r) => r.type).filter((c) => /overlaps|swing|partly under|hangs over/.test(c.title));
  check(`${t.id}: nothing collides`, !clashes.length, clashes.map((c) => c.title).join('; '));
}

const p = templateById('loft').make(), an = analyse(p), [room, loft] = p.floors, spec = (it) => itemSpec(it, []), item = (cat) => findItem(p, 0, cat && p.floors.flatMap((f) => f.items).find((q) => q.cat === cat).id);
check('main floor is the printed 41.2 m²', near(homeArea(room, an[0]), 41.2, 0.7), homeArea(room, an[0]).toFixed(1));
check('loft is the printed 11.4 m²', near(an[1].rooms[0].area, 11.4, 0.05), an[1].rooms[0].area.toFixed(2));
check('loft is a raised floor of the room', isRaised(loft) && layersOf(p, 0).join() === '0,1' && floorElev(p, 1) === loft.loft.z && near(roomHeight(p, 1), room.height - loft.loft.z, 1e-9));
const { it: stair } = item('fix-loftstair'), s = spec(stair);
check('stair leads to the loft in six ordinary steps', stairLoft(p, 0, stair, s.d) === 1 && near(loft.loft.z / 6, 0.17, 0.02) && near(s.d / 5, 0.3, 0.03), `${(loft.loft.z / 6).toFixed(3)} up, ${(s.d / 5).toFixed(3)} deep`);
check('bed and chest stand on the loft, everything else below', item('ikea-malm-160').fi === 1 && item('ikea-malm-2').fi === 1 && room.items.every((it) => !pointInPoly([it.x, it.y], loft.loft.pts)));
const sofa = item('jysk-paradis').it, tv = item('any-tv-55').it, table = item('any-oval').it, chairs = room.items.filter((i) => i.cat === 'any-chair');
check('the sofa stands beside the stair and leaves it free', sofa.x - spec(sofa).d / 2 >= stair.x + s.w / 2);
check('ceiling leaves 1.6 m over the loft', near(room.height, 2.63, 0.001) && near(roomHeight(p, 1), 1.63, 0.001));
const kit = item('fix-kitchen-wall').it, k = spec(kit), unit = k.mods.map((m) => m.w);
check('kitchen: standard units that fill the wall between fridge and hall', near(unit.reduce((a, b) => a + b, 0), k.w, 0.02) && k.mods.map((m) => m.b).join() === 'cab,cooker,dw,sink,cab' && near(kit.y - k.w / 2, item('fix-fridge').it.y + 0.3, 0.02) && k.h === room.height, unit.join(' + '));
check('four chairs round the table, facing it', chairs.length === 4 && chairs.every((c) => { const r = (c.rot * Math.PI) / 180, dx = table.x - c.x, dy = table.y - c.y; return (-Math.sin(r) * dx + Math.cos(r) * dy) / Math.hypot(dx, dy) > 0.7; }));
check('sofa and TV face each other', (sofa.rot + 360) % 360 === 270 && tv.rot === 90 && tv.x - sofa.x > 2.2 && Math.abs(tv.y - sofa.y) < spec(sofa).w / 2, `${(tv.x - sofa.x).toFixed(2)} m apart`);
check('own furniture is marked as owned', p.floors.flatMap((f) => f.items).filter((it) => !it.cat.startsWith('fix-')).every((it) => it.own));
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
