# Veckopeng

A weekly budget that learns from your own spending. Your expenses stay in a Google Sheet you own; Veckopeng adds to it, sorts expenses into categories and forecasts what a normal week costs.

Live: https://ajumenon.com/veckopeng/ (try the demo, or connect a sheet).

## Using it

Open the page and choose one of:

- **Create a new sheet**: pick a currency and, optionally, a monthly aim. Veckopeng creates an expense sheet in your Google Drive with starter categories.
- **Use a sheet I already have**: pick it in Google’s file picker. Veckopeng finds the header row and the Date, Description, Amount, Category and Paid-with columns, guesses the currency from the sheet’s time zone, and finds a monthly aim if the sheet has one. You check the result on one screen and press Start.

That is all the setup. There is no script to install and nothing to deploy.

## What it does

- **Add expenses** from phone or desktop. The category is suggested while you type, from your own past choices, or from the shop name before there is any history.
- **This week**: for each day-to-day category, the likely range for the week, a suggested budget and what you have spent so far. On the last day of the week it plans the next one.
- **Learns every week**: each time it opens, it rebuilds the forecast from all completed weeks. For each category it replays the history week by week, lets 11 forecasting methods (moving averages, medians, weighted averages, a short trend line) predict each week from the weeks before it, and keeps whichever was closest recently.
- **Your categories, your rules.** Each category counts as Day-to-day, Fixed costs, One-off (trips) or Not counted (savings, investments, or rent if your aim leaves it out). Categories, shop-name hints, currency, week start and aim are all editable.
- **Leaves out what isn't a normal week**: transfers between your own accounts (matched amounts in and out, plus editable keywords), money coming in, buy-now-pay-later instalments if you use them (editable, typo-tolerant keywords), one-off categories, and purchases far above your usual spend in a category. Monthly passes and memberships are recognised as fixed costs. Any item, or a whole shop, can be counted back in.
- **Suggests missing categories**: if many uncategorised rows look like, say, subscriptions and you have no such category, setup offers to add it.

## How it treats your sheet

- Only the mapped cells are written. Formulas, formatting, other columns and other tabs are left alone.
- A new expense fills the empty row its date already has, if there is one. Otherwise one row is inserted inside that date's block, so weekly and monthly `SUM` ranges covering the date grow to include it.
- Clearing an expense empties its description, category and amount but keeps the row, so formulas that point at it keep working.
- Edits check first that the row still holds what the app loaded, so a sheet changed elsewhere is never overwritten by mistake.
- Settings are stored invisibly in the spreadsheet as developer metadata.

## Privacy

Everything runs in the browser and talks straight to Google. The only Google permission is `drive.file`: access to the sheets Veckopeng creates or that you pick, never the rest of your Drive. See [privacy.html](privacy.html).

## Hosting your own copy

The site needs a Google Cloud project once (the site owner does this, not each user):

1. Enable the **Google Sheets API**, **Google Drive API** and **Google Picker API**.
2. In **Google Auth Platform**, set up the consent screen (External), add the `.../auth/drive.file` scope, and publish the app. `drive.file` is a non-sensitive scope, so no verification review is needed.
3. Create an **OAuth client ID** (Web application) with your site as an authorised JavaScript origin.
4. Create an **API key** restricted to the Google Picker API and Google Drive API, and to your site and `https://docs.google.com/*`.
5. Put the client ID, API key and project number into `config.js`. They are public identifiers, not secrets.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The interface |
| `engine.js` | Parsing, naive Bayes classifier, one-off and transfer detection, weekly forecaster. No DOM; also runs in Node. |
| `defaults.js` | Starter categories, international shop hints, currencies, column-name detection |
| `sheets.js` | Google sign-in, Picker and Sheets API: reading, safe row placement, guarded edits, settings in metadata |
| `demo.js` | Invented demo data |
| `config.js` | Public Google identifiers for this site |
