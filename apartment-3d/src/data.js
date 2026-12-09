// Geometry traced from the LKF floor-plan sketch (scale bar: 44.7 px = 1 m)
// and furniture picked from IKEA.se / JYSK.se (prices checked Dec 2026).
// Plan pixel coords -> metres: X = (px - 222) / S, Z = (py - 928) / S.

export const S = 44.7;
export const H = 2.5;          // ceiling height (not on the plan; Swedish standard)
export const X = (px) => (px - 222) / S;
export const Z = (py) => (py - 928) / S;

const rect = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

// bedroom exterior wall is slanted
const xin = (y) => (y <= 933 ? 686.4 : 686.4 - (y - 933) * 0.0846);
const xout = (y) => 704 - (y - 928) * 0.0846;
const slab = (ya, yb) => [[xin(ya), ya], [xout(ya), ya], [xout(yb), yb], [xin(yb), yb]];

// ---- wall pieces: {poly (px), y0, y1 (m), kind}
// kind: 'wall' (collides), 'lintel' (above openings), 'sill' (under windows, collides)
export const walls = [];
const W = (poly, y0 = 0, y1 = H, kind = 'wall', tag = '') => walls.push({ poly, y0, y1, kind, tag });

// exterior / enclosing
W(rect(322, 928, 704, 933));
W([[686.4, 928], [704, 928], [xout(933), 933], [686.4, 933]]);
for (const [a, b] of [[933, 970], [1010, 1027], [1051, 1101]]) W(slab(a, b), 0, H, 'wall', 'ext');
const winSlant = [[970, 1010], [1027, 1051]];
for (const [a, b] of winSlant) { W(slab(a, b), 0, 0.85, 'sill', 'ext'); W(slab(a, b), 2.15, H, 'lintel', 'ext'); }
W([[672.6, 1094], [690, 1094], [690, 1101], [684, 1104], [676, 1104]], 0, H, 'wall', 'ext');
W([[668, 1213], [676, 1206], [682, 1209], [674, 1285], [657, 1285], [657, 1272], [662, 1220]], 0, H, 'wall', 'ext');
for (const [a, b] of [[222, 284], [373, 474], [559, 666]]) W(rect(a, 1272, b, 1285), 0, H, 'wall', 'ext');
export const southWindows = [[284, 373], [474, 559]];
for (const [a, b] of southWindows) { W(rect(a, 1272, b, 1285), 0, 0.8, 'sill', 'ext'); W(rect(a, 1272, b, 1285), 2.15, H, 'lintel', 'ext'); }
W(rect(222, 1234, 243.5, 1285), 0, H, 'wall', 'ext');
W(rect(239, 1094, 243.5, 1234));
W(rect(322, 928, 326, 1034)); W(rect(322, 1072, 326, 1098));
W(rect(322, 1034, 326, 1072), 2.05, H, 'lintel');                    // over front door
// interior
W(rect(239, 1094, 382, 1098)); W(rect(421, 1094, 441, 1098)); W(rect(490, 1094, 689, 1098));
W(rect(382, 1094, 421, 1098), 2.05, H, 'lintel');                    // kitchen door
W(rect(441, 1094, 490, 1098), 2.1, H, 'lintel');                     // hall -> living passage
W(rect(425, 1098, 428, 1191)); W(rect(425, 1232, 428, 1272));
W(rect(425, 1191, 428, 1232), 2.05, H, 'lintel');                    // sliding door
W(rect(326, 1014, 338, 1017)); W(rect(377, 1014, 477, 1017)); W(rect(516, 1014, 527, 1017));
W(rect(338, 1014, 377, 1017), 2.05, H, 'lintel'); W(rect(477, 1014, 516, 1017), 2.05, H, 'lintel');
W(rect(392, 933, 395, 1014)); W(rect(395, 933, 408, 1014), 0, H, 'wall', 'shaft'); W(rect(408, 933, 411, 1014));
W(rect(524, 933, 527, 1049)); W(rect(524, 1088, 527, 1094));
W(rect(524, 1049, 527, 1088), 2.05, H, 'lintel');                    // bedroom door

