# Hex-Siege

Hex-Siege is an offline-first real-time strategy game on a 100×100 isometric
battlefield. Choose one of three factions, command infantry, armor, artillery,
and aircraft, and defend your command network. Play an offline duel or co-op
boss raid against AI, or create/join a four-character online room. The same
game engine runs in the browser and on the authoritative Node.js server.

The three factions have unique names, colors, unit rosters, and small economic
or combat bonuses. Build production structures to unlock the matching units:
the Barracks trains infantry, Motor Pool vehicles, Airfield aircraft, and
Siege Foundry artillery. Power Plants increase income, Defense Towers attack
automatically, Shield Generators protect nearby buildings, Field Hospitals
heal allied units, Radar Arrays extend sight, and Research Labs unlock upgrades.
Your side is eliminated only after losing every building.

## Run locally

```sh
npm install
npm start
```

Open <http://localhost:3000>. To use the PWA offline, open the app once while
online and allow the service worker to cache its files. The offline duel and
co-op boss modes then run without a server or network connection.

## Deploy to Railway

Import the repository into Railway. The root `package.json` starts the app with
`npm start`; `railway.json` configures Nixpacks and the `/health` check. The
server listens on `0.0.0.0` and uses Railway's assigned `PORT`.

## Modes and controls

- **Offline duel:** play against one AI opponent.
- **Co-op boss raid:** play with an AI ally offline or another player online
  against an Easy, Hard, or Brutal boss.
- **Online duel/co-op:** create a room and share its four-character code, or
  join a friend's room. If the connection is unavailable, online controls are
  disabled while offline play remains available.
- Earn at least 30 credits every 3 seconds. Select your Command Tower to build,
  then place structures within construction range. Select a production
  building to train its units.
- Select units and click/right-click a destination, or tap a destination on
  mobile. Use the board scrollbars, drag with the middle mouse button, or hold
  Space while dragging to pan.
- Enemy units and buildings are visible only while in allied sight. Forests
  block vision and provide cover, ridges block movement, rivers slow units,
  bridges speed crossings, and high ground extends vision.
- Select units, then press **Ctrl+Shift+1–9** to assign a control group.
  Press **1–9** to select a saved group; the on-screen slots work on mobile.
  **A** selects all friendly units.

## Deployment health check

`GET /health` returns `200 OK`. Socket.IO uses a relative same-origin path for
secure WebSocket upgrades behind Railway's HTTPS proxy. The service worker
does not intercept `/socket.io/` or `/health`.
