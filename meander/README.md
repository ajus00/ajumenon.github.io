# Meander

A trip planner that writes your days. Open it at <https://ajumenon.com/meander/>.

Pick a place and a number of days, and Meander writes a full plan: what to see and do, where to have lunch and dinner, how long each stop takes, and how to get from one to the next on a street map. Then change it as you like.

## What it does

- **33 guides in 27 countries**, ten of them Nordic, with about 1,100 places: must-sees, things to do, food, tips, best months, prices and a few phrases.
- **Plans that fit the day.** Stops sit close together and follow opening hours, meals, sunset, polar night and midnight sun. Northern places say when to look for northern lights.
- **Easy to change.** Drag stops, swap one for another, ask for the best order, or switch to a plan for a rainy day.
- **Street maps built in.** No map service is asked, so nobody learns where you are going.
- **For the whole trip.** Bookings, a shared budget, a packing list and tasks.
- **To take along.** A link to the plan, an offline copy, a calendar file, or plain text.

Trips are saved in the visitor's own browser. There are no accounts, cookies or trackers, and the page loads nothing from other sites.

A plan can be shared as a link. The link holds the days and stops after the `#`, a part that browsers never send to a server. Bookings, costs, notes and who is going stay out of it.

## Files

| Path | What it is |
|---|---|
| `index.html` | The page. |
| `js/` | The app, written as plain modules with [Preact](https://preactjs.com) and [htm](https://github.com/developit/htm). `plan.js` writes the days, `map.js` draws the maps, `link.js` makes and reads plan links, `store.js` keeps the trips. |
| `css/` | Styles, light and dark. |
| `data/` | One file per guide, `index.json` with all of them in short, and `credits.json` with the maker and licence of every photo. |
| `maps/` | Street maps in vector form, one file per guide. |
| `img/`, `photos/` | Covers and photos of places. |
| `fonts/` | Inter. |

The `?v=` marks in the module addresses change with each version, so a browser never mixes old and new files.

## Run locally

```sh
python -m http.server 8000     # from the repository root, then open http://localhost:8000/meander/
```

## Sources and licences

- **Guides** were checked in December 2026. Hours, prices and entry rules change, so check them before you go.
- **Photos** are from Wikimedia Commons and Flickr under CC BY and CC BY-SA licences. They were cropped and resized, and a few small covers were enlarged with Real-ESRGAN. Each keeps its own licence; the app names them all under [Photo and map credits](https://ajumenon.com/meander/#credits).
- **Maps** are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [Overture Maps Foundation](https://overturemaps.org), simplified. The files in `maps/` are available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- **Weather** comes from the climate tables on Wikipedia (CC BY-SA 4.0), Climates to Travel and WetterKontor.
- **Exchange rates** are the Banque de France reference rates of 21 December 2026.
- **Software:** Preact (MIT), htm (Apache 2.0) and Lucide icons (ISC), see `js/vendor/LICENSES.txt`. Inter is under the SIL Open Font License, see `fonts/LICENSE.txt`.
