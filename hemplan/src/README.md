# Hemplan source

Plain ES modules, bundled with esbuild and three.js (0.187):

    npm i three@0.187.0 esbuild
    npx esbuild src/app.js --bundle --minify --format=esm --target=es2020 --outfile=app.min.js

Bump the `app.min.js?v=N` number in `index.html` after each build.

- `app.js` UI glue: upload and size card, panels, catalogue, shopping list, project files
- `plan2d.js` canvas plan editor (walls, openings, rooms, balconies, lofts, furniture)
- `prepare.js` cleans up a picture of a plan: finds the drawing, evens out light, straightens tilt and perspective
- `detect.js` walls, windows, doors with swing, and a size estimate from the door widths
- `geom.js` geometry and raster room analysis (rooms, areas, free turning circles)
- `scene3d.js` three.js viewer: walls with openings, floors, lofts, sun, lamps, walk mode (you can walk up to a raised floor)
- `builders.js` parametric furniture models. `kitchenWall` builds a kitchen from a list of units (cupboard, cooker, dishwasher,
  sink; door, hood or microwave above); parts of a piece that share a material are joined into one mesh
- `catalog.js` built-in catalogue (IKEA, JYSK, Clas Ohlson, Kjell & Company, Jula), prices checked 9 Dec 2026, later ones as noted in the file
- `checks.js` checks against Boverket's rules and common Swedish guidance
- `sun.js`, `lighting.js`, `location.js` sun position, daylight, lamps and location lookup
- `templates.js` the built-in plans; open one directly with `?plan=loft` or `?plan=lund`. Raise a template's `v` when you
  correct it: copies nobody edited follow by themselves, edited ones ask first
- `model.js` project format, lofts, undo and browser storage. A loft up to 1.5 m high is a raised floor: it is shown and
  edited together with its room, and furniture dragged over its edge moves up or down. Higher lofts have a plan of their own.
  `loft.style: 'wood'` gives a timber handrail on white posts; a room label's `floor` sets the finish (wood, lino, tile, tileS)

## Reading a picture

Works on plans with solid dark walls. Not read: walls drawn as outlines only, very light grey walls, angled walls such
as bay windows (close those with the Wall tool), PDFs.

`test/` draws plans with known answers, distorts them like phone photos and checks the reading (needs `npm i sharp`):

    node test/synth.mjs
    node test/random.mjs 1000 60      # seed, number of random plans

The built-in plans have their own test, which needs nothing installed:

    node test/flat.mjs
