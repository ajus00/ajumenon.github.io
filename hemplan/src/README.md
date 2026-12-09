# Hemplan source

Plain ES modules, bundled with esbuild and three.js:

    npx esbuild src/app.js --bundle --minify --format=esm --target=es2020 --outfile=app.min.js

- `app.js` UI glue: panels, catalogue, shopping list, project files
- `plan2d.js` canvas plan editor (walls, openings, rooms, balconies, furniture)
- `detect.js` wall detection from a floor-plan picture
- `geom.js` geometry and raster room analysis (rooms, areas, free turning circles)
- `scene3d.js` three.js viewer: walls with openings, floors, sun, lamps, walk mode
- `builders.js` parametric furniture models
- `catalog.js` built-in catalogue (IKEA, JYSK, Clas Ohlson, Kjell & Company, Jula), prices checked 9 Dec 2026
- `checks.js` checks against Boverket's rules and common Swedish guidance
- `sun.js`, `lighting.js`, `location.js` sun position, daylight, lamps and location lookup
- `model.js` project format, the example flat, undo and browser storage
