# Veckopeng

A personal expense app that reads and writes an existing Google Sheet without changing its layout, and learns a weekly budget per category from past spending.

Live: https://ajumenon.com/veckopeng/ (shows invented demo data until you connect your own sheet).

## What it does

- **Add expenses** from phone or desktop. The category is suggested while you type, by a classifier trained on your own past rows.
- **This week**: for each category, the likely range for the week, a suggested budget, and what you have spent so far.
- **Learns every week**: each time the app loads, it rebuilds the forecast from all completed weeks. For every category it replays the history week by week, lets 11 simple forecasting methods (moving averages, medians, weighted averages, a short trend line) predict each week from the weeks before it, and keeps whichever was most accurate recently. A finished week is one more test point, so the choice of method and its numbers update weekly.
- **Leaves out what is not a normal week**: investments, transfers between your own accounts and card pay-offs, Klarna / Riverty / Avarda instalments, trip categories, income and refunds, and purchases far above your usual spend in that category (robust median + MAD rule). Monthly passes and memberships are recognised and counted as fixed costs. You can flip any item, or a whole merchant, and the forecast relearns at once.
- **Budget against your monthly aim**: fixed costs (bills, subscriptions) come off the aim first; the rest is shared across day-to-day categories and scaled down if your usual pace is over the aim.
- **Fills empty categories**: rows without a category get a suggestion that you can write back to the sheet in one go.

## Sheet format it expects

Any tab whose first row starts with `Date | Bank | Description | Category | Amount` (columns A–E). Everything from column F onwards, formulas and other tabs are left alone.

- A new expense goes into that date's empty row if there is one. Otherwise one row is inserted inside that day, so the weekly and monthly `SUM` ranges covering the date include it.
- Clearing an expense empties C–E and keeps the row, so formulas that point at the row do not break.

## Connect your own sheet (about 5 minutes)

1. Open the sheet, then **Extensions > Apps Script**. Add a file, paste in [`apps-script/Code.gs`](apps-script/Code.gs) and save. (Or create a standalone project at script.google.com and set `SPREADSHEET_ID`.)
2. Select `setup` in the function list and press **Run**. Approve the permissions. The log prints your access token.
3. **Deploy > New deployment > Web app**. Execute as: *Me*. Who has access: *Anyone*. Copy the URL ending in `/exec`.
4. Open the app, go to **Settings**, paste the URL and token, and press **Save and connect**.

The URL and token are stored only in that browser's local storage. Anyone with both can read and write the sheet, so keep them private. Run `rotateToken` in the script to revoke access and get a new token. After editing the script, use **Deploy > Manage deployments > Edit > New version** so the URL stays the same.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The interface |
| `engine.js` | Parsing, classifier (naive Bayes), one-off detection, weekly forecaster. No DOM, also runs in Node. |
| `demo.js` | Invented demo data for the public page |
| `apps-script/Code.gs` | The JSON API that runs in your Google account |
