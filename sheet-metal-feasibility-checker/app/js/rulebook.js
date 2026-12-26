// The rule book: every rule this app checks, in the words of the page. The method step of the page lists it, docs/design-rules.md
// is written from it (tools/make_docs.mjs), and tests/js/rules.mjs makes sure that no rule of the engine is missing here.
// A rule: codes of its findings, name, limit, what happens when it is broken, key of its source in SRC (checks.js).
// t: sheet thickness, R: inside radius. Lengths are measured on the outside of the bent part unless it says otherwise.
// A limit that a shop can replace is written with the number that counts now, and own tells whether it is the shop's.
import { SRC } from './checks.js';
import { HOLD, MACHINES, PAIRS, holdText } from './tolerance.js';
import { OWN, lim, ownSize, sizes } from './limits.js';
import { figure as f } from './words.js';

const say = x => (typeof x === 'function' ? x() : x), mine = id => (id === 'punch' ? ownSize(id) : lim(id).own);
// uses: the numbers of the shop data that the rule asks for
const rule = (codes, name, limit, broken, src, ...uses) => ({ codes: codes.split(' '), name, src, get limit() { return say(limit); }, get broken() { return say(broken); }, get own() { return uses.some(mine); } });
// what every machine holds, line by line. In one stroke: hole and outline are cut together
const held = () => ({ head: ['Between', ...MACHINES.map(m => m[1])], rows: PAIRS.map(p => [p.name, ...MACHINES.map(([k]) => (HOLD[p.id][k] == null ? '–' : holdText(p.id, HOLD[p.id][k])))]) });
// the two numbers of a limit: beyond the first the part has to change, beyond the second there is only advice
const must = (id, k = 1) => f(lim(id).must * k, 2), better = (id, k = 1) => f(lim(id).better * k, 2), two = (id, x = 't', more = '') => (lim(id).must < lim(id).better ? `Has to change below ${must(id)} ${x}${more}, advice above` : 'Has to change');
const shapeTwo = x => (!lim('shape').own ? 'Has to change below half of it, advice above' : `${two('shape', x)}. For a lanced tab two thirds of it, and for a half shear to an edge or an opening`);
export const RULEBOOK = [
  { group: 'Can the part be judged?', say: 'Without a clear model there is no price, no strip and no die, because they would be a guess.', rules: [
    rule('not-sheet', 'It is sheet metal', 'At least 60 % of the surface is two skins at one distance. The sheet is at most 25 mm thick and thinner than 0.35 × the second longest side.', 'Asks, no price', 'model'),
    rule('unit', 'The unit fits', 'A sheet thinner than 0.15 mm that would be 0.3 to 25 mm thick in inches.', 'Asks, no price. One click reads the file in inches', 'model'),
    rule('two-thick', 'One thickness everywhere', 'All large areas have the same thickness.', 'Stops, no price', 'model'),
    rule('var-thickness', 'No milled or coined areas', 'No part of the sheet is thinner than the rest. Countersinks and counterbores are allowed.', 'Asks, no price, until it is agreed to mill the area after the press', 'model'),
    rule('blind', 'Every hole goes through', () => 'No recess without a pin of the same size on the other side. Up to 0.3 mm and 0.2 t deep it counts as a mark.', 'Asks, no price, until it is agreed to mill it after the press', 'press'),
    rule('boss', 'Nothing is added on top', 'No pin or block without a recess of the same size on the other side.', 'Asks, no price, until it is agreed to weld it on after the press. With the recess it is a half shear', 'press'),
    rule('uneven', 'The two radii of a bend belong together', 'Outside radius = R + t.', 'Has to change. One click reads it with the right radius', 'model'),
    rule('no-radius', 'Every corner has a radius', 'Flat areas that meet at more than 5° are joined by a bend.', 'Stops, no price. Suggests t or the smallest radius of the grade, whichever is larger', 'radius'),
    rule('corner-closed', 'Corners of a box are open', 'Two walls that are both bent up do not touch.', 'Stops, no price. A gap of about 0.5 mm, or a weld after bending', 'model'),
    rule('closed-tube', 'The walls do not run all the way round', 'A bent part has a seam somewhere.', 'Stops, no price. Buy a tube, or draw the seam', 'model'),
    rule('round-tube', 'There is a flat face to start from', 'A sheet that is one round curve is a tube.', 'Asks, no price. Gives the size of the flat piece it is rolled from', 'model'),
    rule('drawn-shape', 'A drawn shape is a round cup', 'Boxes, pans and free shapes need a forming simulation.', 'Asks, no price', 'model'),
    rule('unfold-partial flat-multi', 'The whole part unfolds into one piece', 'Every face is reached from the flat face through bends.', 'Asks, no price', 'model'),
    rule('flat-overlap', 'The flat pattern does not overlap itself', 'No two areas need the same piece of sheet.', 'Stops, no price', 'model'),
    rule('feature-unknown', 'Every formed shape is known', 'Collar, emboss, half shear, louvre, bridge, lanced tab, countersink, counterbore.', 'Asks, no price', 'model'),
  ] },
  { group: 'Sheet', say: 'Two questions for purchasing. They never change the answer.', rules: [
    rule('thick-std', 'A usual thickness', 'Within 0.02 mm of a stock size.', 'A note and a question', 'stock'),
    rule('thick-range', 'The grade is sold in this thickness', 'Inside the range of the mills and stockists.', 'Advice and a question', 'range'),
  ] },
  { group: 'Bends', say: 'Everything depends on the grade and on R divided by t.', rules: [
    rule('bend-crack', 'Smallest inside radius', 'R at least the larger of the mill value and (50 / RA − 1)·t. Along the rolling direction × 1.25 for mild and micro-alloyed steel, × 1.5 for all other grades, × 2 for spring strip and bronze, and never below 0.5 t.', 'Has to change', 'radius'),
    rule('grain', 'Reserve along the rolling direction', 'R at least 1.5 × the smallest radius for that direction. A bend within 40° of it counts as running along it.', 'Advice', 'radius'),
    rule('grain-cross', 'Free to lie any way round', 'R also large enough along the rolling direction.', 'A note. The direction belongs on the drawing, and the strip is laid out that way', 'radius'),
    rule('bend-sharp', 'No bend sharper than half the sheet', 'R at least 0.5 t.', 'In a die a note and a restrike. On a press brake advice, because it needs 3 to 5 times the force', 'radius'),
    rule('bend-large', 'No very large radius', 'R at most 10 t.', 'Advice, with the largest radius that one hit makes. Above it the bend is rolled or made in many steps', 'spring'),
    rule('springback', 'Springback', 'The middle of the band of the grade is at most 2°, and the grade is no dual-phase steel.', 'In a die a restrike station, with its price. It holds about ±0.5°, or ±1° in advanced high-strength steel and titanium. Advice: the tolerance from which no restrike is needed. On a press brake a note', 'spring'),
    rule('offset', 'Room between two opposite bends', 'At least 6 t of flat sheet.', 'A note. One tool forms both in one hit', 'offset'),
    rule('radii-mixed', 'One radius for all bends', 'Hems are not counted.', 'Advice, on a press brake only', 'punchset'),
    rule('u-narrow', 'Depth of a channel', 'The legs are no higher than the channel is wide inside.', 'Advice, on a press brake only', 'brakeRoom'),
  ] },
  { group: 'Flanges and hems', say: 'The tool needs a straight piece to push on.', rules: [
    rule('flange-short', 'Length of a flange', () => `In a die ${must('flangeDie')} t + R. On a press brake the larger of 4 t and ${must('flangeBrake')} × the opening of the V-die.`, 'Has to change', 'flange', 'flangeDie', 'flangeBrake'),
    rule('flange-proto', 'Samples without the die', 'A flange for a die that is also long enough for a press brake.', 'A note. The first samples have to wait for the die', 'flangeBrake'),
    rule('hem', 'Hems need a soft grade', 'A gap below 0.5 t only in grades with at least 20 % elongation and a yield strength up to 300 MPa, never in advanced high-strength steel or titanium. In every other grade the smallest radius of the grade counts inside an open hem too.', 'Has to change. Open the gap to twice the smallest radius, at least 2 t for a flat hem. Every hem that is possible gets a note, because it takes three hits', 'hem'),
    rule('hem-return', 'Depth of a hem', 'At least 4 t.', 'Has to change', 'hem'),
  ] },
  { group: 'Openings', say: 'Measured from the edge of the opening, on the true arcs of the model. Suggested moves break no other rule.', rules: [
    rule('hole-small', 'The punch survives', 'Stress in the punch 4·τ·t / d at most 1,800 MPa, and its shortest guided tip 1.5 times safe against buckling.', 'Has to change when it is punched. Drill it or make it larger. A note when it is laser-cut', 'holeDia'),
    rule('hole-lt-t', 'The punch lasts', 'At least as wide as the sheet is thick.', 'Advice when it is punched, with the size from which an ordinary punch does it', 'holeDia'),
    rule('hole-std', 'A stock punch', () => (ownSize('punch') ? `A round size that your shop has: ${sizes('punch', []).map(x => f(x, 2)).join(', ')} mm.` : 'A round size from the catalogue.'), 'A note', 'punches', 'punch'),
    rule('hole-thread', 'A hole for a thread', 'The size of a tap drill is never changed. Three full threads in the sheet are the usual minimum.', 'A question', 'thread'),
    rule('sharp-corner', 'Corners of windows', 'Radius at least 0.5 t and 0.3 mm.', 'Has to change when it is punched', 'corner'),
    rule('sink', 'Depth of a countersink', 'At most 60 % of the thickness.', 'Has to change', 'sink'),
    rule('hole-edge', 'Opening to an edge', () => `At least ${better('holeEdge')} t.`, () => two('holeEdge'), 'holeEdge', 'holeEdge'),
    rule('hole-hole', 'Opening to another opening', () => `At least ${better('holeHole')} t between them.`, () => two('holeHole'), 'holeHole', 'holeHole'),
    rule('hole-bend', 'Opening to a bend', () => `Round holes ${better('holeBend')} t, all others ${f(lim('holeBend').better + 0.5, 2)} t + R, up to the start of the bend. In a cup 2 t up to a radius.`, () => `${two('holeBend', 't', ' (cup: 1 t)')}. It can also be made after bending`, 'holeBend', 'holeBend'),
    rule('hole-crosses-bend', 'No opening in a bend', 'The bend line runs through whole sheet.', 'Has to change. Move it, or make it after bending', 'holeBend', 'holeBend'),
    rule('hole-out', 'A moved opening stays inside the part', 'It does not cross the outline.', 'Has to change', 'holeEdge'),
    rule('hole-overlap', 'Two openings stay two openings', 'They do not run into each other.', 'Has to change', 'holeHole'),
    rule('hole-wall', 'A hole in the wall of a cup', 'The press only moves up and down.', 'A note, with the price of a side cam', 'cam'),
  ] },
  { group: 'Reliefs, strips, slots and edges', say: 'A punch must not be thinner than the sheet it cuts, and it leaves a square edge.', rules: [
    rule('relief-missing', 'A relief where a bend ends inside the sheet', 'Punched: 1.5 t wide, at least 2 mm. Laser: 1 t, at least 1 mm. It runs 0.5 t + 0.25 mm past the bend.', 'Has to change. All bend ends are solved with one click', 'relief'),
    rule('relief-small', 'Size of a relief', 'At least 0.5 t wide, 1 t when it is punched, and past the bend.', 'Has to change when it is too narrow for a punch, otherwise advice', 'relief'),
    rule('web-narrow', 'Narrowest strip of the part', () => `At least ${better('web')} t.`, () => two('web'), 'web', 'web'),
    rule('gap-narrow', 'Narrowest slot in the outline', 'At least 1 t.', 'Has to change when it is punched, a note when it is laser-cut', 'web'),
    rule('edge-break', 'Edges are drawn square', 'A radius or a chamfer along a cut edge of at most 0.3 mm. It is left out of the flat pattern.', 'Advice, because more is a step of its own. A note up to 0.3 mm', 'broken'),
  ] },
  { group: 'Formed shapes', say: 'Each one adds a station. Most limits are starting values of this app: compare them with your shop standard.', rules: [
    rule('collar', 'Height of a collar', () => `At most ${must('collar')} t in total, and no more metal than the hole holds.`, 'Has to change', 'collarPunch', 'collar'),
    rule('collar-rim', 'Rim of a collar', 'The edge of the small hole that it is pulled from is stretched by at most 138 % in soft sheet, 93 % in hard aluminium, and typically 80 % in S355MC, 60 % in S420MC and 40 % in S500MC. A hole above 5 t holds less: 122 % at 10 t, 92 % at 20 t. The hole expansion that you enter for a grade counts first. The small hole is no smaller than the smallest punch for the sheet.', 'Has to change; advice from a tenth below the limit. A question in dual-phase steel, S700MC, spring steel, bronze and hard copper', 'rimPunch'),
    rule('collar-wall', 'Wall of a collar', 'At least 0.5 t.', 'Has to change', 'collar'),
    rule('emboss', 'Depth of an emboss', () => `At most ${must('emboss')} t in grades with at least 25 % elongation, ${must('embossHard')} t in all others.`, 'Has to change', 'emboss', 'emboss', 'embossHard'),
    rule('emboss-radius', 'Radius of an emboss', 'At least 1.5 t on both sides.', 'Has to change below 1 t, advice above', 'emboss'),
    rule('louvre', 'Height of a louvre', () => `At most ${must('louvre')} t.`, 'Has to change', 'louvre', 'louvre'),
    rule('lance-width', 'Width of a lanced tab', () => `At least ${must('lance')} t.`, 'Has to change', 'lance', 'lance'),
    rule('half', 'Height of a half shear', () => `At most ${must('half')} t.`, 'Has to change', 'half', 'half'),
    rule('half-low', 'A half shear that locates', 'At least 0.4 t high.', 'Advice', 'half'),
    rule('half-size', 'Width of a half shear', 'At least 2 t.', 'Has to change below 1 t, advice above', 'half'),
    rule('half-grade', 'A grade in which the pin holds', 'At least 12 % elongation, and no advanced high-strength steel.', 'Asks for a trial', 'half'),
    rule('collar-edge emboss-edge louvre-edge lance-edge half-edge', 'Formed shape to an edge', () => `At least ${better('shape')} t, a lanced tab or a half shear ${better('shape', 2 / 3)} t.`, () => shapeTwo('t'), 'shape', 'shape'),
    rule('collar-bend emboss-bend louvre-bend lance-bend half-bend', 'Formed shape to a bend', () => `At least ${better('shape')} t + R, a lanced tab ${better('shape', 2 / 3)} t + R.`, () => shapeTwo('t + 0.5 R'), 'shape', 'shape'),
    rule('collar-hole emboss-hole louvre-hole half-hole', 'Formed shape to an opening', () => `At least ${better('shape')} t, or 2 t + 0.5 mm in a die (at least 3.5 mm, 2 mm in a precision die), which then pierces the opening after the shape. A half shear ${better('shape', 2 / 3)} t.`, 'Advice. A note when the opening is pierced after the shape', 'shape', 'shape'),
    rule('mark', 'Marks', 'Up to 0.3 mm and 0.2 t deep.', 'A note. The marking punch is not in the price', 'mark'),
    rule('collar-info emboss-info louvre-info lance-info half-info', 'The extra step', 'Collar: two stations. Emboss, louvre, lanced tab and half shear: one. A collar for a thread says how many threads it holds.', 'A note, with its price', 'shapeInfo'),
  ] },
  { group: 'Round cups', say: 'Judged with formulas for round draws, not with a forming simulation.', rules: [
    rule('draw-stages draw-one', 'Number of draws', 'First draw: 0.85 × the limiting draw ratio of the grade, less 0.0011 for every 1 of d/t above 100. First redraw at most 1.3 in mild steel and 1.25 in other metals, every further one 0.05 less.', 'Every further draw is one more station. Advice: how much lower the cup has to be to save one. More than three have to change', 'draw'),
    rule('draw-wrinkle', 'Thickness of the blank', 'At least 1.5 % of its diameter.', 'A note, with the force of the blank holder. Below 0.5 % ask tooling whether it is enough', 'wrinkle'),
    rule('draw-radius', 'Radius at the bottom', 'At least 4 t.', 'A restrike. Below 2 t it has to change', 'punchRadius'),
    rule('draw-radius-die', 'Radius under the flange', 'At least 5 t.', 'A restrike. Below 3 t it has to change', 'dieRadius'),
    rule('draw-thin', 'Thinning at the bottom corner', 'The stretch there stays 10 % below the forming limit of the grade.', 'Has to change above the limit. Within 5 % of it ask tooling, otherwise advice', 'flc'),
    rule('earing', 'A wavy rim', 'Ears of 0.25·Δr × the draw-in.', 'A note. The blank carries the metal that is cut off', 'earing'),
  ] },
  { group: 'Tolerances', say: 'Read from a STEP AP242 file with PMI, or entered in the app. What is cut follows the machine that cuts it, what is bent the one that bends it.', get table() { return held(); }, rules: [
    rule('tol', 'A tolerance asks for no more than is held', 'At least the value of the table. Above 3 mm it grows by 10 % for every mm of sheet, for bent sizes in advanced high-strength steel by half, and over more than two bends by (bends + 1) / 3. An angle is held as closely as the springback of the grade varies, and never closer than 1°.', 'Has to change: a wider tolerance, or an extra step with its price. Where care in the die is enough, a note', 'tol'),
    rule('tol-general', 'The title block asks for no more than is held', 'The class of ISO 2768-1 for the size of every opening, the angle of every bend, and every edge, opening and width measured over a bend.', 'Advice: the class that is held, for the whole part or only for sizes over a bend', 'general'),
    rule('tol-model', 'The dimension fits the model', 'The two differ by no more than the tolerance and 0.02 mm.', 'Has to change, because one of the two is wrong', 'tol'),
  ] },
];
for (const g of RULEBOOK) for (const r of g.rules) r.group = g.group;
export const RULES = RULEBOOK.flatMap(g => g.rules);
export const ruleOf = code => RULES.find(r => r.codes.includes(code)) || null;
export const sourceOf = r => (r.own ? `${OWN}. The value of the app would come from: ${SRC[r.src]}` : SRC[r.src]);
