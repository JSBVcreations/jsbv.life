# jsbv.life

Jack's personal data site, https://jsbv.life: a decade of steps, music, photos and trail logs, plus training for a
PCT thru-hike. Static files with no build step, deployed by Vercel from this repo.

```
index.html          Now · Projects · Data (hash views; modules in assets/views/)
assets/             core.js (shared helpers), theme.css (look + tokens), site.js (nav, page tabs), stats.js, daily.js, moon.js
<page>/             one page each: index.html + data/*.json (step-song, pct-training, trail, astro, sky, fitness, ...)
meta-log/data/      the root page's data (days/ is what pages load; daily.json is what builders read)
status/, account/   STATUS//BOARD and sign-in; api/ + server/ are its Vercel functions (data in Redis, never in the repo)
scripts/            builders, update.py (refresh everything), check_public.py (privacy check), lib/ (shared code), tests/
docs/               BLUEPRINT.md (whole site on one page), UPDATING.md (every source), NOTES.md (per page), A11Y.md
```

**Run locally:** `python3 -m http.server 8000` from the repo root, then open http://localhost:8000 (`file://` can't fetch).

**Refresh data:** drop exports in `~/Documents/00-Database/jsbv data/inbox`, double-click `Update jsbv.command`
(or `python3 scripts/update.py`), then commit and push. Every source and how it's refreshed: [docs/UPDATING.md](docs/UPDATING.md).
For Claude sessions, `CLAUDE.md` is the brief.

**Builders update.py doesn't run** (rare; raw exports stay outside the repo, and raw Spotify JSON holds IP addresses):
```
python3 scripts/build_step_song.py ~/Documents/01-Projects/JSBV-Step-Song/JSBV-Spotify-Data-<date> ~/Documents/01-Projects/JSBV-Step-Song step-song/data
python3 scripts/build_eras.py
python3 scripts/build_at_trip.py     # after a STEP//SONG rebuild that changes the AT trip
python3 scripts/build_trail_radio.py ~/Documents/01-Projects/JSBV-Step-Song/JSBV-Spotify-Data-<date>
python3 scripts/build_at_log.py "/path/to/2019-AT-SOBO-for-json.xlsx" && python3 scripts/build_at_breakdown.py   # at_log needs pip3 install openpyxl
```
Then run `python3 scripts/update.py` to fold the results into the rest of the site.

**Tests** (dev only; the site and the builders still need nothing beyond the standard library):
```
pip3 install pytest                 # once
python3 -m pytest scripts/tests     # about 25 s
```
Every input is synthetic and made at run time (fake workbooks, CSVs and JSON in a temporary copy of `scripts/`),
so nothing real is read and the repo is never written to. `scripts/tests/fixtures/` holds the generators; `test_pipeline.py`
runs every builder in update order on one invented world and then runs the privacy check over the result. A few tests
skip themselves when an optional piece is missing: `openpyxl` (the AT log and the end-to-end run), `cryptography`
(sealing), `node` (`test_stats.py`, which checks `assets/stats.js` against `scripts/lib/stats.py`).

**Type check** (dev only; needs Node, nothing is installed in the repo and nothing is emitted):
```
npx -p typescript tsc -p .          # should print nothing
```
`tsconfig.json` checks the page scripts (`assets/*.js`, `assets/views/*.js`, `trail/at.js`; not the classic `assets/site.js`)
in strict mode against their JSDoc. The shapes of the JSON they fetch are typedefs in `assets/types.js`, written from the
builders that make them; change a typedef there when you change a builder's output. Pages still load the `.js` files as
they are: there is no build step. (Plain `npx tsc` fetches an unrelated package called `tsc`, hence the `-p typescript`.)

## Credits
Appalachian Trail elevation profile derived from [JasonSanford/every-mile](https://github.com/JasonSanford/every-mile) (BSD 3-Clause, © 2021 Jason Sanford).
