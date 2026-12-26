// Built-in templates: finished plans to start from. No street addresses; the sun uses the town.
import { uid } from './geom.js';
import { newFloor, newLoft, mkWall, mkItem } from './model.js';

// ---------------------------------------------------------------- 1 rok with a loft: a raised floor by the windows
// Traced from a landlord's plan, straightened from a photo, 70.7 px = 1 m. The scale agrees with the 60 cm kitchen and
// wardrobe units, the 90 cm door openings and the printed areas: 41.2 m² plus 11.4 m² loft.
// The loft is a platform about 1 m up, which fits the five treads drawn for its stair: six steps of 17 cm. Ceiling, kitchen,
// railing and furniture come from photo measurements, good to about 5 cm. Assumed: the height of the outer windows, the bed, the bathroom, and north.
// Origin: inner corner by the windows. x right, y towards the front door, metres.
function loftFlat() {
  const UP = 1.0, f = newFloor('', 2.63);
  const W = (a, b, t, ops = []) => f.walls.push(mkWall(a, b, t, false, ops));
  const XL = -0.113, XR = 4.048, XR2 = 4.377, Y0 = -0.279, YP = 8.363, YB = 10.736, Y1 = 13.295;
  const win = (x0, x1) => ({ type: 'window', pos: (x0 + x1) / 2 - XL, w: x1 - x0, sill: UP + 0.25, h: 1.2 });
  W([XL, Y0], [XR, Y0], 0.558, [win(0.069, 0.867), win(1.277, 2.074)]);
  W([XL, Y0], [XL, YB], 0.226); W([XL, YB], [XL, Y1], 0.494);                          // wall lining is thicker along the bathroom
  W([XR, Y0], [XR, 2.95], 0.355); W([XR, 2.95], [XR, YP], 0.47);
  W([XL, YP], [XR2, YP], 0.129, [
    { type: 'window', pos: 1.186 - XL, w: 1.12, sill: 1.18, h: 0.5 },                    // inner window to the hall
    { type: 'passage', pos: 2.622 - XL, w: 0.9, h: 2.1 },
  ]);
  W([XR2, YP], [XR2, Y1], 0.226);
  W([XL, YB], [2.41, YB], 0.29);
  W([2.41, YB], [2.41, Y1], 0.157, [{ type: 'door', pos: 12.248 - YB, w: 0.88, hinge: 1, side: -1 }]);
  W([XL, Y1], [2.41, Y1], 0.466);
  W([2.41, Y1], [XR2, Y1], 0.228, [{ type: 'entrance', pos: 3.316 - 2.41, w: 0.95, hinge: 1, side: 1 }]);
  W([4.1155, 13.047], [4.1155, 13.147], 0.297);                                         // pillar beside the front door
  const R = (x, y, type) => f.rooms.push({ id: uid(), x, y, name: '', type, ...(type === 'bath' ? {} : { floor: 'lino' }) });
  R(1.9, 5.2, 'living'); R(3.2, 9.6, 'hall'); R(1.2, 11.7, 'bath');
  // fittings that are drawn on the plan
  const put = (fl, cat, x, y, rot = 0, extra = {}) => fl.items.push(mkItem(cat, x, y, rot, extra)), I = (...a) => put(f, ...a);
  I('fix-loftstair', 0.43, 3.153, 0, { w: 0.86, d: 1.49 });                             // 25 cm longer than drawn: the handrail slopes 30°, so treads of 30 cm
  I('fix-fridge', 3.503, 5.398, 90, { w: 0.6, d: 0.6 });
  I('fix-kitchen-wall', 3.503, 6.999, 90, { h: 2.63 });
  I('fix-worklight', 3.68, 7.45, 90); I('fix-spot', 3.46, 10.6); I('fix-spot', 3.48, 11.9); I('clas-smoke', 3.29, 9.82, 0, { own: true });
  [['Cleaning cupboard (ST)', 8.724], ['Linen cupboard (L)', 9.315], ['Wardrobe (G)', 9.906], ['Wardrobe (G)', 10.497]].forEach(([name, y]) => I('fix-tall', 3.962, y, 90, { w: 0.59, d: 0.6, name }));
  I('fix-hatrack', 4.1, 11.12, 90, { w: 0.55, color: 0x232323 });
  I('fix-wallcab', 0.3, 11.07, -90, { w: 0.35, d: 0.33 });
  I('fix-basin', 0.345, 11.83, -90, { w: 0.54, d: 0.42 });
  I('fix-cornershower', 0.594, 12.673, 0, { w: 0.92, d: 0.77 });
  I('fix-wc', 1.443, 12.735, 180, { w: 0.36, d: 0.64 });
  I('fix-washtower', 2.017, 11.2, 0, { w: 0.6, d: 0.6 });
  I('fix-radiator', 2.02, 13.02, 180, { w: 0.55, d: 0.06, h: 0.5 });
  const loft = newLoft([[0, 0], [3.871, 0], [3.871, 2.935], [0, 2.935]], UP); Object.assign(loft.loft, { rail: 0.94, style: 'wood' });
  // furniture that is already there, so it is not priced. Where the exact model is not known, a common one stands in for it
  const own = (name, extra = {}) => ({ own: true, name, ...extra }), warm = { light: { on: true, bulb: 'ikea-solhetta-806', dim: 1, kelvin: 2700 } };
  put(loft, 'ikea-malm-160', 2.82, 1.42, 90, own('MALM bed 160×200'));
  put(loft, 'ikea-malm-2', 3.63, 2.54, 90, own('MALM chest of drawers'));
  // living area: the sofa bed has its back to the stair, the bookcase its back to the loft
  I('jysk-paradis', 1.315, 4.005, -90, own('Sofa bed (JYSK)', { color: 0x857b70, flip: true, pad: 0xdad7d0 }));
  I('ikea-billy-doors', 3.41, 3.1, 0, own('BILLY bookcase with doors'));
  I('any-tv-55', 3.6, 4.19, 90, own('55-inch TV'));
  I('ikea-lack-side', 3.03, 3.95, 0, own('LACK side table')); I('ikea-lack-side', 2.78, 4.53, 0, own('LACK side table, oak', { color: 0xbf9b68 }));
  I('ikea-lack-side', 2.47, 3.28, 0, own('LACK side table')); I('deco-vase', 2.64, 3.41, 90, own('Vase and small plant', { elev: 0.45 }));
  I('any-twig', 0.03, 4.35, -90, own('Twig with string lights'));
  // dining area
  I('any-oval', 0.89, 6.74, 90, own('Dining table', { d: 1.03 }));
  for (const [x, y, rot, pad] of [[0.85, 6.17, 0, 0x7a716a], [1.19, 6.5, 90, 0xa39682], [1.13, 7.42, 160, 0xcfc2a8], [0.63, 7.49, 180, 0xcfc2a8]]) I('any-chair', x, y, rot, own('Dining chair', { pad }));
  I('any-bench', 0.22, 7.05, -90, own('Green bench')); I('any-floor-lamp', 0.21, 8.05, 0, own('Floor lamp', warm));
  I('ikea-ivar-cabinet', 2.005, 7.89, 90, own('Pine cabinet')); I('any-branch-lamp', 1.93, 7.64, 180, own('Plant with branch lamp', { elev: 0.83, ...warm }));
  I('ikea-nissafors', 2.07, 7.2, 90, own('Black trolley'));
  return { v: 1, name: '1 rok with loft', site: { place: 'Jönköping', lat: 57.783, lon: 14.161, north: 0 }, floors: [f, loft], custom: [], updated: Date.now() };
}

