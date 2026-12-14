# ML Workbench user guide

This guide walks through every page of the app (website and desktop program are identical) and explains the options, the charts and how to read the numbers. A short section at the end covers the Python notebook.

- [Preparing your file](#preparing-your-file)
- [1. Data](#1-data)
- [2. Model](#2-model)
- [3. Train](#3-train)
- [4. Results](#4-results)
- [5. Predict](#5-predict)
- [6. Pipelines](#6-pipelines)
- [7. Export](#7-export)
- [Choosing a model](#choosing-a-model)
- [Reading the metrics](#reading-the-metrics)
- [The notebook](#the-notebook)
- [Questions](#questions)

---

## Preparing your file

- **One row per sample** (experiment, part, patient, ...) and **one column per variable**, with names in the first row.
- Columns can hold numbers or text categories. Empty cells and `NA`, `N/A`, `?`, `-` count as missing.
- Formats: `.csv`, `.tsv`, `.txt`, `.xlsx`, `.xls`, `.ods`, or cells pasted from Excel or Google Sheets.
- Comma, semicolon, tab and pipe separators are detected. Decimal commas (`3,5`) and thousands separators are understood. Files saved by Excel in Windows encodings (å, ä, ö) are read correctly.
- For Excel files the largest sheet opens first; another sheet can be chosen from the list next to the file name.

## 1. Data

After loading, the page shows four areas.

**Columns** (left). Each column has a role and a type:

| Role | Meaning |
|---|---|
| Input | used to make the prediction |
| Target | the value to predict (exactly one) |
| Ignore | left out (IDs, notes, free text, or columns that would leak the answer) |

The type is detected (Numeric, Category, Text) and can be changed: for example, treat a numeric code such as a machine number as a Category. Text columns with many distinct values are ignored by default, and so are ID-like columns (named `id`, or unique increasing integers). The last usable column starts as the target. The small chart shows each column's distribution.

**Setup**

| Option | Choices | Notes |
|---|---|---|
| Task | Regression / Classification | Guessed from the target: numbers with many values → regression; text or a few whole numbers → classification. |
| Missing values in inputs | mean, median, drop rows | Filling uses values from the training rows only. Categories are filled with their most common value. |
| Input scaling | standardise, min–max, none | Needed for neural networks, k-NN, Gaussian processes and regularised linear models; trees don't care. |
| Log-transform the target | on / off | Regression only. Useful when the target spans orders of magnitude or errors grow with its size; all target values must be positive. |
| Validation share | 0–40 % | Used for early stopping and live training scores. |
| Test share | 5–50 % | Held back until the end: the honest estimate of performance. |
| Split seed | any number | Changes which rows land in which split. |
| Keep class balance | on / off | Classification: each split gets the same class mix. |

The coloured bar and summary show the row counts per split. Warnings point out problems such as a non-numeric regression target, tiny classes, heavily missing columns or a very small dataset.

**Column profile and relation to the target.** Click a column to see its distribution, statistics, and a plot against the target (scatter, box plots per class, or category means).

**Correlation with the target.** Numeric inputs ranked by Pearson r (regression) or by the correlation ratio η (classification). This is a quick first look; the trained model's importance is more reliable.

**Preview.** The first 200 rows as they were read.

## 2. Model

Cards list the models available for the task, each with a one-line note on when it fits. The panel on the right holds the selected model's **hyperparameters** (see [Choosing a model](#choosing-a-model)); **Reset to defaults** restores them.

- **Train this model** opens the Train page and starts training.
- **Compare all models** trains every model for the task with its current settings and ranks them by validation score (test score shown for reference). **Use** makes a model from the table the active model.

## 3. Train

The toolbar has **Train/Pause**, **Step** (one epoch, tree level, tree or boosting round), **Restart**, the speed buttons and a progress bar. *Watch* and *Normal* pace small datasets so the training stays visible; *Fast* and *Max* run as fast as the computer allows.

**Inside the model** shows how the model treats one followed row, drawn on a dark stage in both light and dark mode. Choose the row with the arrow buttons, the list, **Random**, or by clicking a point in the fit chart:

| Model | What you see |
|---|---|
| Neural network, logistic regression | Neurons coloured by their activation for the row; edges coloured by weight sign (blue positive, orange negative) and brightness by weight × incoming value. Amber dots flow forward with the signal; pink dots show gradients while training. **Animate a forward and backward pass** steps through one pass layer by layer. Hover a neuron for its value and bias. |
| Linear, polynomial | Standardised coefficients (effect of +1 SD of each input), with 95 % confidence intervals and p-values when λ = 0, and a waterfall showing how this row's prediction is built from the intercept and each input's contribution. |
| Decision tree | The tree as it grows level by level, with split rules in original units, rows per node, and leaf values or class mixes. A token follows the row down its path. |
| Random forest | Every tree's prediction for the row (the spread is a rough uncertainty), the forest average and the actual value, plus the newest tree. |
| Gradient boosting | The row's prediction after each round converging towards the actual value, and the newest correction tree. |
| k-nearest neighbours | The row's nearest training rows on a dial (radius = true distance) and the list of neighbours. |
| Gaussian process | A slice through the row along one input with the mean prediction and the 95 % band, plus the fitted kernel settings. Click to slice along another input. |
| Naive Bayes | Each class's Gaussian for each input, with the row's value marked, and the posterior probabilities. |

Beside it: the **loss** for train and validation rows over training (a dashed line marks the best validation point when early stopping is used) and the **validation fit** (predicted vs actual, or a confusion matrix). Live scores run underneath.

## 4. Results

All scores here use the **test rows**, which the model never saw during training.

- **Headline and scores**: the title states the main result. Below it, regression shows R², RMSE, MAE and MAPE; classification shows accuracy, macro F1, log loss and ROC AUC (two classes). The line underneath gives the same score on the training and validation rows: a training score far above the test score means overfitting.
- **Predicted vs actual** (regression) or **confusion matrix** (classification), switchable between test, validation and train rows. Hover points to see the row.
- **Residuals**: errors against the prediction, with their distribution. Errors should scatter evenly around zero; a curve or funnel shape suggests a missing input, a transform such as the log target, or a more flexible model. For classification this card shows the ROC curve and per-class precision, recall and F1.
- **Feature importance**: how much the test score drops when each input is randomly shuffled (permutation importance, with spread over repeats). Inputs near zero contribute little; correlated inputs share credit.
- **Partial dependence**: the average prediction as one input varies over its range while the others keep their observed values. Thin lines show individual rows; when they cross or diverge, the input interacts with others.
- **Response surface**: the prediction across two numeric inputs, with the training rows as dots. The other inputs are held at the values set on the Predict page, so you can examine slices.
- **Predictions**: a table of rows with actual and predicted values; wrong classes are marked. **Copy as CSV** or **Download CSV** exports all of them.

**Retrain** trains the same model again with the current settings. If you change the data setup after training, a note says the results use the old settings.

## 5. Predict

**What-if.** Set every input with sliders (the training range) or by typing any value. The prediction updates instantly, with a 95 % interval for Gaussian processes (and approximate intervals from tree spread or neighbour spread for random forests and k-NN). Values outside the training range are flagged, because predictions there are extrapolation. The **profiler**, under the prediction, shows a small curve for every input: how the prediction would change if only that input moved. Click a curve to set that input.

**Predict a file.** Load or paste new rows with the same column names (the target column is not needed). Missing columns are filled with typical values and unseen categories are reported. Results can be copied or downloaded as CSV.

**Optimise.** Choose a goal: minimise or maximise the prediction, hit a target value, or maximise the probability of a class. Tick the inputs the search may change and set their ranges; the others stay at their what-if values. The search samples the space, refines the best candidates and reports the best inputs found. **Send result to What-if** loads them for a closer look. A value at a range limit means the optimum may lie further out, where the model has no data. Confirm promising settings with a real experiment.

## 6. Pipelines

A pipeline chains several blocks on your data. Pick a template, or build your own:

| Template | Idea |
|---|---|
| Ensemble average | Three different model families; their predictions are averaged. |
| Stacking | A second-level model learns how to weigh the first-level models, fitted on the validation rows they never saw. |
| Teacher → student | A large model teaches a small neural network (mixing its predictions with the true values by weight α); an identical student trained alone is shown for comparison. |
| Prediction as a feature | A simple baseline model's prediction is added to the inputs of a flexible model, which learns what the baseline misses. |
| PCA → model | Inputs compressed to principal components before modelling. |

Building: select a block and click a block type in **Add a block** to insert it after the selected one, or drag from a block's right port to another block's left port. Click a block to edit its settings, rename it or remove it; select a connection to remove it; **Tidy layout** rearranges the canvas. **Run pipeline** trains blocks in order with live progress. The results table compares every block on the validation and test rows. **Use as the active model** sends a block to the Results and Predict pages.

## 7. Export

- **Python script**: a scikit-learn script that reproduces the preprocessing, split and model, prints the metrics and the permutation importance, and shows how to predict new rows. Scores will be close but not identical (different random splits and implementations). Available for single models.
- **Predictions**: every usable row with its split, actual value and prediction, as CSV.
- **Report**: data, setup, model, hyperparameters, test metrics and top inputs, as Markdown.
- **Save the project in this browser**: stores the data and settings in the browser's local storage on this computer only. Opening it retrains the model. Saved projects are listed on the start page.

## Choosing a model

| Model | Good for | Key settings |
|---|---|---|
| Linear regression | Baselines, roughly linear effects, statistical interpretation | λ (ridge regularisation); with λ = 0 you get standard errors and p-values |
| Polynomial regression | Smooth curved responses, response-surface experiments | degree 2 or 3, λ |
| Logistic regression | Classification baseline | learning rate, L2, epochs |
| Neural network | Non-linear relationships with a few hundred rows or more | hidden layers and neurons, activation, optimiser, learning rate, batch size, L2, epochs, early stopping, patience |
| Decision tree | Readable if-then rules | max depth, min rows per leaf, criterion |
| Random forest | Strong default with little tuning; rough uncertainty | number of trees, max depth, min rows per leaf, features per split |
| Gradient boosting | Often the most accurate on tabular data | rounds, learning rate, tree depth, min rows per leaf, row subsample, early stopping |
| k-nearest neighbours | Small datasets, similarity-based reasoning | k, distance weighting, metric |
| Gaussian process | Small datasets (≤ 1,500 rows), smooth surrogates, uncertainty bands | automatic kernel tuning, or length scale and noise by hand |
| Naive Bayes | Very fast classification baseline | variance smoothing |

Rules of thumb: start with **Compare all models**. With fewer than about 100 rows, prefer linear, polynomial, Gaussian process or k-NN, and check how much the score changes with a different split seed. Lower the learning rate and raise the rounds or epochs for smoother, often better, boosting and neural-network fits; use early stopping to avoid overfitting.

## Reading the metrics

| Metric | Meaning | Better |
|---|---|---|
| R² | Share of the target's variance explained (1 = perfect, 0 = no better than predicting the mean, negative = worse) | higher |
| RMSE | Typical error size in the target's units; weights large errors more | lower |
| MAE | Average absolute error in the target's units | lower |
| MAPE | Average error as a percentage of the actual value (rows with a zero target are skipped) | lower |
| Accuracy | Share of rows classified correctly | higher |
| Macro F1 | Average of per-class F1 (balance of precision and recall); fair with unequal classes | higher |
| Log loss | Penalises confident wrong probabilities | lower |
| ROC AUC | Chance a random positive row scores above a random negative one (two classes) | higher |

## The notebook

`notebook/ml_workbench.ipynb` follows the same steps with scikit-learn. Edit the **Settings** cell (file, target, inputs, task, preprocessing, model, hyperparameters) and run all cells. It shows:

- a column summary and target plots
- a live learning curve for neural networks, plus validation curves for boosting and forests
- a model comparison table
- test metrics and error plots
- permutation importance, partial dependence and a response surface
- what-if prediction, batch prediction of `NEW_FILE`, and optimisation with differential evolution

It saves `model.joblib`, `predictions.csv` and `report.md` in `ml_workbench_output/`. Reload the model later with `joblib.load("ml_workbench_output/model.joblib")` and call `.predict()` on a DataFrame with the same input columns.

## Questions

**Is my data uploaded anywhere?** No. The web and desktop apps compute everything locally, and the page's security policy blocks network connections. The typeface and the Excel reader ship with the app.

**Can I use dark mode?** Yes. The app follows your system's light or dark setting.

**Why do scores change when I change the split seed?** With small datasets, which rows land in the test set matters. Treat differences smaller than that variation as noise.

**The model is great on training rows but poor on test rows.** That is overfitting. Use a simpler model, more regularisation (λ, L2, smaller depth, more rows per leaf), early stopping, or more data.

**Can I predict several targets at once?** Not yet: train one model per target.

**How large can my file be?** Tens of thousands of rows work comfortably in the browser. For larger data, use the notebook.