// windows (for glass + frames): segments in px, sill / head heights
export const windows = [
  ...winSlant.map(([a, b]) => ({ a: [(xin(a) + xout(a)) / 2, a], b: [(xin(b) + xout(b)) / 2, b], sill: 0.85, head: 2.15 })),
  ...southWindows.map(([a, b]) => ({ a: [a, 1278.5], b: [b, 1278.5], sill: 0.8, head: 2.15 })),
];
export const bay = { pts: [[682, 1100], [716, 1140], [713, 1182], [675, 1210]], thick: 7, sill: 0.55, head: 2.15 };

// floor outline (whole flat) and bathroom tiles
export const outline = [[322, 928], [704, 928], [689.6, 1098], [690, 1100], [716, 1140], [713, 1182], [675, 1210],
  [682, 1209], [674, 1285], [222, 1285], [222, 1234], [239, 1234], [239, 1094], [322, 1094]];
export const bathFloor = rect(411, 933, 524, 1014);

// doors: hinge (px), leaf direction angle (deg, 0 = +x screen right, 90 = +y screen down), width px
export const doors = [
  { name: 'Entrance', hinge: [324, 1072], open: false, to: [324, 1034] },
  { name: 'KLK', hinge: [338, 1017], open: true, to: [338, 1055] },
  { name: 'WC', hinge: [516, 1017], open: true, to: [516, 1055] },
  { name: 'Bedroom', hinge: [526, 1088], open: true, to: [564, 1088] },
  { name: 'Kitchen', hinge: [421, 1098], open: true, to: [421, 1137] },
];

// rooms: inner origin (px) used for furniture placement, label position (local m)
export const rooms = {
  bedroom: { o: [527, 933], name: 'Bedroom', sv: 'Sovrum', area: 12.3, label: [1.8, 2.7], spawn: [1.0, 3.1, -0.5] },
  living: { o: [428, 1098], name: 'Living room', sv: 'Vardagsrum', area: 22.5, label: [2.0, 3.2], spawn: [0.6, 3.3, -0.95] },
  kitchen: { o: [244, 1098], name: 'Kitchen', sv: 'Kök', area: 15.8, label: [2.3, 1.2], spawn: [3.5, 3.3, 0.8] },
  hall: { o: [326, 1017], name: 'Hall', sv: 'Hall', area: 7.6, label: [2.4, 0.86], spawn: [0.65, 0.8, -1.57] },
  klk: { o: [326, 933], name: 'Walk-in closet', sv: 'KLK', area: 2.7, label: [0.74, 1.2], spawn: [0.75, 1.45, 0] },
  wc: { o: [411, 933], name: 'Bathroom', sv: 'WC/dusch', area: 4.6, label: [1.26, 1.25], spawn: [1.55, 1.5, 0.25, -0.42] },
};
// spawn: [x, z, yaw] in room-local metres; yaw 0 looks toward -Z (screen up)

