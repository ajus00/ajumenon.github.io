// The web app's engine (app/js) under Node: from STEP text to the analysis, the strip and the die set, exactly
// as the browser app does it. Nothing to install: the two geometry libraries come from app/lib.
import fs from 'node:fs';
import vm from 'node:vm';

// They put themselves on the global object only when no module loader is in sight, so they are run without one.
for (const name of ['polygon-clipping.umd.min.js', 'earcut.min.js']) {
  const file = new URL(`../app/lib/${name}`, import.meta.url);
  vm.runInThisContext(`(function (exports, module, define) {${fs.readFileSync(file, 'utf8')}\n})()`, { filename: file.pathname });
}

const { analyseText, openStep, analyseBody, pickBody, foldDesign } = await import('../app/js/analyse.js');
const { loadStep } = await import('../app/js/step.js');
const { tessellate } = await import('../app/js/tess.js');
const pipeline = await import('../app/js/pipeline.js');
const process_ = await import('../app/js/process.js');
const { dieSet } = await import('../app/js/dieset.js');
const Mt = await import('../app/js/materials.js');
const files = await import('../app/js/export.js');
const words = await import('../app/js/explain.js');

export { analyseText, openStep, analyseBody, pickBody, foldDesign, tessellate };
export const { prepare, evaluate, planTooling, acceptAll } = pipeline;
export const { recommend } = process_;
export { dieSet, files, loadStep, Mt, words };
