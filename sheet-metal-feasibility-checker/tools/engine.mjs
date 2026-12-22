// The web app's engine (app/js) under Node: from STEP text to the analysis, the strip and the die set, exactly
// as the browser app does it. Nothing to install: the two geometry libraries come from app/lib.
await import('../app/lib/polygon-clipping.umd.min.js');
await import('../app/lib/earcut.min.js');

const { loadStep, V } = await import('../app/js/step.js');
const { analyzeBody } = await import('../app/js/sheet.js');
const { tessellate } = await import('../app/js/tess.js');
const pipeline = await import('../app/js/pipeline.js');
const process_ = await import('../app/js/process.js');
const { dieSet } = await import('../app/js/dieset.js');
const Mt = await import('../app/js/materials.js');
const files = await import('../app/js/export.js');
const words = await import('../app/js/explain.js');

// per-face area and up to 60 normal samples from the mesh (same as app.js)
export function meshFaces(m) {
  const pos = m.attributes.position.array, nor = m.attributes.normal ? m.attributes.normal.array : null, idx = m.index.array;
  return m.brep_faces.map(bf => {
    let area = 0; const samples = []; const step = Math.max(1, Math.floor((bf.last - bf.first + 1) / 60));
    for (let t = bf.first; t <= bf.last; t++) {
      const a = idx[3 * t], b = idx[3 * t + 1], c = idx[3 * t + 2];
      const A = [pos[3 * a], pos[3 * a + 1], pos[3 * a + 2]], B = [pos[3 * b], pos[3 * b + 1], pos[3 * b + 2]], C = [pos[3 * c], pos[3 * c + 1], pos[3 * c + 2]];
      area += V.len(V.cross(V.sub(B, A), V.sub(C, A))) / 2;
      if (nor && (t - bf.first) % step === 0 && samples.length < 60) samples.push({ p: A, n: V.norm([nor[3 * a], nor[3 * a + 1], nor[3 * a + 2]]) });
    }
    return { area, samples };
  });
}

// one body, meshed and recognised; the one with the most faces unless its number is given
export function analyseText(text, pick = null) {
  const { bodies } = loadStep(text); if (!bodies.length) throw new Error('No solid body found in the STEP file');
  let bi = pick ?? 0; if (pick == null) bodies.forEach((b, i) => { if (b.brep.faces.length > bodies[bi].brep.faces.length) bi = i; });
  const body = bodies[bi];
  let mesh = null; try { mesh = tessellate(body.brep); } catch (e) { mesh = null; }
  const an = analyzeBody(body.brep, { meshFaces: mesh ? meshFaces(mesh) : null });
  return { an, base: pipeline.prepare(an), body, mesh };
}

// rates exactly as the app derives them from its settings panel
export function appRates(laser = 110, brake = 75, press = 120, years = 5) {
  return { ...process_.DEFAULT_RATES, laser, turret: laser * 0.77, brake, press, smallPress: press * 0.62, transfer: press * 1.5, years };
}

export const { prepare, evaluate, planTooling } = pipeline;
export const { recommend } = process_;
export { dieSet, files, loadStep, Mt, words };