// ---------------------------------------------------------------- example: 2 rok, 66.6 m², traced from a rental plan
// pixel coordinates of the original sketch, 44.7 px = 1 m, north points right on the plan.
function lundFlat() {
  const S = 44.7, P = (x, y) => [+((x - 222) / S).toFixed(3), +((y - 928) / S).toFixed(3)], m = (px) => +(px / S).toFixed(3);
  const f = newFloor('', 2.5);
  const W = (a, b, t, ext, ops = []) => { const w = mkWall(P(...a), P(...b), m(t), ext, ops.map((o) => ({ ...o, pos: m(o.pos), w: m(o.w) }))); f.walls.push(w); return w; };
  const slant = (y) => 694.99 - (y - 933) * 0.0846;
  // exterior
  W([324, 930.5], [slant(930.5), 930.5], 5, true);
  const yS0 = 930.5, yS1 = 1096;
  const sl = (y) => Math.hypot(slant(y) - slant(yS0), y - yS0);
  W([slant(yS0), yS0], [slant(yS1), yS1], 17.5, true, [
    { type: 'window', pos: sl(990) , w: 40, sill: 0.85, h: 1.3 },
    { type: 'window', pos: sl(1039), w: 24, sill: 0.85, h: 1.3 },
  ]);
  const bay = [[slant(1096), 1096], [682, 1100], [716, 1140], [713, 1182], [675, 1210]];
  W(bay[0], bay[1], 7, true);
  for (let i = 1; i < 4; i++) {
    const [a, b] = [bay[i], bay[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    W(a, b, 7, true, [{ type: 'window', pos: L / 2, w: L - 10, sill: 0.55, h: 1.6 }]);
  }
  W([675, 1210], [666, 1278.5], 13, true);
  W([666, 1278.5], [241.25, 1278.5], 13, true, [
    { type: 'window', pos: 666 - 516.5, w: 85, sill: 0.8, h: 1.35 },
    { type: 'window', pos: 666 - 328.5, w: 89, sill: 0.8, h: 1.35 },
  ]);
  W([241.25, 1278.5], [241.25, 1096], 4.5, true);
  W([241.25, 1096], [324, 1096], 4, true);
  W([324, 1096], [324, 930.5], 4, true, [{ type: 'entrance', pos: 1096 - 1053, w: 38, hinge: 1, side: -1 }]);
  // interior
  W([324, 1096], [slant(1096), 1096], 4, false, [
    { type: 'door', pos: 401.5 - 324, w: 39, hinge: 1, side: 1 },
    { type: 'passage', pos: 465.5 - 324, w: 49 },
  ]);
  W([426.5, 1096], [426.5, 1278.5], 3, false, [{ type: 'sliding', pos: 1211.5 - 1096, w: 41 }]);
  W([324, 1015.5], [525.5, 1015.5], 3, false, [
    { type: 'door', pos: 357.5 - 324, w: 39, hinge: 0, side: 1 },
    { type: 'door', pos: 496.5 - 324, w: 39, hinge: 1, side: 1 },
  ]);
  W([401.5, 930.5], [401.5, 1015.5], 19, false);
  W([525.5, 930.5], [525.5, 1096], 3, false, [{ type: 'door', pos: 1068.5 - 930.5, w: 39, hinge: 1, side: -1 }]);

  const R = (x, y, name, type) => f.rooms.push({ id: uid(), x: P(x, y)[0], y: P(x, y)[1], name, type });
  R(600, 1050, '', 'bedroom'); R(560, 1190, '', 'living'); R(330, 1190, '', 'kitchen');
  R(420, 1055, '', 'hall'); R(360, 970, '', 'closet'); R(470, 975, '', 'bath');

  // furniture, plan metres (x right, y down); rot clockwise, front of item faces +y at rot 0
  const bo = P(527, 933), lo = P(428, 1098), ko = P(244, 1098), ho = P(326, 1017), co = P(326, 933), wo = P(411, 933);
  const I = (cat, o, x, y, rot = 0, extra = {}) => f.items.push(mkItem(cat, +(o[0] + x).toFixed(3), +(o[1] + y).toFixed(3), rot, extra));
  // bedroom
  I('ikea-malm-160', bo, 2.05, 1.045, 0);
  I('ikea-kullen-2', bo, 0.945, 0.22, 0); I('ikea-kullen-2', bo, 3.155, 0.22, 0);
  I('ikea-brimnes-wardrobe', bo, 0.25, 1.24, -90);
  I('ikea-micke', bo, 3.03, 2.84, 90); I('ikea-flintan', bo, 2.45, 2.84, -90);
  I('deco-rug', bo, 2.05, 1.75, 0);
  I('ikea-hektar-pendant', bo, 2.0, 1.9, 0, { light: { on: true, bulb: 'ikea-kajplats-470', dim: 1, kelvin: 2700 } });
  I('clas-smoke', bo, 1.7, 2.3, 0);
  // living room with sleeping nook
  I('jysk-gaula-160', lo, 4.0, 1.03, 0); I('jysk-legs', lo, 4.0, 1.03, 0, { qty: 2 });
  I('ikea-kullen-2', lo, 5.03, 0.22, 0);
  I('ikea-vidga-track', lo, 2.75, 1.33, 90, { w: 2.54 });
  I('ikea-vidga-corner', lo, 4.455, 2.6, 0, { w: 1.89 });
  I('ikea-majgull-pair', lo, 4.0, 1.03, 0, { qty: 3 });
  I('ikea-micke', lo, 5.97, 1.375, 90); I('ikea-flintan', lo, 5.42, 1.375, -90);
  I('ikea-klippan-2', lo, 2.29, 1.40, 90);
  I('ikea-lack-coffee', lo, 1.175, 1.40, -90);
  I('ikea-lack-tv', lo, 0.13, 1.40, -90);
  I('deco-rug', lo, 1.25, 1.40, -90, { w: 2.0, d: 1.5, color: 0x8a9a8e });
  I('ikea-tagarp', lo, 2.35, 0.25, 0, { light: { on: true, bulb: 'hue-color-kit', dim: 0.8, kelvin: 2700, color: '#ffb36b' } });
  I('deco-plant', lo, 3.55, 3.55, 0);
  I('ikea-billy', lo, 4.58, 3.75, 180);
  I('ikea-nymane-spot4', lo, 1.3, 1.4, 90, { light: { on: true, bulb: 'gu10-led', dim: 1, kelvin: 2700 } });
  I('ikea-hektar-pendant', lo, 4.0, 1.1, 0, { light: { on: false, bulb: 'ikea-kajplats-470', dim: 0.6, kelvin: 2200 } });
  I('clas-smoke', lo, 1.6, 2.6, 0);
  // walk-in closet
  I('ikea-boaxel-125', co, 0.74, 0.2, 0);
  // kitchen
  I('ikea-skalsta-4', ko, 2.30, 2.25, 0);
  I('fix-tall', ko, 2.655, 0.3, 0);
  I('fix-kitchen', ko, 1.48, 0.31, 0, { w: 1.7 });
  I('fix-sink', ko, 0.31, 1.82, -90, { w: 2.44 });
  I('fix-fridge', ko, 0.31, 3.46, -90);
  I('ikea-hektar-pendant', ko, 2.3, 2.25, 0, { light: { on: true, bulb: 'ikea-solhetta-806', dim: 1, kelvin: 2700 } });
  I('ikea-dirigera', ko, 2.95, 0.75, 0, { elev: 0.9 });
  // hall
  I('ikea-tjusig-bench', ho, 0.6, 1.55, 180);
  I('ikea-tjusig-rack', ho, 0.6, 1.56, 180);
  I('ikea-nymane-led45', ho, 2.0, 0.85, 0, { light: { on: true, dim: 1, kelvin: 2700 } });
  I('clas-smoke', ho, 2.6, 0.85, 0);
  // bathroom (fixtures come with the flat)
  I('fix-shower', wo, 0.39, 0.46, 0);
  I('fix-basin', wo, 1.12, 0.24, 0);
  I('fix-wc', wo, 1.77, 0.34, 0);
  I('fix-washer', wo, 1.12, 1.48, 0);
  return { v: 1, name: 'Example: 2 rok, 66.6 m²', site: { place: 'Lund', lat: 55.705, lon: 13.191, north: 90 }, floors: [f], custom: [], updated: Date.now() };
}

export const TEMPLATES = [
  // v goes up when a template is corrected; news says what changed
  { id: 'loft', v: 3, make: loftFlat, title: { en: '1 room with loft', sv: '1 rok med loft' }, sub: { en: '41.2 m² + 11.4 m² raised loft, furnished', sv: '41,2 m² + 11,4 m² upphöjt loft, möblerad' },
    news: { en: 'Corrected: 2.63 m ceiling, the kitchen unit by unit, a timber loft railing and new furniture positions.', sv: 'Rättat: 2,63 m i tak, köket skåp för skåp, lofträcke i trä och nya möbelplaceringar.' } },
  { id: 'lund', make: lundFlat, title: { en: '2 rooms, furnished', sv: '2 rok, möblerad' }, sub: { en: '66.6 m², walk-in closet and bay window', sv: '66,6 m², klädkammare och burspråk' } },
];
export const templateById = (id) => TEMPLATES.find((q) => q.id === id);
