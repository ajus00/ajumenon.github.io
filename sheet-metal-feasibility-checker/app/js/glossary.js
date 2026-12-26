// The words of the press shop, explained where they stand. Every entry: id, the name in the list, what it means, and the
// ways it is written in a sentence. The first time a word appears in a panel it becomes a button that opens its meaning,
// with a small drawing from wordpics.js where one helps.
import { wordPic } from './wordpics.js';
const W = (id, name, say, ...forms) => ({ id, name, say, forms: forms.length ? forms : [name.toLowerCase()] });
export const WORDBOOK = [
  ['The part', [
    W('blank', 'Blank', 'The flat piece of sheet that becomes the part, before anything is bent or drawn.', 'flat blank', 'blank', 'blanks'),
    W('burr', 'Burr', 'The sharp ridge on the side of the cut where the punch leaves the sheet. Up to about a tenth of the thickness is normal.', 'burr', 'burrs'),
    W('deburr', 'Deburring', 'Taking the burr off, for example with a brush, or in a drum with grinding stones.', 'deburring', 'deburred'),
    W('relief', 'Bend relief', 'A small slot at the end of a bend. It lets the bent metal move without tearing the flat metal beside it.', 'bend relief', 'reliefs', 'relief'),
    W('web', 'Web', 'The strip of metal left between two openings, or between an opening and the edge.', 'web', 'webs'),
    W('flange', 'Flange', 'The part of the sheet that stands up after a bend.', 'flange', 'flanges'),
    W('hem', 'Hem', 'An edge folded back on itself by 180°, for a safe or stiff edge.', 'hem', 'hems'),
    W('offset', 'Offset', 'Two opposite bends so close together that one tool makes both in one hit. Also called a Z or a joggle.', 'offset', 'offsets'),
    W('emboss', 'Emboss', 'A shallow shape pressed into the sheet without cutting it, for example a raised pad or a stiffening rib.', 'emboss', 'embosses'),
    W('half', 'Half shear', 'A pin that a punch pushes about half out of the sheet. It stays joined to the sheet and locates another part, for example before welding. Also called a semi-pierced pin.', 'half shear', 'half shears', 'half-shear'),
    W('louvre', 'Louvre', 'A slit with one lip pushed up, for air. One punch cuts and forms it.', 'louvre', 'louvres'),
    W('collar', 'Collar', 'The rim of a hole pulled up into a short tube, usually to get enough length for a thread. Also called an extruded hole.', 'collar', 'collars'),
    W('lance', 'Lanced tab', 'A tab cut on three sides and bent on the fourth in the same hit.', 'lanced tab', 'lanced tabs'),
    W('sink', 'Countersink', 'A cone pressed or cut around a hole, so the head of a screw lies flush.', 'countersink', 'countersinks'),
    W('bore', 'Counterbore', 'A hole with a wider, flat step at the top, so the head of a screw lies below the surface.', 'counterbore', 'counterbores'),
    W('t', 't', 'The thickness of the sheet. “2 t” means two times the thickness.', '2 t', '3 t', '4 t', '1.5 t', '2.5 t'),
  ]],
  ['Bending', [
    W('grain', 'Rolling direction', 'The direction in which the mill rolled the sheet. A bend that runs along it cracks earlier than a bend across it.', 'rolling direction', 'grain direction', 'along the grain', 'across the grain', 'grain'),
    W('rt', 'R/t', 'Inside bend radius divided by the sheet thickness. The smaller it is, the more the outside of the bend is stretched.', 'R/t'),
    W('neutral', 'Neutral layer', 'The layer inside the sheet that is neither stretched nor pressed together in a bend.', 'neutral axis', 'neutral layer'),
    W('k', 'K-factor', 'Tells how deep in the sheet the neutral layer lies: 0 is the inside face, 0.5 the middle. It sets the length of the flat blank.', 'K-factor', 'K factor'),
    W('allow', 'Bend allowance', 'The length of sheet a bend uses up, measured along the neutral layer. The flat blank is the flat pieces plus one allowance per bend.', 'bend allowance', 'allowance'),
    W('spring', 'Springback', 'When the tool opens, a bend opens again by a few degrees, because part of the bending was elastic.', 'springback', 'springs back'),
    W('over', 'Overbending', 'Bending a little too far on purpose, so the part springs back to the angle on the drawing.', 'overbending', 'overbend', 'overbent'),
    W('restrike', 'Restrike', 'A second hit on a bend in a later station. It sets the angle again after the first springback.', 'restrike', 'restruck'),
    W('brake', 'Press brake', 'A long, narrow press that makes one straight bend at a time. An operator or a robot moves the part.', 'press brake', 'press brakes'),
    W('v', 'V-die', 'The lower tool of a press brake. V16 has an opening of 16 mm. A wider V gives a larger radius and needs a longer flange.', 'V-die', 'V-dies'),
    W('air', 'Air bending', 'The normal way on a press brake: the punch pushes the sheet into a V without pressing it to the bottom, so it touches in three places. The angle follows from the depth.', 'air bending'),
    W('bottom', 'Bottoming', 'The sheet is pressed against the sides of the die at the end of the stroke. The angle holds better and the force is 3 to 5 times higher.', 'bottoming'),
    W('coin', 'Coining', 'Pressing so hard that the metal flows and takes the exact shape of the tool. 5 to 10 times the force of air bending.', 'coining', 'coined', 'coins'),
  ]],
  ['Ways to make it', [
    W('prog', 'Progressive die', 'One tool with several stations. A strip of sheet moves on by one step at every stroke, and a finished part falls out at the end.', 'progressive die', 'progressive dies'),
    W('compound', 'Compound die', 'A die that cuts the holes and the outline in one stroke, so they are very accurate to each other.', 'compound die'),
    W('transfer', 'Transfer die', 'Several dies in one large press. Grippers carry the loose part from one to the next, so it needs no strip.', 'transfer die'),
    W('turret', 'Punching machine', 'A machine with a magazine of small standard punches that builds up the shape hit by hit. It needs no tool of its own.', 'punching machine'),
    W('fine', 'Fine blanking', 'Cutting with a clamped sheet and a very small gap. The edge is smooth over the whole thickness.', 'fine blanking'),
    W('piercing', 'Piercing', 'Punching a hole. The piece that falls out is scrap.', 'piercing', 'pierced', 'pierce'),
    W('blanking', 'Blanking', 'Cutting out the outline. The piece that falls out is the part.', 'blanking'),
    W('setup', 'Set-up', 'The work before the first part of a batch: put the tool in the press, feed in the strip, make a test part.', 'set-up'),
    W('batch', 'Batch', 'The parts made in one go before the press changes to another job.', 'batch', 'batches'),
    W('try', 'Try-out', 'The weeks in which the finished die is run and corrected until the parts are right.', 'try-out'),
  ]],
  ['The strip', [
    W('coil', 'Coil', 'Sheet metal delivered as a long band, rolled up. A feeder pulls it into the die.', 'coil', 'coils'),
    W('strip', 'Strip', 'The band of sheet that runs through the die, with everything the stations have done to it so far.', 'strip layout'),
    W('station', 'Station', 'One position in a progressive die. The strip stops in every station once.', 'station', 'stations'),
    W('pitch', 'Pitch', 'How far the strip moves at each stroke. It is the length of strip that one part uses.', 'pitch'),
    W('carrier', 'Carrier', 'The edge of the strip that holds the parts until the last station. It ends up as scrap.', 'carrier', 'carriers'),
    W('link', 'Linked parts', 'Neighbouring parts hold each other directly, without a carrier. The last station cuts them apart.', 'linked to each other', 'linked part to part'),
    W('strap', 'Strap', 'A thin, curved piece that links a drawn cup to the strip. It bends when the blank shrinks, so the strip stays straight.', 'strap', 'straps'),
    W('pilot', 'Pilot', 'A pin with a rounded nose that dips into a hole of the strip and pulls it into the exact position before the other tools touch it.', 'pilot', 'pilots'),
    W('notch', 'Notch', 'A cut that starts at the edge of the strip and gives the part its outline.', 'notch', 'notches'),
    W('joint', 'Joint', 'The place where two cuts meet. They overlap a little, so no thin burr is left standing.', 'joint', 'joints'),
    W('idle', 'Idle station', 'A station without a tool. It leaves room for steel in the die, or for a change later.', 'idle station', 'idle', 'left empty'),
    W('cutoff', 'Cut-off', 'The last cut. It frees the finished part from the strip.', 'cut-off'),
    W('slug', 'Slug', 'The piece that a punch cuts out. It falls through the die plate.', 'slug', 'slugs'),
    W('use', 'Strip use', 'The share of the strip that ends up in the part. The rest is scrap.', 'of the strip used', 'of the sheet used'),
    W('skeleton', 'Skeleton', 'What is left of the sheet or the strip once the parts are cut out.', 'skeleton'),
  ]],
  ['The die', [
    W('punch', 'Punch', 'The moving tool that cuts or forms. Its counterpart is the opening or block in the die plate.', 'punch', 'punches'),
    W('dieplate', 'Die plate', 'The hardened plate in the lower half that carries the openings for the punches.', 'die plate'),
    W('insert', 'Insert', 'A piece of hard steel that sits in a pocket of a larger plate. When it wears, or when an opening has to move, only this piece is made again.', 'insert', 'inserts'),
    W('stripper', 'Stripper', 'A spring-loaded plate that holds the strip down, guides the punches and pushes the strip off them.', 'stripper'),
    W('stripping', 'Stripping force', 'What it takes to pull the punches back out of the sheet, which grips them: 15 to 25 % of the cutting force.', 'stripping force', 'stripping'),
    W('pplate', 'Punch plate', 'The plate that holds the punches in the upper half.', 'punch plate'),
    W('backing', 'Backing plate', 'A hardened plate behind the punches. Without it their heads would press into the soft shoe.', 'backing plate'),
    W('shoe', 'Die shoe', 'The thick base plate of each half. It is clamped in the press.', 'die shoe', 'die shoes', 'upper shoe', 'lower shoe', 'shoe'),
    W('post', 'Guide post and bush', 'A round post that slides in a bush. The posts line up the two halves of the die before a tool touches the strip.', 'posts and bushes', 'guide posts', 'guide post', 'guide pins', 'guide pin', 'guide bushes', 'guide bush'),
    W('lifter', 'Lifter', 'A spring-loaded pin that raises the strip after every stroke, so it can move on over the bent shapes.', 'lifter', 'lifters'),
    W('guide', 'Guide lifter', 'A lifter with a groove in its side. The edge of the strip runs in the groove, so it can neither wander nor lift off.', 'guide lifter', 'guide lifters'),
    W('gas', 'Gas spring', 'A small steel cylinder filled with nitrogen. It pushes with nearly its full force from the first millimetre.', 'gas spring', 'gas springs'),
    W('cam', 'Side cam', 'A slide in the die that turns the downward stroke into a sideways one, to pierce or bend from the side.', 'side cam', 'side cams'),
    W('dowel', 'Dowel', 'A ground pin that keeps two plates exactly in place. The screws only clamp them together.', 'dowel', 'dowels'),
    W('riser', 'Riser', 'A bar under the lower shoe. It makes room for the slugs to fall and brings the die up to the height the press needs.', 'riser', 'risers', 'riser bar', 'riser bars'),
    W('clear', 'Cutting clearance', 'The gap between punch and die opening on each side, a few percent of the thickness. Too small: high force and wear. Too large: a thick burr.', 'cutting clearance', 'clearance'),
    W('land', 'Land', 'The straight part of a die opening just below the edge. It can be ground away several times before the opening gets larger.', 'land'),
    W('shim', 'Shim', 'A thin metal sheet under a tool that corrects its height by hundredths of a millimetre.', 'shim', 'shims', 'shimmed'),
    W('1.2379', '1.2379', 'A tool steel with 12 % chromium, also called D2. It is hardened to about 60 HRC and keeps its edge for a long time.', '1.2379'),
    W('hss', 'High-speed steel', 'A harder and tougher tool steel than 1.2379, and more expensive. Used for slim punches.', 'high-speed steel'),
    W('hrc', 'HRC', 'Hardness by Rockwell: how deep a diamond cone sinks in. Soft steel is below the scale, a kitchen knife has about 56, a cutting punch 60 to 64.', 'HRC'),
  ]],
  ['The press', [
    W('ram', 'Ram', 'The part of the press that goes up and down. The upper half of the die is clamped to it.', 'ram'),
    W('stroke', 'Stroke', 'The way the ram travels from top to bottom. One stroke moves the strip by one pitch.', 'stroke of the press'),
    W('shut', 'Shut height', 'The height of the closed die. The press must have at least this much room.', 'shut height', 'height of the closed die', 'high when closed'),
    W('window', 'Time to feed', 'The part of each turn of the press in which the tools are clear of the strip, so it can move on. In degrees of the crank.', 'time to feed'),
    W('load', 'Load centre', 'The point where all forces of the die balance. When it lies far from the middle, the ram tilts and the tools wear on one side.', 'load centre', 'centre of all forces'),
    W('feeder', 'Feeder', 'The unit beside the press that pushes the strip on by one pitch at every stroke.', 'feeder'),
  ]],
  ['Material', [
    W('Rp', 'Yield strength', 'The stress at which the sheet starts to deform for good. Higher means stronger, but also more springback.', 'yield strength'),
    W('Rm', 'Tensile strength', 'The highest stress the sheet carries. The cutting force follows from it.', 'tensile strength'),
    W('A', 'Elongation', 'How far a test strip stretches before it breaks, in percent. High values allow tight bends and deep shapes.', 'elongation'),
    W('strain', 'Strain', 'How much longer the metal gets, compared with its first length. The true strain adds it up in small steps: 28 % longer is a true strain of 0.25.', 'engineering strain', 'true strain'),
    W('n', 'n, strain hardening', 'Tells how strongly the metal hardens while it is stretched. A high n spreads the stretch over a larger area, so it tears later.', 'strain hardening'),
    W('neck', 'Necking', 'The sheet gets thin in one narrow line. Soon after, it splits there.', 'necking'),
    W('flc', 'Forming limit curve', 'The stretch at which a sheet starts to thin locally and then splits, measured for every combination of two directions.', 'forming limit curve', 'forming limit'),
    W('dp', 'Dual-phase steel', 'Soft iron with small, hard islands in it. Strong and still easy to form, but cut edges and tight bends crack earlier.', 'dual-phase steel', 'dual-phase'),
    W('hsla', 'Micro-alloyed steel', 'A fine-grained steel that gets its strength from traces of niobium, titanium or vanadium. It bends well for its strength.', 'micro-alloyed'),
  ]],
  ['Drawing a cup', [
    W('draw', 'Deep drawing', 'A punch pulls a flat blank through a ring, so that it becomes a cup.', 'deep drawing', 'deep-drawn', 'draws'),
    W('redraw', 'Redraw', 'A second or third draw. It makes the cup narrower and deeper.', 'redraw', 'redraws'),
    W('holder', 'Blank holder', 'A ring that presses on the blank while it is drawn, so the flange cannot wrinkle.', 'blank holder'),
    W('ldr', 'Limiting draw ratio', 'Largest blank diameter divided by cup diameter that one draw can manage before the bottom tears out.', 'limiting draw ratio', 'draw ratio'),
    W('ear', 'Earing', 'The wavy rim of a drawn cup, caused by the rolling direction. It is trimmed off.', 'earing', 'ears'),
    W('r', 'r̄, normal anisotropy', 'Tells whether the sheet gets narrower rather than thinner when it is pulled. A high value allows deeper cups.', 'normal anisotropy'),
    W('dr', 'Δr, planar anisotropy', 'How much the sheet differs between directions. It makes a drawn cup higher in four places.', 'planar anisotropy'),
  ]],
];
export const WORDS = WORDBOOK.flatMap(([, L]) => L);
const byForm = new Map(); for (const w of WORDS) for (const f of w.forms) byForm.set(f.toLowerCase(), w);
const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), RX = new RegExp(`(?<![\\p{L}\\d.])(${[...byForm.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\p{L}\\d])`, 'giu');
export const wordOf = id => WORDS.find(w => w.id === id);