// ---- products (prices SEK incl. VAT, as listed on the store pages, Dec 2026)
export const products = {
  malm: { name: 'MALM bed frame + ÅBYGDA mattress', detail: 'White, 160×200, medium firm, slatted bases included', store: 'IKEA', price: 5590, size: '176 × 209 cm, headboard 100 cm', url: 'https://www.ikea.com/se/en/p/malm-bed-frame-with-mattress-white-abygda-medium-firm-s59544778/' },
  kullen: { name: 'KULLEN chest of 2 drawers', detail: 'White, used as bedside table', store: 'IKEA', price: 399, size: '35 × 40 × 49 cm', url: 'https://www.ikea.com/se/en/p/kullen-chest-of-2-drawers-white-80309241/' },
  brimnes: { name: 'BRIMNES wardrobe, 2 doors', detail: 'White', store: 'IKEA', price: 1495, size: '78 × 50 × 190 cm', url: 'https://www.ikea.com/se/en/p/brimnes-wardrobe-with-2-doors-white-40400478/' },
  micke: { name: 'MICKE desk', detail: 'White', store: 'IKEA', price: 995, size: '105 × 50 × 75 cm', url: 'https://www.ikea.com/se/sv/p/micke-skrivbord-vit-80213074/' },
  flintan: { name: 'FLINTAN office chair', detail: 'Black', store: 'IKEA', price: 799, size: '71 × 71 cm, seat 45–58 cm', url: 'https://www.ikea.com/se/en/p/flintan-office-chair-black-10489028/' },
  gaula: { name: 'GAULA + RESA continental bed', detail: 'Sand-91, 160×200, medium (your pick). Headboard not included', store: 'JYSK', price: 13500, size: '160 × 200 × 62 cm', url: 'https://jysk.se/sovrum/sangar/kontinentalsangar/kontinentalsang-160x200-cm-gaula-resa-sand-91-medium' },
  legs: { name: 'Bed legs for GAULA (8 needed)', detail: 'Sold separately at JYSK, e.g. 15 cm, 4 per set → 2 sets. Price not listed on the bed page', store: 'JYSK', price: null, size: '2 sets × 4 legs', url: 'https://jysk.se/sovrum/sangar/kontinentalsangar/kontinentalsang-160x200-cm-gaula-resa-sand-91-medium' },
  vidga: { name: 'VIDGA room divider for corner', detail: 'Ceiling track kit: 3 rails, corner, gliders', store: 'IKEA', price: 717, size: '3 × 140 cm track', url: 'https://www.ikea.com/se/en/p/vidga-room-divider-for-corner-white-s69428245/' },
  vidgaExtra: { name: 'VIDGA single track set', detail: 'Extra 140 cm rail: the L-shaped track is ~5.0 m', store: 'IKEA', price: 239, size: '140 cm', url: 'https://www.ikea.com/se/en/p/vidga-single-track-set-white-s49428232/' },
  majgull: { name: 'MAJGULL room darkening curtains ×3 pairs', detail: 'Light grey, 145×300 per curtain; cut to ceiling height', store: 'IKEA', price: 1497, size: '6 panels × 145 cm', url: 'https://www.ikea.com/se/en/p/majgull-room-darkening-curtains-1-pair-light-grey-with-heading-tape-90346752/' },
  klippan: { name: 'KLIPPAN 2-seat sofa', detail: 'Vissle grey, washable cover', store: 'IKEA', price: 2995, size: '180 × 88 × 66 cm', url: 'https://www.ikea.com/se/en/p/klippan-2-seat-sofa-vissle-grey-s79010614/' },
  lackTable: { name: 'LACK coffee table', detail: 'White', store: 'IKEA', price: 249, size: '90 × 55 × 45 cm', url: 'https://www.ikea.com/se/en/p/lack-coffee-table-white-90449905/' },
  lackTV: { name: 'LACK TV bench', detail: 'White (marked "last chance to buy")', store: 'IKEA', price: 199, size: '90 × 26 × 45 cm', url: 'https://www.ikea.com/se/en/p/lack-tv-bench-white-00450088/' },
  billy: { name: 'BILLY bookcase', detail: 'White (599 kr in store)', store: 'IKEA', price: 699, size: '80 × 28 × 202 cm', url: 'https://www.ikea.com/se/en/p/billy-bookcase-white-00263850/' },
  boaxel: { name: 'BOAXEL wardrobe combination', detail: 'White, wall-mounted: shelves, baskets, rail', store: 'IKEA', price: 1715, size: '125 × 40 × 201 cm', url: 'https://www.ikea.com/se/en/p/boaxel-wardrobe-combination-white-s49332376/' },
  skalsta: { name: 'SKÅLSTA table + 4 chairs', detail: 'Walnut effect / red shells', store: 'IKEA', price: 2875, size: 'Table 140 × 80 cm', url: 'https://www.ikea.com/se/en/p/skalsta-table-and-4-chairs-walnut-effect-straight-black-grey-plastic-red-tubular-metal-black-grey-s19609366' },
  tjusigBench: { name: 'TJUSIG bench with shoe storage', detail: 'White, ~8 pairs of shoes', store: 'IKEA', price: 699, size: '108 × 34 × 50 cm', url: 'https://www.ikea.com/se/en/p/tjusig-bench-with-shoe-storage-white-70152702/' },
  tjusigRack: { name: 'TJUSIG hat rack', detail: 'White, wall-mounted above the bench', store: 'IKEA', price: 199, size: '79 cm wide', url: 'https://www.ikea.com/se/en/p/tjusig-hat-rack-white-40152633/' },
};

