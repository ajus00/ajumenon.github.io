<p align="center"><img src="desktop/build/icon.png" width="96" alt="ML Workbench logo"></p>

<h1 align="center">ML Workbench</h1>

<p align="center">No-code machine learning on your own data. Load a spreadsheet, pick what to predict, train a model and watch it learn, then read the results and use the model.<br>
It runs as a <b>website</b>, a <b>desktop program</b> or a <b>Python notebook</b>.</p>

<p align="center">
  <a href="https://ajumenon.com/ml-workbench/"><b>Open the web app</b></a> ·
  <a href="https://github.com/ajus00/ml_workbench/releases/latest"><b>Download the desktop app</b></a> ·
  <a href="https://colab.research.google.com/github/ajus00/ajumenon.github.io/blob/main/ml-workbench/notebook/ml_workbench.ipynb"><b>Open the notebook in Colab</b></a> ·
  <a href="docs/USER_GUIDE.md"><b>User guide</b></a>
</p>

<p align="center"><img src="docs/screenshots/training.png" width="900" alt="Training a neural network on the Iris data: the network's interior on a dark stage, with the loss curve and confusion matrix beside it"></p>

---

> The main repository for this project is [github.com/ajus00/ml_workbench](https://github.com/ajus00/ml_workbench). This folder holds the copy served on the website.

## What it does

Machine learning on your own data normally means writing code. ML Workbench replaces the code with a guided workflow:

| Step | What you do |
|---|---|
| **Data** | Load CSV, TSV, Excel/ODS or pasted cells. Separators, decimal commas, column types, missing values and ID columns are detected automatically. Choose the target and the inputs. |
| **Setup** | Regression or classification, missing-value handling, scaling, an optional log-transformed target, and the train/validation/test split. |
| **Model** | Ten model types with adjustable hyperparameters, or **Compare all models** to rank them on your data. |
| **Train** | Watch the model learn: neurons lighting up as signals flow through a neural network, trees growing split by split, boosting correcting its errors round by round, a Gaussian process confidence band. Live loss and fit charts run alongside. |
| **Results** | Test metrics, predicted vs actual, residuals, confusion matrix, ROC curve, feature importance, partial dependence, response surfaces and a predictions table. |
| **Predict** | What-if sliders with a sensitivity profiler, predictions for a new file, and an optimiser that searches for the inputs giving the best predicted outcome. |
| **Pipelines** | Ensembles, stacking, teacher → student distillation, and one model's prediction used as an input to another. |
| **Export** | A runnable scikit-learn script, predictions as CSV, a Markdown report, and a project saved in the browser. |

**Models:** linear and polynomial regression (with standard errors and p-values), logistic regression, neural network (MLP), decision tree, random forest, gradient boosting, k-nearest neighbours, Gaussian process regression and Gaussian naive Bayes.

**Privacy:** the web and desktop apps compute everything on your machine. The page's security policy blocks all network connections (`connect-src 'none'`), so your data cannot be sent anywhere. The typeface and the Excel reader ship with the app, so it needs no internet connection.

**Look:** a calm, airy layout with one blue accent and large figures. It follows your system's light or dark setting, and the model's interior is always drawn on a dark stage so the signals stand out.

## Screenshots

| | |
|---|---|
| <img src="docs/screenshots/start.png" alt="Start page with a drop zone for your file" width="440"> | <img src="docs/screenshots/results.png" alt="Results page with the headline score and test metrics" width="440"> |
| Start page: drop a file or open a sample | Results: the headline score and the test metrics |
| <img src="docs/screenshots/results-dark.png" alt="Predicted versus actual and residual charts in dark mode" width="440"> | <img src="docs/screenshots/pipelines-dark.png" alt="An ensemble pipeline in dark mode" width="440"> |
| Dark mode: predicted vs actual and residuals | Dark mode: an ensemble pipeline after a run |

## Three ways to use it

### 1. Website (no installation)

Open the web app link above, or open `index.html` from this repository in any modern browser (Chrome, Edge, Firefox, Safari). It is one self-contained file with no server code; keep the `fonts/` folder and `xlsx.full.min.js` next to it.

### 2. Desktop program

**Windows:** download `ML-Workbench-1.1.0-portable.exe` from the [release page](https://github.com/ajus00/ml_workbench/releases/latest). No installation: double-click to run.

**macOS and Linux:** build the app from `desktop/` with `npm run dist:mac` (an unsigned `.dmg`: the first time, right-click the app and choose **Open**) or `npm run dist:linux` (an `.AppImage`: `chmod +x` it, then run it).

Windows may show a SmartScreen warning because the program is not code-signed: choose **More info → Run anyway**.
The desktop app works fully offline.

### 3. Python notebook

`notebook/ml_workbench.ipynb` runs the same workflow with scikit-learn, so every step is visible and editable code. It saves the trained model, its predictions and a report.

```bash
cd notebook
pip install -r requirements.txt
jupyter lab ml_workbench.ipynb
```

Or open it in [Google Colab](https://colab.research.google.com/github/ajus00/ajumenon.github.io/blob/main/ml-workbench/notebook/ml_workbench.ipynb): it asks you to upload your file. Edit the **Settings** cell (file, target, model) and run all cells.

## Hosting

The web app is served from this folder of [ajumenon.com](https://ajumenon.com/ml-workbench/) by GitHub Pages. To embed it in another page:

```html
<iframe src="https://ajumenon.com/ml-workbench/" style="width:100%;height:900px;border:0" title="ML Workbench"></iframe>
```

**Desktop builds:** `desktop/` holds the Electron wrapper. Build a package with `npm run dist:win`, `npm run dist:mac` or `npm run dist:linux` (see *Developing* below). The Windows portable build is attached to the [ML Workbench release](https://github.com/ajus00/ml_workbench/releases/latest).

## Repository structure

```
index.html                 the web app (built from src/), served at ajumenon.com/ml-workbench/
fonts/                     the Inter typeface, bundled so the app works offline
xlsx.full.min.js           Excel reader (SheetJS), loaded only when an Excel file is opened
src/                       source of the web app: one file per part, base.css, plus build.py
desktop/                   Electron wrapper for the desktop program
  main.js, package.json, copy-app.js, build/icon.png
notebook/                  Python notebook and its requirements
examples/                  small files to try (see below)
docs/USER_GUIDE.md         step-by-step guide to every page and option
docs/screenshots/          the images in this README
```

## Example data

| File | Task | About |
|---|---|---|
| `examples/friedman1_synthetic.csv` | regression | Friedman #1 benchmark, generated: y = 10 sin(πx₁x₂) + 20(x₃ − 0.5)² + 10x₄ + 5x₅ + noise. x₆ and x₇ are pure noise, a good check for feature importance. |
| `examples/iris.csv` | classification | Fisher's Iris flower measurements (public domain). |
| `examples/synthetic_mixed_semicolon.csv` | regression | Generated data with a semicolon separator, decimal commas, a text category, missing values and an ID column, to show the import handling. |

## Developing

The web app is plain JavaScript with no dependencies or framework. Edit the files in `src/`, then rebuild `index.html`:

```bash
python src/build.py
```

`src/base.css` holds the shared design tokens and layout rules; colours for charts are defined once as CSS variables in `src/shell.html` and mirrored for the canvas in `src/app.js` (`PALS`), with a light and a dark set. `python src/build.py --hosted page.html` writes a variant that loads Inter from Google Fonts, for hosting the page on its own.

Run the desktop app from source:

```bash
cd desktop
npm install
npm start
```

Build a desktop package locally with `npm run dist:win`, `npm run dist:mac` or `npm run dist:linux`. Building for Windows from Linux or macOS requires Wine, so build it on Windows.

## Limits

- Everything runs in the browser, which is comfortable up to tens of thousands of rows. The Gaussian process uses at most 1,500 rows; for larger jobs, use the notebook or the exported Python script.
- One target column at a time (no multi-output models).
- Results from the app and from scikit-learn agree closely but not exactly: the random splits and implementations differ.

## Licence

Choose a licence before publishing (on GitHub: **Add file → Create new file → `LICENSE` → Choose a license template**). MIT or Apache-2.0 are common choices for tools like this.
Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
