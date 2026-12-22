// STEP (ISO 10303-21, AP214) writer: exact solids with names, colours and an assembly tree.
// A part used several times is written once and placed several times, as CAD systems do.

const num = x => { if (Math.abs(x) < 1e-12) return '0.'; let s = Number(x.toPrecision(12)).toString().toUpperCase(); if (!/[.E]/.test(s)) s += '.'; else if (/E/.test(s) && !/\./.test(s)) s = s.replace('E', '.E'); return s; };
const str = s => "'" + String(s).replace(/[^\x20-\x7e]/g, c => ({ '×': 'x', 'Ø': 'D', '°': 'deg', '–': '-', '—': '-', '’': '', 'ä': 'a', 'ö': 'o', 'å': 'a', 'é': 'e', 'µ': 'u', '≥': '>=', '≤': '<=' }[c] ?? '_')).replace(/'/g, "''") + "'";
const TF = b => (b ? '.T.' : '.F.');

// root: { name, children: [node] }; node: { name, solid?, color?, children?, place? } with place = { o, x, z }
export function writeStep(root, { file = 'tooling.step', author = '', org = '', system = 'Sheet Metal Feasibility Checker', time = new Date() } = {}) {
  const L = []; let id = 0; const add = s => { L.push(`#${++id}=${s};`); return '#' + id; };
  const pt = p => add(`CARTESIAN_POINT('',(${num(p[0])},${num(p[1])},${num(p[2])}))`), dirs = new Map();
  const dir = d => { const s = `(${num(+d[0].toFixed(12))},${num(+d[1].toFixed(12))},${num(+d[2].toFixed(12))})`; if (!dirs.has(s)) dirs.set(s, add(`DIRECTION('',${s})`)); return dirs.get(s); };
  const axis = a => add(`AXIS2_PLACEMENT_3D('',${pt(a.o)},${dir(a.z)},${dir(a.x)})`);
  const ac = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')"); add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ac})`);
  const pc = add(`PRODUCT_CONTEXT('',${ac},'mechanical')`), dc = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${ac},'design')`);
  const mm = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))'), rad = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))'), sr = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const un = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),${mm},'distance_accuracy_value','confusion accuracy')`);
  const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${un}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);
  const origin = axis({ o: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0] });

  const curve = c => {
    if (c.type === 'line') return add(`LINE('',${pt(c.p)},${add(`VECTOR('',${dir(c.d)},1.)`)})`);
    if (c.type === 'circle') return add(`CIRCLE('',${axis(c.ax)},${num(c.r)})`);
    const q = c.data; return add(`B_SPLINE_CURVE_WITH_KNOTS('',3,(${q.ctrl.map(pt).join(',')}),.UNSPECIFIED.,.F.,.F.,(${q.mults.join(',')}),(${q.knots.map(num).join(',')}),.UNSPECIFIED.)`);
  };
  const surface = s => {
    if (s.type === 'plane') return add(`PLANE('',${axis(s.ax)})`);
    if (s.type === 'cylinder') return add(`CYLINDRICAL_SURFACE('',${axis(s.ax)},${num(s.r)})`);
    if (s.type === 'cone') return add(`CONICAL_SURFACE('',${axis(s.ax)},${num(s.r)},${num(s.semi)})`);
    if (s.type === 'torus') return add(`TOROIDAL_SURFACE('',${axis(s.ax)},${num(s.R)},${num(s.r)})`);
    const q = s.data; return add(`B_SPLINE_SURFACE_WITH_KNOTS('',3,1,(${q.P.map(r => '(' + r.map(pt).join(',') + ')').join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,(${q.mu.join(',')}),(2,2),(${q.ku.map(num).join(',')}),(0.,1.),.UNSPECIFIED.)`);
  };
  const product = name => {
    const p = add(`PRODUCT(${str(name)},${str(name)},'',(${pc}))`); add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);
    const d = add(`PRODUCT_DEFINITION('design','',${add(`PRODUCT_DEFINITION_FORMATION('','',${p})`)},${dc})`); return { d, s: add(`PRODUCT_DEFINITION_SHAPE('','',${d})`) };
  };
  const styled = [], colours = new Map();
  const colour = hex => { if (!colours.has(hex)) { const v = [0, 2, 4].map(i => num(parseInt(hex.replace('#', '').slice(i, i + 2), 16) / 255)); colours.set(hex, add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${add(`COLOUR_RGB('',${v.join(',')})`)})`)}))`)})`)}))`)})`)}))`)); } return colours.get(hex); };
  const shell = (S, name) => {
    const vx = new Map(), ed = new Map(); for (const v of S.verts.values()) vx.set(v.id, add(`VERTEX_POINT('',${pt(v.p)})`));
    for (const e of S.edges.values()) ed.set(e.id, add(`EDGE_CURVE('',${vx.get(e.v0)},${vx.get(e.v1)},${curve(e.curve)},.T.)`));
    const F = S.faces.map(f => { const b = f.loops.map((l, i) => add(`${i ? 'FACE_BOUND' : 'FACE_OUTER_BOUND'}('',${add(`EDGE_LOOP('',(${l.edges.map(u => add(`ORIENTED_EDGE('',*,*,${ed.get(u.e.id)},${TF(u.fwd)})`)).join(',')}))`)},.T.)`)); return add(`ADVANCED_FACE('',(${b.join(',')}),${surface(f.surf)},${TF(f.sense)})`); });
    return add(`MANIFOLD_SOLID_BREP(${str(name)},${add(`CLOSED_SHELL('',(${F.join(',')}))`)})`);
  };
  const made = new Map();
  const leaf = n => {
    if (made.has(n.solid)) return made.get(n.solid); const p = product(n.name), b = shell(n.solid, n.name); if (n.color) styled.push(add(`STYLED_ITEM('color',(${colour(n.color)}),${b})`));
    const r = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${origin},${b}),${ctx})`); add(`SHAPE_DEFINITION_REPRESENTATION(${p.s},${r})`); const q = { d: p.d, r }; made.set(n.solid, q); return q;
  };
  let occ = 0;
  const node = n => {
    if (n.solid) return leaf(n);
    const kids = n.children.filter(c => c.solid || (c.children && c.children.length)).map(c => ({ c, q: node(c) })), p = product(n.name);
    const put = kids.map(k => axis(k.c.place ? k.c.place : { o: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0] })); const r = add(`SHAPE_REPRESENTATION('',(${[origin, ...put].join(',')}),${ctx})`); add(`SHAPE_DEFINITION_REPRESENTATION(${p.s},${r})`);
    kids.forEach((k, i) => {
      const u = add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${++occ}',${str(k.c.name)},'',${p.d},${k.q.d},$)`), s = add(`PRODUCT_DEFINITION_SHAPE('Placement','Placement of an item',${u})`), tr = add(`ITEM_DEFINED_TRANSFORMATION('','',${origin},${put[i]})`);
      const rel = add(`(REPRESENTATION_RELATIONSHIP('','',${k.q.r},${r})REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${tr})SHAPE_REPRESENTATION_RELATIONSHIP())`); add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${rel},${s})`);
    });
    return { d: p.d, r };
  };
  node(root); if (styled.length) add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${ctx})`);
  const iso = time.toISOString().slice(0, 19);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Press tool and strip layout'),'2;1');\nFILE_NAME(${str(file)},'${iso}',(${str(author)}),(${str(org)}),${str(system)},${str(system)},'');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
