/* ===== Export page ===== */
SHOW.export = () => { $('#exPy').textContent = pythonCode(); $('#exRep').textContent = reportText(); renderSaves(); };
const pyStr = s => JSON.stringify(String(s));
function pythonCode() {
  const F = ST.active; if (!F) return ''; const P = F.P, c = P.cfg, D = P.D, reg = F.task === 'reg';
  if (F.pipe) return '# Python export covers single models. Train one of the pipeline blocks as a single model\n# on the Model page to export it.';
  const num = c.features.filter(j => D.cols[j].type === 'num').map(j => D.cols[j].name), cat = c.features.filter(j => D.cols[j].type !== 'num').map(j => D.cols[j].name);
  const meta = D.meta, read = meta.delim === 'xlsx' ? `df = pd.read_excel("${D.name.split(' · ')[0]}"${meta.sheet ? `, sheet_name=${pyStr(meta.sheet)}` : ''})` : `df = pd.read_csv("${D.name.replace(/ \(.*\)$/, '')}"${meta.delim !== ',' ? `, sep=${meta.delim === '\t' ? '"\\t"' : pyStr(meta.delim)}` : ''}${meta.dc ? ', decimal=","' : ''})`;
  const h = F.hp, nTr = P.sp.tr.length, sc = { standard: 'StandardScaler()', minmax: 'MinMaxScaler()', none: '"passthrough"' }[c.scale];
  const imports = new Set(['import numpy as np', 'import pandas as pd', 'from sklearn.compose import ColumnTransformer', 'from sklearn.pipeline import Pipeline, make_pipeline', 'from sklearn.impute import SimpleImputer', 'from sklearn.preprocessing import StandardScaler, MinMaxScaler, OneHotEncoder', 'from sklearn.model_selection import train_test_split', 'from sklearn.inspection import permutation_importance']);
  imports.add(reg ? 'from sklearn.metrics import r2_score, mean_squared_error, mean_absolute_error' : 'from sklearn.metrics import accuracy_score, f1_score, classification_report, confusion_matrix');
  let model;
  const R = reg ? 'Regressor' : 'Classifier';
  switch (F.type) {
    case 'linear': imports.add('from sklearn.linear_model import LinearRegression, Ridge'); model = h.lambda ? `Ridge(alpha=${h.lambda})` : 'LinearRegression()'; break;
    case 'poly': imports.add('from sklearn.linear_model import Ridge'); imports.add('from sklearn.preprocessing import PolynomialFeatures'); model = `make_pipeline(PolynomialFeatures(degree=${h.degree}, include_bias=False), Ridge(alpha=${h.lambda || 1e-9}))`; break;
    case 'logreg': imports.add('from sklearn.linear_model import LogisticRegression'); model = `LogisticRegression(C=${fmt(1 / Math.max(h.l2 || 1e-6, 1e-6) / nTr, 4)}, max_iter=2000)`; break;
    case 'mlp': imports.add(`from sklearn.neural_network import MLP${R}`); model = `MLP${R}(hidden_layer_sizes=(${h.hidden.join(', ')}${h.hidden.length === 1 ? ',' : ''}), activation=${pyStr(h.act === 'sigmoid' ? 'logistic' : h.act)}, solver=${pyStr(h.opt === 'adam' ? 'adam' : 'sgd')},${h.opt === 'momentum' ? ' momentum=0.9,' : ''} alpha=${fmt((h.l2 || 0) * nTr, 4)}, batch_size=${h.batch}, learning_rate_init=${h.lr}, max_iter=${h.epochs}, early_stopping=${h.early ? 'True' : 'False'}, n_iter_no_change=${h.patience}, validation_fraction=${fmt(Math.max(.1, c.val / (1 - c.test)), 2)}, random_state=${h.seed})`; break;
    case 'tree': imports.add(`from sklearn.tree import DecisionTree${R}`); model = `DecisionTree${R}(max_depth=${h.maxDepth}, min_samples_leaf=${h.minLeaf}${reg ? '' : `, criterion=${pyStr(h.crit)}`}, random_state=0)`; break;
    case 'forest': imports.add(`from sklearn.ensemble import RandomForest${R}`); model = `RandomForest${R}(n_estimators=${h.nTrees}, max_depth=${h.maxDepth}, min_samples_leaf=${h.minLeaf}, max_features=${h.feat === 'sqrt' ? '"sqrt"' : h.feat === 'third' ? '1/3' : '1.0'}, random_state=${h.seed}, n_jobs=-1)`; break;
    case 'gbm': imports.add(`from sklearn.ensemble import GradientBoosting${R}`); model = `GradientBoosting${R}(n_estimators=${h.nEst}, learning_rate=${h.lr}, max_depth=${h.maxDepth}, min_samples_leaf=${h.minLeaf}, subsample=${h.subsample}${h.early ? `, n_iter_no_change=${h.patience}, validation_fraction=${fmt(Math.max(.1, c.val / (1 - c.test)), 2)}` : ''}, random_state=${h.seed})`; break;
    case 'knn': imports.add(`from sklearn.neighbors import KNeighbors${R}`); model = `KNeighbors${R}(n_neighbors=${h.k}, weights=${pyStr(h.weights)}, metric=${pyStr(h.metric)})`; break;
    case 'gp': imports.add('from sklearn.gaussian_process import GaussianProcessRegressor'); imports.add('from sklearn.gaussian_process.kernels import RBF, WhiteKernel, ConstantKernel'); { const m = F.model; model = `GaussianProcessRegressor(kernel=ConstantKernel(${fmt(m.sf2, 3)}) * RBF(length_scale=${fmt(m.l, 3)}) + WhiteKernel(noise_level=${fmt(m.sn * m.sn, 3)}), normalize_y=True, n_restarts_optimizer=2, random_state=0)`; } break;
    case 'nb': imports.add('from sklearn.naive_bayes import GaussianNB'); model = `GaussianNB(var_smoothing=${h.smooth})`; break;
  }
  if (reg && c.logTarget) imports.add('from sklearn.compose import TransformedTargetRegressor');
  const valFrac = c.val / (1 - c.test);
  return `# ML Workbench export: ${M.REG[F.type].name} predicting ${D.cols[c.target].name}
# Generated ${new Date().toLocaleDateString()}. Numbers will differ slightly from the app (different random splits and implementations).
${[...imports].join('\n')}

${read}
target = ${pyStr(D.cols[c.target].name)}
numeric = [${num.map(pyStr).join(', ')}]
categorical = [${cat.map(pyStr).join(', ')}]
${c.impute === 'drop' ? 'df = df.dropna(subset=numeric + categorical + [target])' : 'df = df.dropna(subset=[target])'}${reg && c.logTarget ? '\ndf = df[df[target] > 0]' : ''}
X, y = df[numeric + categorical], df[target]${reg ? '' : '.astype(str)'}

pre = ColumnTransformer([
    ("num", make_pipeline(SimpleImputer(strategy=${pyStr(c.impute === 'median' ? 'median' : 'mean')}), ${sc}), numeric),
    ("cat", make_pipeline(SimpleImputer(strategy="most_frequent"), OneHotEncoder(handle_unknown="ignore", max_categories=41)), categorical),
])
model = ${model}
${reg && c.logTarget ? 'model = TransformedTargetRegressor(regressor=model, func=np.log, inverse_func=np.exp)\n' : ''}pipe = Pipeline([("prep", pre), ("model", model)])

# Split: ${Math.round((1 - c.test - c.val) * 100)}% train, ${Math.round(c.val * 100)}% validation, ${Math.round(c.test * 100)}% test
X_rest, X_test, y_rest, y_test = train_test_split(X, y, test_size=${c.test}, random_state=${c.seed}${!reg && c.stratify ? ', stratify=y' : ''})
${c.val > 0 ? `X_train, X_val, y_train, y_val = train_test_split(X_rest, y_rest, test_size=${fmt(valFrac, 3)}, random_state=${c.seed}${!reg && c.stratify ? ', stratify=y_rest' : ''})` : 'X_train, y_train = X_rest, y_rest'}

pipe.fit(X_train, y_train)
pred = pipe.predict(X_test)
${reg ? `print(f"Test R2   {r2_score(y_test, pred):.3f}")
print(f"Test RMSE {mean_squared_error(y_test, pred) ** 0.5:.4g}")
print(f"Test MAE  {mean_absolute_error(y_test, pred):.4g}")` : `print(f"Test accuracy {accuracy_score(y_test, pred):.3f}")
print(classification_report(y_test, pred))
print(confusion_matrix(y_test, pred))`}

imp = permutation_importance(pipe, X_test, y_test, n_repeats=5, random_state=0)
for name, m in sorted(zip(X.columns, imp.importances_mean), key=lambda t: -t[1]):
    print(f"{name:30s} {m:.4f}")

# Predict new rows (same column names, target not needed):
# new = pd.read_csv("new_rows.csv")
# new["predicted_${D.cols[c.target].name}"] = pipe.predict(new[numeric + categorical])
`;
}
function reportText() {
  const F = ST.active; if (!F) return ''; const P = F.P, c = P.cfg, D = P.D, reg = F.task === 'reg', R = ST.res, e = R.te || R.va;
  const hp = F.pipe ? '(pipeline)' : M.REG[F.type].params.filter(p => !p.task || p.task === F.task).map(p => `${p.label}: ${Array.isArray(F.hp[p.id]) ? F.hp[p.id].join('×') : F.hp[p.id]}`).join('; ');
  const imp = R.imp ? R.imp.list.slice(0, 8).map((o, i) => `${i + 1}. ${o.name}: ${fmt(o.mean, 3)} ± ${fmt(o.sd, 2)}`).join('\n') : '(still calculating)';
  return `# ${F.name}: predicting ${D.cols[c.target].name}

Data: ${D.name}, ${D.n} rows, ${c.features.length} input columns (${c.features.map(j => D.cols[j].name).join(', ')}).
Task: ${reg ? 'regression' : `classification (${P.tgt.k} classes: ${P.tgt.classes.join(', ')})`}${reg && c.logTarget ? ', log-transformed target' : ''}.
Preprocessing: missing inputs ${c.impute === 'drop' ? 'dropped' : 'filled with the ' + c.impute}; categorical inputs one-hot encoded; scaling: ${c.scale}.
Split (seed ${c.seed}): ${P.sp.tr.length} train, ${P.sp.va.length} validation, ${P.sp.te.length} test rows.

Model: ${F.name}. ${hp}

Results on the ${R.te ? 'test' : 'validation'} rows:
${reg ? `R² ${fmt(e.m.r2, 3)}, RMSE ${fmt(e.m.rmse, 4)}, MAE ${fmt(e.m.mae, 4)}${Number.isFinite(e.m.mape) ? `, MAPE ${fmt(e.m.mape, 3)}%` : ''}.
Train R² ${fmt(R.tr.m.r2, 3)}${R.va ? `, validation R² ${fmt(R.va.m.r2, 3)}` : ''}.` : `Accuracy ${pct(e.m.acc)}, macro F1 ${fmt(e.m.f1, 3)}, log loss ${fmt(e.m.logloss, 3)}${Number.isFinite(e.m.auc) ? `, ROC AUC ${fmt(e.m.auc, 3)}` : ''}.
Train accuracy ${pct(R.tr.m.acc)}${R.va ? `, validation accuracy ${pct(R.va.m.acc)}` : ''}.`}

Most important inputs (permutation importance, drop in ${reg ? 'R²' : 'accuracy'}):
${imp}
`;
}
$('#exPyCopy').addEventListener('click', () => copyText(pythonCode(), 'Python code'));
$('#exPredCopy').addEventListener('click', () => copyText(predCSV('all'), 'Predictions'));
$('#exRepCopy').addEventListener('click', () => copyText(reportText(), 'Report'));
$('#exPyDl').addEventListener('click', () => download(pythonCode(), `ml_workbench_${baseName()}.py`, 'text/x-python'));
$('#exPredDl').addEventListener('click', () => download(predCSV('all'), `predictions_${baseName()}.csv`, 'text/csv'));
$('#exRepDl').addEventListener('click', () => download(reportText(), `report_${baseName()}.md`, 'text/markdown'));
/* saved projects (this browser only) */
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
function savedList() { try { return JSON.parse(LS.get('mlwb.list') || '[]'); } catch (e) { return []; } }
function renderSaves() { const L = savedList(); $('#exSaves').innerHTML = L.length ? L.map(s => `<div class="sv"><div><b>${esc(s.name)}</b><br><span>${esc(s.date)} · ${esc(s.model)}</span></div><div style="display:flex;gap:6px"><button class="btn sm" data-load="${esc(s.id)}">Open</button><button class="btn sm warn" data-del="${esc(s.id)}">Delete</button></div></div>`).join('') : '<p class="hint">No saved projects in this browser yet.</p>'; }
$('#exSave').addEventListener('click', () => {
  const D = ST.D, F = ST.active; if (!D) return; const id = 'p' + Date.now();
  const proj = { v: 1, name: D.name, meta: D.meta, head: D.cols.map(c => c.name), cols: D.cols.map(c => ({ raw: c.raw, type: c.type, role: c.role })), cfg: ST.cfg, model: F && !F.pipe ? F.type : ST.model, hp: ST.hp };
  const json = JSON.stringify(proj); if (json.length > 4.5e6) { toast('This dataset is too large to save in the browser'); return; }
  if (!LS.set('mlwb.p.' + id, json)) { toast('Saving failed: browser storage is full or blocked'); return; }
  const L = savedList(); L.unshift({ id, name: D.name, date: new Date().toLocaleString(), model: M.REG[proj.model] ? M.REG[proj.model].name : '' }); LS.set('mlwb.list', JSON.stringify(L.slice(0, 20))); renderSaves(); toast('Project saved in this browser');
});
$('#exSaves').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.del) { LS.del('mlwb.p.' + b.dataset.del); LS.set('mlwb.list', JSON.stringify(savedList().filter(s => s.id !== b.dataset.del))); renderSaves(); return; }
  if (b.dataset.load) openProject(b.dataset.load);
});
function openProject(id) {
  let p; try { p = JSON.parse(LS.get('mlwb.p.' + id)); } catch (e) { p = null; } if (!p) { toast('That project could not be read'); return; }
  const n = p.cols[0].raw.length, body = Array.from({ length: n }, (_, i) => p.cols.map(c => c.raw[i]));
  const D = U.buildDataset(p.head, body, p.name, p.meta); D.cols.forEach((c, j) => { if (c.type !== p.cols[j].type) U.setType(c, p.cols[j].type); c.role = p.cols[j].role; });
  ST.book = null; setData(D); ST.cfg = { ...ST.cfg, ...p.cfg }; syncFeatures(); Object.assign(ST.hp, p.hp || {}); if (p.model) ST.model = p.model; renderData(); cfgChanged();
  toast('Project opened. Retraining the model…'); startTraining(ST.model);
}
/* ---------- start ---------- */
$('#trRestart').innerHTML = ICON.reset + 'Restart'; $('#trStep').innerHTML = ICON.step + 'Step'; $('#trPlay').innerHTML = ICON.play + 'Train';
(() => { const L = savedList(); if (!L.length) return; const p = $('#startSaves'); p.hidden = false; p.innerHTML = `<span>Saved in this browser:</span>${L.slice(0, 4).map(s => `<button class="btn sm" data-open="${esc(s.id)}">${esc(s.name)}</button>`).join('')}`; p.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) openProject(b.dataset.open); }); })();
refreshNav(); requestAnimationFrame(loop);
/* theme and size changes: HTML follows the CSS tokens by itself; canvases are redrawn with the matching palette */
const REDRAW = {
  data() { if (!ST.D || $('#dataLoaded').hidden) return; $$('[data-spark]').forEach(cv => spark(cv, ST.D.cols[+cv.dataset.spark])); renderProfile(); },
  train() { if (TR) { drawLoss(); drawFit(); } },
  results() { if (ST.active && ST.res) { drawC1(); drawC2(); drawPD(); drawSurface(); } },
  predict() { if (!ST.active || !WI.row) return; if (WI.tab === 'whatif') drawProfiler(); else if (WI.tab === 'opt' && OPT.hist) drawOptChart(OPT.hist, OPT.spec); },
  pipe() { fitWorldP(); PP.nodes.forEach(drawMiniP); drawBigP(); }
};
function redrawPage() { try { REDRAW[ST.page] && REDRAW[ST.page](); } catch (e) { } }
function themeChanged() { THEMEV++; palDark = null; redrawPage(); }
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeChanged); } catch (e) { }
new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
let rzT = 0; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(redrawPage, 160); });
try { document.fonts.ready.then(redrawPage); } catch (e) { }
