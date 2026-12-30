# Dandu Monara

Fly the wooden Dandu Monara through a sunset Sri Lanka. Three minutes. Most hits wins. Play alone against bots, or with up to three friends.

**Play: https://charith0901.github.io/dandu-monara/**

## Updating the game

GitHub Pages serves the `main` branch as it is. Commit a change to `main` and the live game updates in a minute or two.

## Controls

| | Phone (landscape) | Desktop |
|---|---|---|
| Steer | Left thumb | Move the mouse, or WASD / arrows |
| Fire | Crosshair button | Left click or Space |
| Boost | Double arrow | Right click or Shift |
| Barrel roll | Curved arrow, rolls the way you steer | Q / E |

Boost and roll share the thin teal bar, which refills by itself. Shots pass through you while you roll.

Pickups: shield, triple shot, speed.

## Playing with friends

Tap **Create**, share the link or the 5 letters, then **Start**. Bots fill empty places. The person who creates the room runs the match, so they must keep the game open on screen.

Players connect directly to each other. Some mobile networks block that. If friends often see "Could not connect", get a TURN account from any provider and put its address, username and password in `js/config/network.js`.

## Run it locally

Needs a browser from 2023 or later (Safari 16.4+, any recent Chrome). Browsers block modules opened straight from a file, so serve the folder: `python3 -m http.server`, then open `http://localhost:8000`.

## Licences

Three.js 0.188.0 (MIT), PeerJS 1.5.5 (MIT), Abhaya Libre and Saira Condensed fonts (SIL OFL 1.1). Licence files sit beside each.

Sounds in `sounds/` made with ElevenLabs (elevenlabs.io), free plan, non-commercial use only.
