// Built-in catalogue. Prices in SEK incl. VAT as shown on the store's Swedish site, checked 8–9 Dec 2026
// (MALM 140, BILLY with doors and the JYSK sofa beds: 26 Dec 2026).
// Sizes in metres: w = width (x), d = depth (y), h = height. price: null = not checked.
export const CHECKED = '2026-12-09';

export const STORES = {
  IKEA: { name: 'IKEA', url: 'https://www.ikea.com/se/' },
  JYSK: { name: 'JYSK', url: 'https://jysk.se/' },
  CLAS: { name: 'Clas Ohlson', url: 'https://www.clasohlson.com/se/' },
  KJELL: { name: 'Kjell & Company', url: 'https://www.kjell.com/se/' },
  JULA: { name: 'Jula', url: 'https://www.jula.se/' },
  OWN: { name: 'My items', url: '' },
  FIX: { name: 'Built-in', url: '' },
};

export const CATS = ['sleep', 'seating', 'tables', 'storage', 'work', 'hall', 'balcony', 'lighting', 'smart', 'safety', 'textiles', 'fixtures', 'decor'];

const I = (o) => o;
export const CATALOG = [
  // ---- sleep
  I({ id: 'ikea-malm-160', cat: 'sleep', store: 'IKEA', name: 'MALM bed frame + ÅBYGDA mattress 160×200', price: 5590, w: 1.76, d: 2.09, h: 1.0, model: 'bedFrame', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/malm-bed-frame-with-mattress-white-abygda-medium-firm-s59544778/', note: 'Slatted bases included' }),
  I({ id: 'ikea-malm-140', cat: 'sleep', store: 'IKEA', name: 'MALM bed frame + LURÖY slats 140×200', price: 2395, w: 1.56, d: 2.09, h: 1.0, model: 'bedFrame', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/malm-bed-frame-high-white-luroey-s69002431', note: 'Mattress sold separately' }),
  I({ id: 'jysk-gaula-160', cat: 'sleep', store: 'JYSK', name: 'GAULA + RESA continental bed 160×200', price: 13500, w: 1.6, d: 2.0, h: 0.77, model: 'continentalBed', color: 0xc8b8a0,
    url: 'https://jysk.se/sovrum/sangar/kontinentalsangar/kontinentalsang-160x200-cm-gaula-resa-sand-91-medium', note: 'Sale price (was 33 999 kr). Legs sold separately' }),
  I({ id: 'jysk-legs', cat: 'sleep', store: 'JYSK', name: 'Bed legs for continental bed (set of 4)', price: null, listOnly: true, w: 0, d: 0, h: 0,
    url: 'https://jysk.se/sovrum/sangar/kontinentalsangar/kontinentalsang-160x200-cm-gaula-resa-sand-91-medium', note: 'A 160 cm continental bed needs 2 sets' }),
  I({ id: 'ikea-kullen-2', cat: 'storage', store: 'IKEA', name: 'KULLEN chest of 2 drawers', price: 399, w: 0.35, d: 0.40, h: 0.49, model: 'drawers', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/kullen-chest-of-2-drawers-white-80309241/', note: 'Works as a bedside table' }),
  // ---- seating
  I({ id: 'ikea-klippan-2', cat: 'seating', store: 'IKEA', name: 'KLIPPAN 2-seat sofa, Vissle grey', price: 2995, w: 1.8, d: 0.88, h: 0.66, model: 'sofa', color: 0x8d9296,
    url: 'https://www.ikea.com/se/en/p/klippan-2-seat-sofa-vissle-grey-s79010614/' }),
  I({ id: 'jysk-holsted', cat: 'seating', store: 'JYSK', name: 'HOLSTED 2-seat sofa bed, grey', price: 900, w: 1.8, d: 0.92, h: 0.82, model: 'sofaBed', color: 0xa3a6a6,
    url: 'https://jysk.se/vardagsrum/baddsoffor/baddsoffa-holsted-gratt-tyg-natur', note: 'Folds out to 108×180 cm. Clearance price while stock lasts (was 2 199 kr)' }),
  I({ id: 'jysk-paradis', cat: 'seating', store: 'JYSK', name: 'PARADIS 3-seat sofa bed, light grey', price: 2999, w: 2.09, d: 0.83, h: 0.82, model: 'sofaBed', color: 0xc2c4c2,
    url: 'https://jysk.se/vardagsrum/baddsoffor/baddsoffa-paradis-ljusgratt-tyg-ekfargad', note: 'Folds out to 106×190 cm' }),
  I({ id: 'ikea-flintan', cat: 'work', store: 'IKEA', name: 'FLINTAN office chair', price: 799, w: 0.68, d: 0.68, h: 1.0, model: 'officeChair', color: 0x232323,
    url: 'https://www.ikea.com/se/en/p/flintan-office-chair-black-10489028/' }),
  // ---- tables
  I({ id: 'ikea-skalsta-4', cat: 'tables', store: 'IKEA', name: 'SKÅLSTA table + 4 chairs, 140×80', price: 2875, w: 1.44, d: 1.7, h: 0.75, model: 'diningSet', color: 0x6b4a33, chairColor: 0xb5412f,
    url: 'https://www.ikea.com/se/en/p/skalsta-table-and-4-chairs-walnut-effect-straight-black-grey-plastic-red-tubular-metal-black-grey-s19609366', note: 'Footprint includes the chairs' }),
  I({ id: 'any-dining-4', cat: 'tables', store: 'OWN', name: 'Dining table + 4 chairs, 120×75', price: null, w: 1.24, d: 1.65, h: 0.75, model: 'diningSet', color: 0xc9a77c, chairColor: 0xf4f3ef, note: 'Any brand. Footprint includes the chairs' }),
  I({ id: 'any-tv', cat: 'tables', store: 'OWN', name: 'TV on a low bench', price: null, w: 1.2, d: 0.4, h: 0.45, model: 'tvBench', color: 0xf4f3ef, note: 'Any brand' }),
  I({ id: 'ikea-lack-coffee', cat: 'tables', store: 'IKEA', name: 'LACK coffee table', price: 249, w: 0.9, d: 0.55, h: 0.45, model: 'lackTable', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/lack-coffee-table-white-90449905/' }),
  I({ id: 'ikea-lack-tv', cat: 'tables', store: 'IKEA', name: 'LACK TV bench', price: 199, w: 0.9, d: 0.26, h: 0.45, model: 'tvBench', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/lack-tv-bench-white-00450088/', note: 'Marked "last chance to buy". TV shown for scale' }),
  // ---- storage
  I({ id: 'ikea-brimnes-wardrobe', cat: 'storage', store: 'IKEA', name: 'BRIMNES wardrobe, 2 doors', price: 1495, w: 0.78, d: 0.5, h: 1.9, model: 'wardrobe', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/brimnes-wardrobe-with-2-doors-white-40400478/' }),
  I({ id: 'ikea-pax-forsand', cat: 'storage', store: 'IKEA', name: 'PAX / FORSAND wardrobe 100×60×201', price: 2295, w: 1.0, d: 0.6, h: 2.01, model: 'wardrobe', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/pax-forsand-wardrobe-white-white-s49500652', note: 'Interior fittings sold separately' }),
  I({ id: 'ikea-billy', cat: 'storage', store: 'IKEA', name: 'BILLY bookcase 80×28×202', price: 699, w: 0.8, d: 0.28, h: 2.02, model: 'bookcase', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/billy-bookcase-white-00263850/' }),
  I({ id: 'ikea-billy-doors', cat: 'storage', store: 'IKEA', name: 'BILLY / OXBERG with panel/glass doors 80×30×202', price: 1399, w: 0.8, d: 0.3, h: 2.02, model: 'bookcase', doors: true, color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/billy-oxberg-bookcase-with-panel-glass-doors-white-s69281776/' }),
  I({ id: 'ikea-kallax-2x4', cat: 'storage', store: 'IKEA', name: 'KALLAX shelving unit 77×147', price: 599, w: 0.77, d: 0.39, h: 1.47, model: 'cubeShelf', cols: 2, rows: 4, color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/kallax-shelving-unit-white-80275887/', note: 'Also works as a room divider' }),
  I({ id: 'ikea-kallax-2x2', cat: 'storage', store: 'IKEA', name: 'KALLAX shelving unit 77×77', price: 299, w: 0.77, d: 0.39, h: 0.77, model: 'cubeShelf', cols: 2, rows: 2, color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/sv/cat/kallax-hyllor-58285/' }),
  I({ id: 'ikea-boaxel-125', cat: 'storage', store: 'IKEA', name: 'BOAXEL wardrobe combination 125×40×201', price: 1715, w: 1.25, d: 0.4, h: 2.01, model: 'wallShelving', color: 0xffffff,
    url: 'https://www.ikea.com/se/en/p/boaxel-wardrobe-combination-white-s49332376/', note: 'Wall-mounted, good for a walk-in closet' }),
  // ---- work
  I({ id: 'ikea-micke', cat: 'work', store: 'IKEA', name: 'MICKE desk 105×50', price: 995, w: 1.05, d: 0.5, h: 0.75, model: 'desk', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/sv/p/micke-skrivbord-vit-80213074/' }),
  // ---- hall
  I({ id: 'ikea-tjusig-bench', cat: 'hall', store: 'IKEA', name: 'TJUSIG bench with shoe storage', price: 699, w: 1.08, d: 0.34, h: 0.5, model: 'shoeBench', color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/en/p/tjusig-bench-with-shoe-storage-white-70152702/' }),
  I({ id: 'ikea-tjusig-rack', cat: 'hall', store: 'IKEA', name: 'TJUSIG hat rack 79 cm', price: 199, w: 0.79, d: 0.32, h: 0.25, model: 'hatRack', mount: 'wall', elev: 1.6, color: 0xf4f3ef,
    url: 'https://www.ikea.com/se/sv/cat/kladhangare-kladstanger-10455/' }),
  // ---- balcony
  I({ id: 'jula-balcony-set', cat: 'balcony', store: 'JULA', name: 'Balcony set, table + 2 armchairs', price: 799, w: 1.6, d: 0.62, h: 0.87, model: 'balconySet', color: 0x3a3a3a,
    url: 'https://www.jula.se/catalog/tradgard/utemiljo/tradgardsmobler/mobelgrupper/balkongset-023687/', note: 'Chairs 58×59 cm, table 42×42 cm' }),
  I({ id: 'ikea-torparo-4', cat: 'balcony', store: 'IKEA', name: 'TORPARÖ table + 4 chairs, foldable 130×74', price: 2795, w: 1.34, d: 1.6, h: 0.74, model: 'diningSet', color: 0xffffff, chairColor: 0xffffff,
    url: 'https://www.ikea.com/se/en/p/torparoe-table-4-chairs-w-armrests-outdoor-foldable-white-white-s39581818' }),
  // ---- textiles / dividers
  I({ id: 'ikea-vidga-corner', cat: 'textiles', store: 'IKEA', name: 'VIDGA room divider for corner (ceiling track)', price: 717, w: 2.5, d: 0.08, h: 2.5, model: 'curtain', resizable: true, color: 0xcfd2cf,
    url: 'https://www.ikea.com/se/en/p/vidga-room-divider-for-corner-white-s69428245/', note: '3 rails of 140 cm + corner. Curtains sold separately' }),
  I({ id: 'ikea-vidga-track', cat: 'textiles', store: 'IKEA', name: 'VIDGA single track set 140 cm', price: 239, w: 1.4, d: 0.08, h: 2.5, model: 'curtain', resizable: true, color: 0xcfd2cf,
    url: 'https://www.ikea.com/se/en/p/vidga-single-track-set-white-s49428232/' }),
  I({ id: 'ikea-majgull-pair', cat: 'textiles', store: 'IKEA', name: 'MAJGULL room-darkening curtains, 1 pair', price: 499, listOnly: true, w: 0, d: 0, h: 0,
    url: 'https://www.ikea.com/se/en/p/majgull-room-darkening-curtains-1-pair-light-grey-with-heading-tape-90346752/', note: '145×300 cm each; plan ~1.5× the track length' }),
  // ---- lighting (fixtures)
  I({ id: 'ikea-hektar-pendant', cat: 'lighting', store: 'IKEA', name: 'HEKTAR pendant lamp 38 cm', price: 399, w: 0.38, d: 0.38, h: 0.6, model: 'pendant', mount: 'ceiling', color: 0x3d3f41,
    light: { sockets: 1, socket: 'E27', beam: 'down' }, url: 'https://www.ikea.com/se/en/p/hektar-pendant-lamp-dark-grey-40296108/', note: 'Bulb sold separately' }),
  I({ id: 'ikea-nymane-spot4', cat: 'lighting', store: 'IKEA', name: 'NYMÅNE ceiling spotlight, 4 spots', price: 449, w: 0.73, d: 0.07, h: 0.12, model: 'spotBar', mount: 'ceiling', color: 0xffffff,
    light: { sockets: 4, socket: 'GU10', beam: 'spot' }, url: 'https://www.ikea.com/se/en/p/nymane-ceiling-spotlight-with-4-spots-white-70337701', note: 'GU10 bulbs sold separately' }),
  I({ id: 'ikea-nymane-led45', cat: 'lighting', store: 'IKEA', name: 'NYMÅNE LED ceiling lamp 45 cm (1900 lm)', price: null, w: 0.45, d: 0.45, h: 0.08, model: 'ceilingDisc', mount: 'ceiling', color: 0xffffff,
    light: { sockets: 0, socket: 'integrated', lumen: 1900, kelvin: 2700, beam: 'down' }, url: 'https://www.ikea.com/se/en/p/nymane-led-ceiling-lamp-white-60526047', note: 'Built-in LED, 2700 K. Price not checked' }),
  I({ id: 'ikea-tagarp', cat: 'lighting', store: 'IKEA', name: 'TÅGARP floor uplighter', price: 149, w: 0.24, d: 0.24, h: 1.8, model: 'uplighter', color: 0x222222,
    light: { sockets: 1, socket: 'E27', beam: 'up' }, url: 'https://www.ikea.com/se/en/p/tagarp-floor-uplighter-black-white-20404095/', note: 'Bulb sold separately' }),
  // ---- bulbs (chosen per lamp, not placed)
  I({ id: 'ikea-solhetta-806', cat: 'bulb', store: 'IKEA', name: 'SOLHETTA LED E27 806 lm, warm white', price: 24.5, socket: 'E27', bulb: { lumen: 806, kelvin: [2700, 2700], smart: 'none' },
    url: 'https://www.ikea.com/se/en/p/hektar-pendant-lamp-dark-grey-80390359/', note: 'Sold as 2-pack for 49 kr' }),
  I({ id: 'ikea-kajplats-470', cat: 'bulb', store: 'IKEA', name: 'KAJPLATS smart E27 470 lm, white spectrum', price: 49, socket: 'E27', bulb: { lumen: 470, kelvin: [2200, 6500], smart: 'white' },
    url: 'https://www.ikea.com/se/sv/p/kajplats-led-ljuskaella-e27-470-lumen-smart-vitt-spektrum-klot-opalvit-00611307/', note: 'Matter; needs a hub for app control' }),
  I({ id: 'hue-ambiance-1100', cat: 'bulb', store: 'KJELL', name: 'Philips Hue White Ambiance E27 1100 lm', price: 324.5, socket: 'E27', bulb: { lumen: 1100, kelvin: [2200, 6500], smart: 'white' },
    url: 'https://www.kjell.com/se/varumarken/philips-hue/smarta-hem/philips-hue/philips-hue-underhallning', note: 'Sold as 2-pack for 649 kr' }),
  I({ id: 'hue-color-kit', cat: 'bulb', store: 'KJELL', name: 'Philips Hue White & Color E27 (Essential kit)', price: 333, socket: 'E27', bulb: { lumen: 806, kelvin: [2000, 6500], smart: 'color' },
    url: 'https://www.kjell.com/se/varumarken/philips-hue/ljud-bild/tv-tillbehor/backlight', note: 'Starter kit: 3 bulbs + Bridge for 999 kr' }),
  I({ id: 'gu10-led', cat: 'bulb', store: 'IKEA', name: 'LED bulb GU10 ~345 lm, warm white', price: null, socket: 'GU10', bulb: { lumen: 345, kelvin: [2700, 2700], smart: 'none' },
    url: 'https://www.ikea.com/se/sv/cat/ljuskallor-10716/', note: 'Price not checked' }),
  // ---- smart home
  I({ id: 'ikea-dirigera', cat: 'smart', store: 'IKEA', name: 'DIRIGERA smart home hub', price: 799, w: 0.1, d: 0.1, h: 0.17, model: 'hub', color: 0xffffff,
    url: 'https://www.ikea.com/se/sv/cat/smarta-hem-hubbar-55093/', note: 'Price as quoted on IKEA.se reviews; check before buying' }),
  // ---- safety
  I({ id: 'clas-smoke', cat: 'safety', store: 'CLAS', name: 'Smoke alarm, optical (from 2-pack)', price: 99.95, w: 0.1, d: 0.1, h: 0.05, model: 'smokeAlarm', mount: 'ceiling', color: 0xffffff,
    url: 'https://www.clasohlson.com/se/Brandvarnare%2C-2-pack/p/Pr366213000', note: '2-pack 199,90 kr (149,90 kr on offer to 4 Jan 2027)' }),
  // ---- fixtures that come with the flat (not priced)
  I({ id: 'fix-kitchen', cat: 'fixtures', store: 'FIX', name: 'Kitchen run (base + wall cabinets)', price: 0, w: 2.4, d: 0.62, h: 2.2, model: 'kitchenRun', resizable: true, color: 0xf2f0ea }),
  I({ id: 'fix-sink', cat: 'fixtures', store: 'FIX', name: 'Kitchen run with sink and hob', price: 0, w: 2.4, d: 0.62, h: 2.2, model: 'kitchenRun', sink: true, hob: true, resizable: true, color: 0xf2f0ea }),
  I({ id: 'fix-fridge', cat: 'fixtures', store: 'FIX', name: 'Fridge/freezer', price: 0, w: 0.6, d: 0.62, h: 1.86, model: 'fridge', color: 0xf7f7f5 }),
  I({ id: 'fix-tall', cat: 'fixtures', store: 'FIX', name: 'Tall cabinet', price: 0, w: 0.6, d: 0.6, h: 2.1, model: 'tallCabinet', color: 0xf2f0ea }),
  I({ id: 'fix-wc', cat: 'fixtures', store: 'FIX', name: 'WC', price: 0, w: 0.38, d: 0.65, h: 0.8, model: 'toilet', color: 0xffffff }),
  I({ id: 'fix-basin', cat: 'fixtures', store: 'FIX', name: 'Wash basin with cabinet', price: 0, w: 0.6, d: 0.45, h: 0.88, model: 'basin', color: 0xffffff }),
  I({ id: 'fix-shower', cat: 'fixtures', store: 'FIX', name: 'Shower area with glass screen', price: 0, w: 0.8, d: 0.85, h: 2.0, model: 'shower', color: 0xe6e6e3 }),
  I({ id: 'fix-washer', cat: 'fixtures', store: 'FIX', name: 'Washing machine', price: 0, w: 0.6, d: 0.55, h: 0.85, model: 'washer', color: 0xf3f3f3 }),
  I({ id: 'fix-washtower', cat: 'fixtures', store: 'FIX', name: 'Washer + dryer, stacked', price: 0, w: 0.6, d: 0.6, h: 1.72, model: 'washerTower', color: 0xf3f3f3 }),
  I({ id: 'fix-cornershower', cat: 'fixtures', store: 'FIX', name: 'Corner shower, rounded', price: 0, w: 0.9, d: 0.9, h: 2.0, model: 'cornerShower', color: 0xe6e6e3 }),
  I({ id: 'fix-wallcab', cat: 'fixtures', store: 'FIX', name: 'Wall cabinet', price: 0, w: 0.4, d: 0.3, h: 0.7, model: 'tallCabinet', mount: 'wall', elev: 1.4, color: 0xf2f0ea }),
  I({ id: 'fix-hatrack', cat: 'fixtures', store: 'FIX', name: 'Hat rack', price: 0, w: 0.6, d: 0.32, h: 0.25, model: 'hatRack', mount: 'wall', elev: 1.6, color: 0xf4f3ef }),
  I({ id: 'fix-loftstair', cat: 'fixtures', store: 'FIX', name: 'Loft stair', price: 0, w: 0.86, d: 1.25, h: 1.0, model: 'loftStair', color: 0xc9a77c, note: 'Height follows the loft. The arrow points to the top' }),
  I({ id: 'fix-stairs', cat: 'fixtures', store: 'FIX', name: 'Straight stair to next floor', price: 0, w: 0.9, d: 3.2, h: 2.75, model: 'stairs', color: 0xc9a77c, note: 'Height follows the floor-to-floor height' }),
  I({ id: 'fix-radiator', cat: 'fixtures', store: 'FIX', name: 'Radiator', price: 0, w: 1.0, d: 0.1, h: 0.6, model: 'radiator', color: 0xf4f4f2 }),
  // ---- decor (not priced)
  I({ id: 'deco-rug', cat: 'decor', store: 'OWN', name: 'Rug 200×140', price: null, w: 2.0, d: 1.4, h: 0.01, model: 'rug', resizable: true, color: 0xd9cbb8 }),
  I({ id: 'deco-plant', cat: 'decor', store: 'OWN', name: 'Large plant', price: null, w: 0.36, d: 0.36, h: 1.3, model: 'plant', color: 0x4f7a4a }),
];

export const byId = Object.fromEntries(CATALOG.map((c) => [c.id, c]));
export const defaultBulb = { E27: 'ikea-solhetta-806', GU10: 'gu10-led' };
