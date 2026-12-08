# מסלול — trip planner PWA

Live: https://mogli2306.github.io/trip-planner/

A Hebrew, right-to-left trip planner for the phone home screen. Anyone can install it from the link and build their own trips in the app; trips are shared per trip (view or edit), and one person's devices stay in sync. Built because the existing planner shows everything as a plain list, with no colors in the calendar and inaccurate place pins.

**Screens** (dark and light theme, inspired by Yarigo: night-blue + cyan):

| Screen | What it does |
|---|---|
| 🌍 בית | Spinning 3D satellite globe in space with the trip route, stats (trips, countries, stops, days), a card per trip. |
| ☀️ היום | Where I sleep tonight, what's happening now, what's next, today and tomorrow. Before the trip: a gradient countdown banner + what's still not booked. |
| 🗓️ יומן | **רשימה**: every day in order, 2+ empty days folded into one row, "no lodging" warnings, quick add by text per day ("ארוחת ערב 20:00 @ מקום"). **חודש**: colored stop strip, month grid tinted per city, a dot per event type. |
| 🗺️ מפה | Satellite by default (also dark / light), a 3D globe when zoomed out, day chips to filter, numbered stop pins + route, ✈️ fly along the route. Hollow pins = not verified. |
| ⚙️ טיול | Name and dates, **cities** (add / edit with an exact map pin), **live sharing** with friends (view / edit links), **my devices**, **"נעצים לתיקון"**, backup to a file and restore. |

## Stack

- Vite + TypeScript, no framework (same as `shovrit`)
- `zod`: one schema validates everything that enters the app
- `idb`: trips stored in IndexedDB on the phone; works offline
- `maplibre-gl` 5 with globe projection; Esri World Imagery (satellite) and OpenFreeMap (dark / light), free, no API key; lazy-loaded
- OpenStreetMap Nominatim geocoding (free, 1 request/second)
- `vite-plugin-pwa`: install to the home screen, offline app shell, map tiles cached

## Run

```
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests: dates, schema, queries
npm run build      # typecheck + production build into dist/
```

## Structure

```
src/
  main.ts            hash router (#/today #/calendar #/map #/trip), share-link boot
  app/state.ts       open trip + read-only flag, subscribe/emit
  domain/            pure logic, no DOM: unit-tested
    schema.ts        the data model (zod) and parseTrip(): single source of truth
    dates.ts         "YYYY-MM-DD" math in UTC: no timezone bugs
    queries.ts       stopOn, itemsOn, nowAndNext, nightsWithoutStay, phase, emptyRuns
    quickAdd.ts      one line of text → an item (time, range, @place, type guess)
    edit.ts          new trip, cities, items: keeps dates and city links consistent
    colors.ts        color per item type, palette per stop
  data/
    store.ts         IndexedDB: trips + per-trip sync config (keys never go into backups)
    transfer.ts      backup file and restore
  sync/              live sharing (see "Sharing" below)
    keys.ts          share keys, sign + encrypt each doc, invite links
    engine.ts        two-way sync of one trip (pure; tested with a fake cloud)
    firestore.ts     Firestore REST transport
    library.ts       "my devices": the encrypted list of my trips, synced between my devices
    manager.ts       when to sync; start sharing, join, leave, link devices
  config.ts          Firebase project id + public API key
  map/
    basemaps.ts      satellite / dark / light styles, remembered choice
    globe.ts         MapLibre as a 3D globe in space, spin, route line
  services/geocode.ts  Nominatim search + "navigate" deep link
  ui/                dom helpers, bottom sheet, item card, day chips, theme
  views/             home, today, calendar (+ dayList), map, trip, share
docs/
  sample-trip.json   sample South America trip (dev + tests). Not the real trip
tests/               vitest
```

## Design decisions

- **Local dates and times, no timezones.** A 06:00 bus in Cusco is stored as `06:00`, exactly as on the ticket.
- **Pins are never trusted until verified.** Typed or imported coordinates are often kilometers off. The app geocodes, the user picks the right candidate, and the pin is marked `verified`.
## Sharing

Live sharing uses the **same Firebase project as travel-wallet** and the same document shape (`trips/{path}` + `trips/{path}/x/{itemId}`, fields `c` / `u` / `s`), so the existing Firestore rules accept it. Paths use their own prefix (`tp-path:`) and can never collide with wallet trips.

- **End-to-end encrypted.** The data key exists only in invite links (in the `#fragment`, never sent to a server). Firestore stores only ciphertext.
- **View vs edit, enforced by signatures.** Every document is ECDSA-signed. A view link carries only the public key: its holder can read and verify, but cannot make a change other phones accept. Firestore rules can't check signatures, so a viewer *could* write garbage to the server; every app ignores it and an editor's app writes the good copy back.
- **Merge:** per document (trip meta + one per item). The newest edit wins, and a local unsynced edit beats the cloud.
- **No deletes** (the rules forbid them): a removed item becomes a signed tombstone.
- **iPhone:** a home-screen app has its own storage, and links open in Safari, so the trip screen has a "paste invite link" box.
- **Revoking a link** isn't supported yet. Workaround: stop syncing, then start sharing again (new keys); old links stop getting updates.

## My devices

The same trips on the phone, the computer and any other device, without accounts. The first device creates a **library**: an encrypted list of every trip and its keys, stored like a shared trip (own path, same Firestore shape). Its device link (`#link=…`) is opened or pasted once on each other device. From then on every trip is shared automatically and syncs between them; a trip deleted on one device is deleted on all of them (friends keep their copies). The device link is full access to every trip: it is only for the user's own devices.

## Deploy

GitHub Pages via `.github/workflows/deploy.yml` (builds `dist/` on push to `main`).