// marks the first place of every word below root; words that are already links, buttons or headings stay as they are
export function markWords(root, skip = []) {
  const seen = new Set(skip), walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: x => (x.parentElement.closest('button,a,summary,h1,h2,h3,h4,svg,select,textarea,label,th,.w,.num,.nowords,output') ? NodeFilter.FILTER_REJECT : /\p{L}{2}|\d t|^1\.\d{4}$/u.test(x.data.trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) }), todo = []; while (walk.nextNode()) todo.push(walk.currentNode);
  for (const node of todo) {
    RX.lastIndex = 0; let m, at = 0, out = null; const s = node.data;
    while ((m = RX.exec(s))) { const w = byForm.get(m[1].toLowerCase()); if (!w || seen.has(w.id)) continue; seen.add(w.id); out = out || document.createDocumentFragment(); out.append(s.slice(at, m.index)); const b = document.createElement('button'); b.type = 'button'; b.className = 'w'; b.dataset.w = w.id; b.textContent = m[1]; b.setAttribute('aria-expanded', 'false'); at = m.index + m[1].length; const mark = /^[,.;:!?)]+/.exec(s.slice(at)); if (!mark) { out.append(b); continue; } const pair = document.createElement('span'); pair.className = 'wq'; pair.append(b, mark[0]); out.append(pair); at += mark[0].length; }
    if (out) { out.append(s.slice(at)); node.replaceWith(out); }
  }
}
// one small card for the whole page, beside the word that was pressed
export function wordCard() {
  const card = document.createElement('div'); card.className = 'wcard'; card.hidden = true; card.setAttribute('role', 'status'); document.body.append(card); let from = null;
  const close = () => { if (from) from.setAttribute('aria-expanded', 'false'); from = null; card.hidden = true; };
  document.addEventListener('click', e => {
    const b = e.target.closest('.w'); if (!b) { if (!e.target.closest('.wcard')) close(); return; } if (b === from) { close(); return; } close(); const w = wordOf(b.dataset.w); if (!w) return; from = b; b.setAttribute('aria-expanded', 'true');
    card.innerHTML = `${wordPic(w.id)}<b></b><p></p>`; card.querySelector('b').textContent = w.name; card.lastChild.textContent = w.say; card.hidden = false; const r = b.getBoundingClientRect(), k = card.getBoundingClientRect(), x = Math.max(12, Math.min(innerWidth - k.width - 12, r.left + r.width / 2 - k.width / 2)), below = r.bottom + 8 + k.height < innerHeight - 8; card.style.left = x + 'px'; card.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - k.height - 8)) + 'px';
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && from) { const b = from; close(); b.focus(); e.stopPropagation(); } }, true); addEventListener('scroll', close, true); addEventListener('resize', close); return { close };
}
