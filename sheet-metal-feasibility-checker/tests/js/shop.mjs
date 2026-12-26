// Own shop data: rates, presses, grades, measured springback and currency count everywhere, and nothing else changes.
//   node tests/js/shop.mjs
import { Report, open, run, setOf } from './lib.mjs';
import { files, Mt } from '../../tools/engine.mjs';
import { SHOP0, readShop, shopFile, useShop } from '../../app/js/shop.js';
import { cash } from '../../app/js/money.js';

const T = new Report('shop'), l = open('samples', 'l-bracket'), tray = open('samples', 'tray'), at = (p, raw, mat = 'dc01', V = 2e4) => { const u = useShop(readShop(raw)); return run(p, setOf(mat, V, { rates: u.rates, presses: u.presses, own: u.own })); }, unit = (r, id) => { const o = r.res.opts.list.find(q => q.id === id); return o && o.ok ? o.unit(r.set.volume) : null; };
const PRESS = { name: 'Press 3', t: 125, L: 1400, W: 800, H: 420, S: 200, spm: [30, 70] };

// what is read from a file: only what makes sense, and no markup
T.same('nothing is read from nonsense', readShop({ rates: { laser: -5, brake: 'x', unknown: 9 }, presses: [{ t: 10 }, null], materials: [{}], spring: { dc01: [{ t: 0 }] }, currency: 'XYZ', years: 900 }), SHOP0()); T.same('nothing is read from nothing', readShop(null), SHOP0());
T.ok('names carry no markup', !/[<>]/.test(readShop({ presses: [{ ...PRESS, name: '<img src=x>Press' }] }).presses[0].name)); T.same('a comma is a decimal sign', readShop({ rates: { laser: '95,5' } }).rates.laser, 95.5);
const all = readShop({ currency: 'EUR', fx: 0.92, years: 4, rates: { laser: 95 }, presses: [PRESS], materials: [{ id: 'own-a', like: 'dc01', short: 'DC01 mill A', Rm: 330, bend: 1 }], spring: { dc01: [{ t: 2, R: 2, angle: 90, vals: '1,8; 2,1; 1,9' }] } }); T.same('a saved file comes back whole', readShop(JSON.parse(shopFile(all))), all); T.same('measured values are read', all.spring.dc01[0].vals, [1.8, 2.1, 1.9]);

// rates, years and presses
const base = at(l, {}), dear = at(l, { rates: { laser: 200 } }), slow = at(l, { years: 1 }), mine = at(l, { presses: [PRESS] }), tiny = at(tray, { presses: [{ ...PRESS, name: 'Small', t: 10 }] });
T.ok('a dearer laser makes laser parts dearer', unit(dear, 'laser') > unit(base, 'laser') * 1.05); T.same('and nothing else', unit(dear, 'prog'), unit(base, 'prog')); T.ok('a tool paid off in one year costs more a part', unit(slow, 'prog') > unit(base, 'prog') * 1.2);
T.same('the die runs on the own press', mine.die && mine.die.press.name, 'Press 3'); const prog = tiny.res.opts.list.find(o => o.id === 'prog'); T.ok('a press that is too small rules the die out', !prog.ok && tiny.res.rec.best.o.id !== 'prog' && !tiny.die.press.ok); T.ok('and is named as the reason', /Small press comes closest, but the die needs/.test((prog.why || []).join(' ')), (prog.why || []).join(' ')); T.ok('no layout crashed', !tiny.plan.crashed.length && !mine.plan.crashed.length, [...tiny.plan.crashed, ...mine.plan.crashed].join('; '));

// grades and springback
const own = at(l, { materials: [{ id: 'own-a', like: 'dc01', short: 'Strong mill', name: 'Strong mill', Rm: 600, Rp: 480 }] }, 'own-a'), sb = at(l, { spring: { dc01: [{ t: base.res.t, R: l.base.bends[0].R, angle: 90, vals: [1.8, 2.1, 1.9] }] } });
T.same('the own grade is used', own.res.mat.id, 'own-a'); T.ok('a stronger grade needs more force', own.plan.win.detail.F.cut > base.plan.win.detail.F.cut * 1.5, `${own.plan.win.detail.F.cut} and ${base.plan.win.detail.F.cut} kN`); T.ok('measured springback replaces the formula', sb.plan.win && !sb.plan.crashed.length, sb.plan.crashed.join('; '));
const rows = r => files.fileOf('json', 'x', { name: 'x.step', res: r.res, set: r.set, mods: [], kept: {}, sign: {}, cmp: null }), bend = r => JSON.parse(rows(r).data).bends[0].springback_deg; T.ok('its band holds the measured values', bend(sb)[0] <= 1.81 && bend(sb)[1] >= 2.09 && bend(sb)[1] < 3, JSON.stringify(bend(sb))); T.ok('and differs from the formula', JSON.stringify(bend(sb)) !== JSON.stringify(bend(base)), JSON.stringify(bend(base)));

// currency: prices are shown in it, the sums stay the same
const eur = at(l, { currency: 'EUR', fx: 0.5 }); T.same('prices are shown in euro', cash(10), '€5.00'); const page = files.fileOf('report', 'x', { name: 'x.step', res: eur.res, set: eur.set, mods: [], kept: {}, sign: {}, cmp: null }).data; T.ok('the report shows no dollar', page.includes('€') && !/\$\s?\d/.test(page), (/.{30}\$\s?\d.{20}/.exec(page) || [''])[0]);
const none = at(l, { currency: 'EUR' }); T.same('without a rate prices stay in dollars', cash(10), '$10.00'); T.same('the price itself does not change', unit(eur, 'prog'), unit(none, 'prog')); useShop(SHOP0()); T.ok('own grades leave with the shop data', !Mt.allMaterials().some(m => m.own));
T.end();