// ---- placements: [productKey|null, builder, room, localX, localZ, rotDeg, owner, extra]
// builder origin = footprint centre on floor, front faces +Z (screen down) at rot 0.
// rot 90 -> front faces +X, -90 -> -X, 180 -> -Z.
export const placements = [
  // Bedroom — person A
  { p: 'malm', b: 'malmBed', room: 'bedroom', x: 2.05, z: 1.045, rot: 0, owner: 'A' },
  { p: 'kullen', b: 'kullen', room: 'bedroom', x: 0.945, z: 0.22, rot: 0, owner: 'A', lamp: true },
  { p: 'kullen', b: 'kullen', room: 'bedroom', x: 3.155, z: 0.22, rot: 0, owner: 'A', lamp: true },
  { p: 'brimnes', b: 'brimnes', room: 'bedroom', x: 0.25, z: 1.24, rot: 90, owner: 'A' },
  { p: 'micke', b: 'micke', room: 'bedroom', x: 3.03, z: 2.84, rot: -90, owner: 'A' },
  { p: 'flintan', b: 'flintan', room: 'bedroom', x: 2.45, z: 2.84, rot: 90, owner: 'A' },
  { p: null, b: 'rug', room: 'bedroom', x: 2.05, z: 1.75, rot: 0, w: 2.0, d: 1.4, color: 0xd9cbb8 },

  // Living room — person B sleeping nook behind curtains
  { p: 'gaula', b: 'continentalBed', room: 'living', x: 4.0, z: 1.03, rot: 0, owner: 'B' },
  { p: 'kullen', b: 'kullen', room: 'living', x: 5.03, z: 0.22, rot: 0, owner: 'B', lamp: true },
  { p: 'vidga', b: 'curtains', room: 'living', x: 0, z: 0, rot: 0, owner: 'B',
    path: [[2.75, 0.06], [2.75, 2.6], [5.40, 2.6]], openFrom: 2.58, openTo: 3.3 },
  { p: 'micke', b: 'micke', room: 'living', x: 5.97, z: 1.375, rot: -90, owner: 'B' },
  { p: 'flintan', b: 'flintan', room: 'living', x: 5.42, z: 1.375, rot: 90, owner: 'B' },

  // Living room — shared
  { p: 'klippan', b: 'klippan', room: 'living', x: 2.29, z: 1.40, rot: -90, owner: 'shared' },
  { p: 'lackTable', b: 'lackTable', room: 'living', x: 1.175, z: 1.40, rot: 90, owner: 'shared' },
  { p: 'lackTV', b: 'lackTV', room: 'living', x: 0.13, z: 1.40, rot: 90, owner: 'shared', tv: true },
  { p: null, b: 'rug', room: 'living', x: 1.25, z: 1.40, rot: 90, w: 2.0, d: 1.5, color: 0x8a9a8e },
  { p: null, b: 'floorLamp', room: 'living', x: 2.35, z: 0.25, rot: 0 },
  { p: null, b: 'plant', room: 'living', x: 3.55, z: 3.55, rot: 0, big: true },
    { p: 'billy', b: 'billy', room: 'living', x: 4.58, z: 3.75, rot: 180, owner: 'shared' },

  // Walk-in closet — person B
  { p: 'boaxel', b: 'boaxel', room: 'klk', x: 0.74, z: 0.2, rot: 0, owner: 'B' },

  // Kitchen — shared
  { p: 'skalsta', b: 'skalsta', room: 'kitchen', x: 2.30, z: 2.25, rot: 0, owner: 'shared' },
  { p: null, b: 'kitchen', room: 'kitchen', x: 0, z: 0, rot: 0 },

  // Hall — shared
  { p: 'tjusigBench', b: 'tjusigBench', room: 'hall', x: 0.6, z: 1.55, rot: 180, owner: 'shared' },
  { p: 'tjusigRack', b: 'tjusigRack', room: 'hall', x: 0.6, z: 1.56, rot: 180, owner: 'shared' },

  // Bathroom fixtures (already in the flat)
  { p: null, b: 'bathroom', room: 'wc', x: 0, z: 0, rot: 0 },
];

// items that were not placed in 3D but belong to the list
export const extraListItems = [{ p: 'legs', owner: 'B' }, { p: 'vidgaExtra', owner: 'B' }, { p: 'majgull', owner: 'B' }];
