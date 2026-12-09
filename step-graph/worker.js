/* Parses in a Web Worker so a large file does not freeze the page. */
importScripts('stepgraph.js');
let G = null;
onmessage = e => {
  const m = e.data;
  try {
    if (m.cmd === 'parse') {
      postMessage({ type: 'progress', text: 'Parsing ' + (m.text.length / 1e6).toFixed(1) + ' MB…' });
      const model = StepGraph.parseStep(m.text);
      postMessage({ type: 'progress', text: 'Building graphs from ' + model.entities.size.toLocaleString('en') + ' entities…' });
      G = StepGraph.buildGraphs(model);
      const { rawGraph, ...rest } = G;
      postMessage({ type: 'done', G: rest });
    } else if (m.cmd === 'raw') {
      postMessage({ type: 'raw', text: JSON.stringify(G.rawGraph()) });
    }
  } catch (err) { postMessage({ type: 'error', message: err.message }); }
};
