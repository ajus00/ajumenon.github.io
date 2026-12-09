#!/usr/bin/env node
// Batch: node step2graph.js part1.step part2.stp ...  -> writes <name>_faces_pmi.json, _topology.json, _entities.json, _faces.csv, _adjacency.csv
const S = require('../stepgraph.js'), fs = require('fs'), path = require('path');
for (const f of process.argv.slice(2)) {
  const base = f.replace(/\.[^.]+$/, '');
  const G = S.buildGraphs(S.parseStep(fs.readFileSync(f, 'utf8')));
  fs.writeFileSync(base + '_faces_pmi.json', JSON.stringify(S.faceGraphJSON(G, true), null, 1));
  fs.writeFileSync(base + '_topology.json', JSON.stringify(G.topo));
  fs.writeFileSync(base + '_entities.json', JSON.stringify(G.rawGraph()));
  fs.writeFileSync(base + '_faces.csv', S.facesCSV(G));
  fs.writeFileSync(base + '_adjacency.csv', S.linksCSV(G));
  fs.writeFileSync(base + '_faces.graphml', S.toGraphML(S.faceGraphJSON(G, true)));
  const s = G.summary; console.log(path.basename(f), `${s.faces} faces, ${s.adjacencies} adjacencies, ${s.tolerances} tolerances, ${s.datums} datums, ${s.parseMs} ms`);
}
