# jsbv.life — detailed notes

Reference for one page or dataset at a time. Start with `CLAUDE.md` (the short brief) and jump here by heading.
Data refresh: `docs/UPDATING.md`.

## STEP//SONG data rules (scripts/build_step_song.py)
- Offline plays: Spotify logs them at sync time; real start = `offline_timestamp` (used when offline=true).
- EXTENDED_DAYS: days that ran past midnight count as one (2019-11-06 runs to 10:00 Nov 7, ~60-mile AT day).
- TRIPS: known-total trips for capture % (AT 2019: Jun 15–Nov 7, 2,192 mi, ~500,000 ft).
- Elevation gain = flights of stairs × 10 ft (Apple's flight definition).
- Movers/sitters need ≥3 h listened on ≥5 distinct days.
- Listen classes: share of track played <⅓ skip, ⅓–⅔ "ADHD listen", >⅔ full. Track length = median of plays that
  ran to the end (Spotify's export has no durations). Plays field 5: 0 full · 1 ADHD · 2 skip · 3 sleep.
- Sleep audio (scripts/config/genres.json → "sleep"): kept out of listening stats; shown in its own card.
- Genres: scripts/config/genres.json, hand-tagged (~620 artists); untagged = Other. Edit + rebuild to fix.
- AT terrain: scripts/config/at_profile.json (every-mile, BSD-3, 0.1-mi steps). Each hour's phone distance places it on
  the trail (SOBO); the profile gives estimated elevation, climb and descent (the phone never records descent).

## AT 2019 trail log (scripts/build_at_log.py → step-song/data/at2019-log.json)
- Source: `2019-AT-SOBO-for-json.xlsx` (hand-kept daily log, web export without people/notes), kept OUTSIDE
  this repo; pass its path as the script's argument. Ground truth
  for distance; reads phone data from meta.json/hourly.json, so run it AFTER build_step_song.py.
- Miles SOBO: 0 = Katahdin, 2192 = Springer; −5..0 Katahdin climb, 2192..2201 Approach Trail.
  9/4 Skyland skip (91.1 mi) = 0 hiked. Walked 2,115.9 mi; on-AT 2,101.9.
- Nov 7's 9 log miles fold into the extended Nov 6 day (59.1 mi). 11/5 has no end mile; its miles sit on 11/6,
  so 11/5–11/6 are compared as one block (`phone_cmp`).
- Per day: log_miles, phone_miles, capture, missed_mi / extra_mi, ma7 (trailing, all days) and ma7_hiking
  (hiking days only), kind (hike / nero <10 mi / zero / skip / unknown / folded), active_h (≥1000 steps),
  dark_h (06–22 h with 0 steps), phone_mph (phone miles ÷ moving hours, estimate).
- Pace rule (trail convention): +30 min per 1,000 ft climbed. moving_h = Σ hours min(1, steps/6000);
  raw_mph = log mi / moving_h; adj_mph = log mi / (moving_h − 0.5 h per 1,000 ft). Only days with capture
  0.8–1.25. Climb per day from at_profile.json by log start/end mile (+4,188 ft Katahdin climb on day 0).
  Jack's stated flat moving pace = 3.2 mph; model_h = mi/3.2 + climb hours.
- Breakdown data: `scripts/build_at_breakdown.py` → `step-song/data/at2019-breakdown.json` (run after build_at_log.py; reads
  the log, hourly.json and scripts/config/at_profile.json). `weeks` (Sunday-start rows), `states` (north to south; TN and NC are
  one entry; borders = Greenbelly northbound mileposts flipped and scaled to 2,192; a day crossing a border is shared by
  miles; pace from good-capture days; elevation low/high/mean/climb per mile + a 60-point sketch from the profile; WV and
  72.8 mi of VA sit inside the Skyland skip), `time` (clock stats from hourly steps: an hour with 1,000+ steps = walking;
  full hiking days with good capture only; start/stop are to the hour) and `sustain` (what followed days bucketed by
  miles / moving hours / start hour, stretches between zeros, best 7-day windows).
- `#log-block` views (`#log-view` buttons): Charts, Calendar, Weeks (`renderLogWeeks`), States (`renderLogStates`), Hours
  (`renderLogHours`). The last three are HTML tables in `.bd` containers, loaded on demand by `loadBD()`. Charts also carry
  a state overlay (`stateBands()`, toggle `#st-toggle`): alternate shading + state labels on all three day charts.
  Deep links (Nov 23 2026: the trail code moved to `trail/at.js`, tab `trail/#log`; the old step-song hashes redirect): `trail/#trail-calendar`, `#trail-weeks`, `#trail-states`, `#trail-hours`.
- Calendar (`renderLogCal`): one row per week, Sunday
  to Saturday, 22 rows. Each day cell: date + day number, kind badge (zero / nero / skip), three bars (log miles, phone
  steps, moving hours; each scaled to its own best day, miles capped at 36 with a white cap above), miles, steps · hours,
  where the day ended, climb + end mile. Week total: miles, bar vs best week, steps, moving hours, climb, zeros, mi/day,
  running total. Hover = `calTip` (logTip + steps, hours, climb, pace, music); click opens the day replay. Deep link:
  `trail/#trail-calendar`.
- Shown in trail/index.html on the log tab (`#s-log`, was step-song #trail) as `#log-block` ("Trail log vs phone"): miles-per-day bars
  (log, missed, over-count, 7-day avg toggle all/hiking days), running totals of missed vs over-counted,
  moving pace (raw → adjusted, 3.2 mph line), capture card, stats card. Loads data/at2019-log.json; if the
  file is missing the block stays hidden. Clicking a day calls select() like the other trail charts.

## PHOTO//SORT (photo-library/)
- `photo-library/index.html` (markup + CSS + JS in one file, no libraries) reads `photo-library/data/photo-library.json`.
- That JSON is written by `~/Documents/01-Projects/photo-library-tracker/photo_snapshot.py`, which reads the Photos
  library database read-only. Each run adds a snapshot and rewrites the JSON here (path in its `config.json`).
- Numbers only: counts and GB per capture date, per type, per status and per snapshot. Item ids, file names,
  album names and app names stay in the tracker folder's `snapshots/` and `data/` and never get copied into this repo.
- Status: sorted = in at least one non-bucket album; bucket = only catch-all albums (list in `config.json`); else no album.
- `#proper` ("The proper photography") reads `photo-library/data/lightroom.json`, written by `lightroom_snapshot.py` in the
  same tracker folder from the Lightroom Classic catalog (`~/Pictures/Lightroom/JSBV-Catalog.lrcat`, read-only).
  Stages: rejected (reject flag) > 4–5★ > 3★ > 1–2★ > unrated. If the file is missing the section stays hidden.

## Site hierarchy + tabs
Rule: a page should be about a screen or two tall per tab. Long pages get tabs, not more scrolling.
- Three top-level sections since Nov 29 2026, the same everywhere (`assets/site.js` `PRIMARY`): Now · Projects · Data (the
  locked Raw section). Old names still land (`main.js` `ALIAS`): `#home` → Now, `#projects`/`#dashboard` → `#report`,
  `#trails`/`#highlights` → Fitness, `#movies` → `#watched`, `#raw` → Data.
  - Root `index.html` (hash views, `assets/views/main.js` `VIEWS`, section per view in `NAV_OF`): Now `#now` · Projects:
    Dashboard `#report`, `#pct` (`renderPct()`), `#fitness` (`renderTrails()`), `#health` (`renderHealth()`), `#media`
    (`renderProjects()`), Movies & TV `#watched`, Lab `#experiments`, Analyses `#tools` (`renderTools()`) · Raw (passphrase):
    `#data` (`renderData()`), `#days`, `#explore`, `#calendar`, `#gantt`. Hubs are cards of jump links
    straight to a tab on the target page (`pct-training/#calendar`, `trail/#trail-states`, `trail/#replay`, ...).
  - Projects views share the `#subnav-p` tab bar and Raw views the `#subnav` bar; Raw stays locked (`RAW` in main.js) until the private panel opens.
  - Lab (`assets/views/lab.js`): one experiment open at a time, `#experiments/<key>`, keys in `E_TABS` (links first and the default,
    then shifts, rings, week, tide, ridge, clock, screens, wimhof, eras, strata; `corr` and `pairs` alias to links). Racing 2019 is now "Low tide": the 111 days of
    walking before the AT (training.json `pre_at`, phone) as the floor for the PCT countdown. It is a PCT//PREP tab
    (`pct-training/#low-tide`, alias `#race`) and a home panel (`drawRace` → `#r-race`); `#experiments/race` redirects there.
    The "now" line uses phone miles while the Health export covers the day (or the Strava hike if longer) and Strava hikes alone
    after it (drawn dashed). `E_SET` (What moves together) includes Fortnite wins + level and Smoking total + spliffs. Only the
    open experiment draws (resize redraws it). Optional ones set `dataset.off='1'` instead of `hidden` and lose their tab.
    To add one: a `section.box#e-<key>` in `#v-experiments`, a draw function, an `E_TABS` entry and a `DRAW` entry.
  - Life calendar (`#calendar`): four-year eras (`ERAS`, newest first, buttons in `#c-eras`). `showDay` switches era when it needs to.
  - Gantt (`#gantt`): one lane per dataset (a day counts when any metric is non-zero), weekly cells (daily for the current-year
    range), Intensity (opacity = week total ÷ the lane's 90th percentile) or Bars (runs, gaps under ~2 weeks merged); dataset
    chips toggle lanes; Life chapters lane + faint bands from life.json.
  - Movies & TV (`#movies`, alias `#watched`, under Media): every title in one grid, no paging. A tile opens the report card
    (`<dialog id="rc">`): Final, stars, verdict, quadrant bars, then only the categories Jack scored (band text + his note in
    full), propaganda, custom scales, surprise actors, and the only IMDb link (a button).
- Sub-pages load the shared `assets/theme.css` (before their own `<style>`) and `assets/site.js` (before their own script); page scripts are ES modules importing `assets/core.js`. They declare
  `<nav class="site" data-here="pct|fitness|health|media|data" data-crumb="Section part|Page"></nav>` (old `trails` still maps); site.js fills
  in the three links (with the current one marked), the ⌕ jump box and a breadcrumb Projects › Group › Page (`GROUP`; data = Analyses).
- Page tabs (site.js): `<nav class="ptabs" data-default="key"><a href="#key" data-tab="key" data-alias="old-hash ...">`.
  - Any element with `data-tab="key"` is a panel. `data-off="1"` hides the panel and its tab (no data).
  - Hashes are deep links, and Back/Forward work.
  - On each switch it fires `tabchange` (`detail.tab`) and then `resize`. Charts must draw only when visible
    (guard on width) and redraw on `tabchange`.
  - API: `SiteTabs.start()` after first render, `SiteTabs.show(key)`, `SiteTabs.refresh()` after changing `data-off`.
- Tab keys:

  | Page | Tab keys |
  |---|---|
  | step-song | decade · day · cuts (old `#trail*` hashes redirect to `trail/`) |
  | photo-library | overview · captured · worklog · space · lightroom |
  | trail | log · phases · radio · replay · map (state hashes like `#me` open Radio) |
  | pct-training | plan · calendar · low-tide · phases · days · recovery · pace · trail-weeks |
  | fitness | overview · tally · prs · lifts · sessions · exercises · cardio · bodyweight · body |
  | writing | habit · projects · pace · links · log |
  | phone | overview · people · rhythm · capture · links |
  | timelines | overview · compare · after · map |
  | astro | chart · now · timeline · periods · lens · sky |
  | months | months · seasons |
  | games | fortnite · seasons |
  | status | board · table · heatmap |

  `--tab-accent` sets each page's tab colour.
- New page checklist: include theme.css + site.js, a module script on core.js, `data-page` on `<html>`, `nav.site` with data-here/data-crumb, tabs if it runs past ~2 screens,
  a `DEST` entry in `assets/site.js`, and a card or jump link in a hub (`renderTrails()`, `renderHealth()`, `renderProjects()` or `renderTools()` in `assets/views/data.js`).
- Data cards come from daily.json; `DIR` gives each one its blurb and own-page link. `HIDE_IN_DATA` keeps trail, fortnite and
  astro out of the Data table (they have their own cards).
- `meta-log/`, `data/`, `highlights/` (→ `#trails` → Fitness), `experiments/` are redirect stubs. `meta-log/data/` still holds the
  data files. The 404 page still links the old five sections (Home, Fitness, Health, Media, Data); every link still lands.
- Heights (desktop px, sum of 13 views) went from 45,010 to 22,865; on phone from 87,293 to 36,005. Measuring script:
  render each view at 1280 and 390 wide and read `scrollHeight`.

## META//LOG data + views (app is the root index.html; data in meta-log/data/)
- Root `index.html` is markup + CSS; its JS is one module per view in `assets/views/` (`main.js` routes and imports a view's module the
  first time its hash opens; `state.js` loads the data: `summary.json` for the Dashboard (`#report`), the per-dataset files in `meta-log/data/days/` for everything else, plus the Moon computed by `assets/moon.js`). Views besides the nav ones above: `#report` (the home dashboard,
  rebuilt Nov 14, 2026: two hero panels, PCT//PREP from `pct-training/data/training.json` and PHOTO//SORT from
  `daily.snapshots`, over a grid of tiles. One tile per umbrella in `GROUPS` (Activity, Health, Music, Watching, Calls,
  Breathwork, Photos); a metric appears only under its umbrella (Listening and Plays under Music). Tiles change only when clicked: the
  arrows or the dots under each tile (Jack asked for no automatic transitions; do not add a timer back). Every slide shows the last 7 days and the last 30 days of that dataset side by side, each against the
  stretch before, plus a 30-day sparkline with the last week bright. `PER_DAY` metrics read as a daily average, the rest as
  totals. Clicking a slide charts that metric for the current year. Jack asked for exactly these two windows; do not add
  longer ones here), `#explore` (pick dataset → metric → sub-category, date range,
  group by day/week/month/year, line/bar, descriptive statistics, correlation, Save PNG / JPG / CSV), `#calendar` (one row
  per year, one square per day, life chapters as bands, chapter table).
- Data defaults to the current year, not all time (Jack's rule, Nov 14, 2026): Data cards total `lastYear` with a
  `2026 | ALL TIME` switch (`DV.span`), "Chart it" opens that span, and the explorer starts on the `ty` preset.
- `meta-log/data/daily.json` is written by `scripts/build_meta_log.py`, which reads only repo files (step-song/data,
  photo-library/data, games/data and the meta-log/data JSON), then `build_daily_web.py` cuts `days/*.json` and `summary.json`. update.py runs it after the source builders. Layout is documented at the top of the script. To add a dataset,
  append to `datasets` there (metrics + optional dims); the page picks it up without changes.
- Watching dataset: `scripts/build_watch_log.py "<workbook.xlsx>"` → `meta-log/data/watch.json` (then rerun build_meta_log.py).
  The workbook stays OUTSIDE the repo (`*.xlsx` is git-ignored). HARD RULE: never publish the names of people Jack watched
  with. The script reads only Watch Date, Minutes Watched, Primary Genre, Platform and Episode Count from the Movie Log
  and TV Log sheets, plus titles and the public film details on the Titles sheet; 'Where / With', 'Notes', 'Review' and
  'Themes / Notes' are never read. watch.json = day totals by genre / platform / movies-vs-TV (folded into daily.json).
  watch-titles.json = one row per title (hours, episodes, dates, year, director, IMDb id/rating, poster link) for the
  `#watched` poster wall. Posters are hot-linked from the URLs in the workbook, never copied into the repo; a missing or
  broken cover falls back to the title text.
- Phone calls dataset: `scripts/build_call_log.py "<call-log.xlsx>"` → `meta-log/data/calls.json` (then rerun build_meta_log.py).
  Workbook stays OUTSIDE the repo. HARD RULE: no specific people. The script reads only HHMM (start), HrMin (length as
  h:mm digits), Month and Day; it never opens 'Who' / 'Who Two'. calls.json = calls and minutes per day by time of day and
  call length. Do not add per-person, per-contact or ranked-contact breakdowns, even with names replaced.
- Breathwork dataset: `scripts/build_breath_log.py "<export_results.numbers or .csv>"` → `meta-log/data/breath.json` (then
  rerun build_meta_log.py). Wim Hof Method app export, kept OUTSIDE the repo (*.numbers, *.csv git-ignored). The app writes
  dates year-DAY-month. Only breathing_basics rows are used (cold showers and push-ups are a handful of rows, skipped). The
  Note column is never read (free text naming people and places). avg_hold / best_hold are agg 'mean' with null on days
  without a session. A .numbers source needs `pip3 install numbers-parser`; a .csv needs nothing.
  Late nights (Jack, Dec 5 2026): a session started midnight to 4:59 AM counts toward the day before. The time comes from
  the Date cell or a Time column; UTC times are read in New York time; a row with no time stays on its date.
- Newer health export: `scripts/build_health_log.py "<health export folder>"` → `meta-log/data/health.json` (then rerun
  build_meta_log.py). Source = HealthView hourly CSVs, kept OUTSIDE the repo. Jack chose (Nov 14, 2026) to publish heart
  rate, HRV and sleep along with movement. HARD RULE: only the files named in the script's `MOVE` and `VITALS` maps are
  opened (STEPS, DISTANCE (R+W), FLIGHTS CLIMBED, EXERCISE MINUTES, RESTING HEART RATE, WALKING HEART RATE, HEART RATE
  VARIABILITY, HEART RATE, SLEEP). Blood oxygen, body temperature and every other file in the export are never read;
  publishing another one is Jack's call and means adding it to those maps.
  build_meta_log.py uses health.json to (1) carry the Movement dataset past the end of the STEP//SONG data and replace
  its days from health.json's start on (checked Nov 14, 2026: identical apart from STEP//SONG's part last day,
  2026-10-15), (2) add the Exercise dataset (`exercise`, minutes by time of day; blurb in `DIR`), and (3) add Heart + sleep (`body`:
  resting / walking heart rate, day's lowest and highest, HRV, sleep hours; all agg 'mean' with null on days with nothing
  recorded; sleep is counted inside the calendar day, so a night is split at midnight). The report card shows resting
  heart rate, HRV and sleep; the other three are explorer-only (see `tracked()`). The export's last
  day is a part day and is dropped unless `--keep-last-day`. STEP//SONG's own page still stops where its data does;
  extending it needs build_step_song.py with the raw Spotify + Health exports.
- `meta-log/data/life.json` = chapters/events that are published. `meta-log/data/life.private.json` (git-ignored) = entries
  that show only when previewing locally. Same format: `{id, label, color, start, end}` for a period, `{id, label, color, date}`
  for a single day. Jack chose (Nov 13, 2026) to publish every entry, including Emily, Max's illness, Jim and Kyah,
  so the private file is now empty; it remains available for anything he wants kept local.
- `meta-log/data/manual.json` = hand-logged metrics (e.g. pages written); format is in the file's `how` field.

## PCT//PREP (pct-training/)
- `pct-training/index.html` (markup + CSS + JS in one file, no libraries) reads `pct-training/data/training.json`: readout,
  plan vs hiked by week (click a week), last six weeks by day, 2026 weekly phone totals, AT 2019 weeks + pace calculator, hike log.
  Linked from the PCT card in `renderTrails()` (one jump link per tab).
- `scripts/build_pct_training.py "<health export folder>"` writes training.json from three inputs:
  `pct-training/data/plan.json` (hand-kept mirror of the Plan tab in the "PCT 2027 Training Program" sheet; weeks run
  Sunday to Saturday; one unit = the 3.7-mile home loop), `pct-training/data/activities.json` (hikes from Strava, appended by
  hand or by Claude through the Strava connector) and `step-song/data/at2019-log.json` (AT weeks for the comparison).
  Run it without the folder argument to refresh plan + hikes and keep the existing health block.
- Health export = HealthView hourly CSVs (one file per metric, one row per day, 24 hour columns), kept OUTSIDE the repo
  (`*.csv` is git-ignored). The export is parsed by `build_health_log.read_export`; this page uses steps, distance, flights,
  exercise minutes and, in `#recovery`, resting heart rate, HRV and sleep (daily dots + 7-day average, last 12 weeks).
- Tabs (site.js): plan · calendar · days · recovery · pace · trail-weeks (`DRAW` map draws only the open tab). The calendar is
  one row per week (Sunday to Saturday): label, seven day cells, week total. Each day shows a dashed outline = that week's
  target ÷ 7 (the plan is weekly), a bar for miles (toggle: logged hikes / all walking from the phone), steps (phone) and
  hours (Strava). Future days show the outline only. The last row runs to the start date.
- Pre-AT comparison: `pre_at` in training.json = phone steps / miles / flights / active hours for the 111 days before the
  AT start (Feb 24 – Jun 14, 2019), read from step-song/data. The calendar lines them up by days-until-departure (pink line
  per day, pink marker + "2019" line in the week total, readout above the grid). 2019 has phone data only.
- Tab `#trail-weeks` ("Runway and trail", `renderTrail`): one chart with the weeks before departure on the left
  (training plan outline, hiked miles, 2019 pre-AT phone miles as a pink line) and the weeks on trail on the right (AT 2019
  weekly miles and a PCT projection line), a finish-days slider, and a week-by-week table (AT dates / miles / zeros /
  states from at2019-breakdown.json beside PCT dates / miles / mile reached / section). The PCT side is an even-pace
  projection, not a plan; `PCT_SECTIONS` are rough mile splits.
- Strava rule: titles and numbers only (date, miles, moving time, gain, pack weight). Descriptions, GPS tracks and
  locations are never copied into the repo; the home loop's location stays off the site.
- The last health day is usually a part day (exported before midnight); the page labels it.

## TRAIL//RADIO (trail/)
- `trail/index.html` (one file, no libraries) reads `trail/data/trail-radio.json`, written by
  `scripts/build_trail_radio.py <raw spotify dir>` (the raw dir is ~/Documents/01-Projects/JSBV-Step-Song/JSBV-Spotify-Data-2026-10-11).
  The raw export is read ONLY for each song's Spotify track ID, matched on (song, artist, album); timing, day and class
  come from step-song/data/plays-2019.json, so they match STEP//SONG exactly. No IP, platform, country or timestamp from
  the raw export is written. Rerun after build_at_log.py / build_at_breakdown.py.
- Four parts: 01 trail strip (profile southbound + music per day; drag to pick miles, click a day, state / month / week
  chips, arrow keys slide the stretch; `#me`, `#tn-nc`… deep-link a state), 02 radio (Most played / Signature = 60%+ of
  the song's trail listening fell in this stretch and 2+ plays through / In order heard; shuffle), 03 day replay (hourly
  steps under a line, each play over it by the clock, click to play; the 26-hour finish runs past midnight),
  04 soundtrack map (top 8 artists stacked by week; click one to filter the radio).
- Player: Spotify's iFrame API (`open.spotify.com/embed/iframe-api/v1`), one controller, queue kept in the page; the
  next song loads when `playback_update` reports the end. Same embed as maxfield.life's EventCard, but NOT its data:
  maxfield.life/spotify is Max's history (2% overlap with Jack's), never use it here. If the API fails, each song links
  to open.spotify.com. Full tracks only when the visitor is signed in to Spotify; otherwise 30-second previews.
- Linked from the AT card in `renderTrails()` and the trail log's view switcher in STEP//SONG.

## GAME//LOG daily games (games/#daily, Dec 5, 2026)
- Source: the daily-score CSV export (one row per play, cumulative; newest file wins). `scripts/build_daily_games.py` →
  store `src_daily_games` (all columns public) → `export_public.py games` → `meta-log/data/games.json` (day dataset `games`:
  score = mean percentile, played, solved; dim `game`) + `games/data/daily.json` (every play).
- Day = logged_at in America/New_York; a play before 5 AM counts toward the day before (same rule as Wim Hof).
- Scoring per game in `scripts/config/daily_games.json` (measure score or guesses; better high or low). Jack confirmed
  on Dec 5: Fermi lower is better, World Warp higher. Noillirk higher is still Claude's guess. `pct` = mid-rank percentile within the game over every
  play (100 = best ever); a failed play ranks below every solved one. Percentiles shift as plays are added.
- Page: game chips (click toggles, double-click shows one game; remembered in localStorage `jsbv.games.off`) drive the
  Daily, Records and Links tabs. Daily: day score bars + each play as a dot, then one small chart per game (up = better,
  ATH/ATL marked). Records: ATH/ATL per game with date and puzzle; best/worst 7 days (2+ games) with sleep (night_h) and
  steps. Links: every day metric vs the day score (same day / day before / next day; Spearman, BH q), plus first-game hour
  and games played; best/worst = top/bottom quarter of game days.
- Home: Now has a Daily games row under Media (`games:score`); Dashboard has a Daily games tile.

## VIDEO//GAMES (games/) and Smoking (Nov 15, 2026)
- `games/index.html` (Data › Video games; tabs fortnite · seasons) reads `games/data/fortnite.json`, written by
  `scripts/build_fortnite.py <Epic export .pdf> <Fortnite-Library-Manager.numbers>`.
  - Epic numbers seasons straight through (`INTERNAL` maps Chapter/Season → number: Ch3 S1 = 19 … Ch7 S4 = 42,
    Treasure Hunters mini = 43). The export's "Past Seasons" gives Wins, seasonLevel, bookLevel (battle pass), seasonXp
    and purchasedVIP; nothing for the season in progress. `SUPPLEMENT` fills Chapter 1 and seasons missing from the
    calendar from Epic's public season history.
  - Chart: one bar per season, as wide as the season ran, coloured by chapter; LEVEL / WINS / WINS-PER-WEEK (battle pass dropped: it tracks level and capped at 100 in older seasons);
    "All, from 2017" squeezes the 2019–21 gap.
  - Root Data page: the Video games card (`gamesCard()`); the daily `fortnite` dataset is in `HIDE_IN_DATA` so it has no
    second card.
  - Explorer / calendar / experiments: `build_meta_log.py` adds a day-grain `fortnite` dataset from fortnite.json. Each
    ended season's wins and levels are spread over its days in whole numbers (exact per season, even-pace estimate for
    shorter spans; a shared changeover day carries both seasons' shares). `level` = level the season ended on (agg mean,
    same every day of the season). Wins split by chapter (`chapter` dim). The season in progress is left out until it ends.
  - Next: PlayStation trophies as another tab (PSNProfiles has no API; Sony's unofficial API takes an NPSSO token).
- Smoking: `jsbv data/2026-fall-smoking.xlsx` (Jack's layout since Nov 15: How to · Log · Pouches & Packs · Summary).
  Log columns: Year, Month, Day, Time (hhmm, 24-hour number), Type (Cigarette, Spliff, Joint, Pen, Pinner, Edible),
  Pouch / Pack, Note, then formula columns Date and Time. `build_smoking_log.py` reads Year/Month/Day/Time (hhmm)/Type
  (falls back to Date/Time/Type), never Pouch / Pack or Note, and ignores rows where only Year/Month are filled down.
  → `meta-log/data/private/smoking.json` (git-ignored; published only sealed in `private.enc.json`): total + one metric per kind + first_h (hour of the day's first), dims `kind` (on total)
  and `tod`. Dashboard umbrella "Smoking", E_SET (total, cigarettes, spliffs): these appear only once unlocked. An empty
  log writes nothing.

## Site-wide housekeeping (audit of Nov 14, 2026)
- Every real page's head block after `<title>` is written by `scripts/dev/seo.py` (Dec 5): description, canonical,
  favicon.svg + favicon-32.png + apple-touch-icon.png + site.webmanifest, theme-color, Open Graph and Twitter tags. Each
  page's share card is `og/<page>.png` (1200×630, `--cards` renders `scripts/dev/og_card.html` in headless Chrome); the
  home page keeps the hand-made `og.png`. The script also writes `sitemap.xml` and `robots.txt`; account/ is noindex and
  left out. Description text stays editable in the block: a re-run keeps it. Raster icons: `scripts/dev/icons.sh`.
  `scripts/tests/test_seo.py` fails when a page drifts from the script. `404.html` at the root is the not-found page (absolute links, since it is served from any depth).
- The root page sets `document.title` per view (`TITLES`), and only requests `life.private.json` on localhost, so the
  live site makes no request that 404s.
- `section.box > * { min-width: 0 }` keeps wide tables scrolling inside their box on a phone. Tile dots are 24px targets.
- Audit script idea (not in the repo): load every view at 1280 and 390 px, collect failed requests, JS errors, sideways
  overflow, unlabelled controls and broken internal links. All were clean after this pass.

## Adding a new project page
Make `/<slug>/index.html` with its own `data/`, reuse the tokens, follow the new page checklist under Site hierarchy, and add a card to `renderProjects()` (or `renderTrails()`).

## DNS (Hostinger stays the DNS host; nameservers unchanged)
A @ → 216.198.79.1 · CNAME www → 6bddc4557fa14d26.vercel-dns-017.com (Vercel's current recommended records;
legacy 76.76.21.21 / cname.vercel-dns.com also still work)
Keep the MX / TXT / DKIM / autodiscover records — they run the jsbv.life business email.

## Year by season + manifest (Nov 19, 2026)
- `scripts/build_seasons.py [YEAR]` → `meta-log/data/seasons.json`: meteorological seasons of the current year. Per season:
  descriptive stats (mean, median, SD, high + date, total) for steps, miles, flights, exercise, resting HR, HRV, sleep,
  listening, screen time, calls, call time, breathwork, photos; top 5 artists (hours) / tracks (full listens) / genre split
  from `plays-YYYY.json`; movies (first watched in the season) and shows (viewing span overlaps it) with posters; Strava
  hike totals. Reads public repo files only. Each stat stops at its own dataset's last day.
- Home `#r-seasons` (`renderSeasons()`): season picker, comparison bars (one row per number, one column per season),
  inner tabs Overview · Music · Movies + TV · Statistics.
- `scripts/build_manifest.py` reads `scripts/config/registry.json` and writes `meta-log/data/manifest.json` (files, KB,
  data-through date, stale flag per source). Both run at the end of `update.py`.
- PCT//PREP Recovery: zero-day call above the chart (`readiness()`): resting HR 5+ bpm over its 28-day mean two mornings
  running, HRV 3-day mean 15%+ under its 28-day mean, body words in hike titles. 1 flag watch, 2+ take a zero/nero.

## TIME//LINES (timelines/, Nov 19, 2026)
- Workbooks `jsbv data/Timeline-*.xlsx`, one per timeline, each listed in `scripts/config/timelines.json` (file, sheet, the four
  column names, statuses with colours, `trim_leading` status, `end_event`, `life_id`). Only those columns are read.
  Emily: sheet "Timeline", Date 1 / Date 2 / Jack Location / Status; leading "Apart" rows (before the relationship) dropped;
  a row's Date 2 equals the next row's Date 1, so each range ends the day before the next begins. 59 stretches,
  2020-09-28 → 2026-05-23 (breakup), 895 days together / 1,169 apart. life.json's "emily" chapter now ends 2026-05-23.
- `build_timelines.py` also stores music for the end event: top artists / tracks in the 30 days before and 1–30, 31–90,
  91–180 days after (STEP//SONG plays; sleep audio left out).
- Page maths (all client-side from daily.json): compare = mean a day per status; "against the usual for the date" = each
  day minus that number's calendar-month average over its whole record, difference as % of the overall mean; weekly check =
  Welch's t on means of whole Sunday weeks in one status (●●● |t|≥3, ●● ≥2, ● ≥1). After = 90 days before vs weeks 1–4,
  5–12 and months 3–6 after; curves are 14-day trailing means from 120 days before.
- Map: `assets/maps/na.json` (Natural Earth 50m land, US Census state lines; projection x=(lon+125)·cos40°·14, y=(52−lat)·14).
  "Most days" zooms to places with ≥ 30 days; dots are pies by status, area ∝ days.

## Lab ridgeline + decade clock, Movies & TV map + propaganda board (Nov 19, 2026; docs/archive/VIZ-PLAN-2026-11-19.md 4, 1, 5, 6)
- `#experiments/ridge` (drawRidge): daily.json move:steps or music:minutes, one ridge per year from 2016, Sunday-start weeks,
  value = a day's average within the week (weeks with 3+ days of data). Height is sqrt-scaled above the 3rd-percentile week so
  ordinary years still show shape next to the AT. The current year is drawn in the metric colour; hover highlights a year.
- `#experiments/clock` (drawClock): step-song/data/hourly.json, fetched on first open (1.3 MB). Rings 2016 (inside) → latest year,
  one thin band per month, 24 hours clockwise with midnight at the top. Cell = average per day in that month-hour (music in
  minutes, steps in steps), alpha linear up to the 97th-percentile cell. Tooltip adds any life chapter covering the month.
  hourly.json ends where the last STEP//SONG build stopped (Dec 1, 2026).
- `#movies/map` (drawMap): titles with a Personal score and at least one of Story/Movie/Critical. x = mean of those three,
  y = Personal, both split at 65 (W_MAP_SPLIT); dots are coloured by Jack's own verdict from the Scorecard, not by the split.
  Dots are pushed apart so stacked scores stay clickable; a thin line runs back to the true point. Click opens the report card.
- `#movies/propaganda` (drawProp): titles with a propaganda score, grouped by who's being sold. The group is read from the
  `prop_by` text with the PROP_TAGS rules in index.html ("Big X" → Big X, military, surveillance, retail…; 0 → Nothing sold;
  no match → Unnamed). Add a rule there when a new note doesn't land. "Ranked" shows one list, highest first.

## Lab: screens vs feet, Wim Hof, musical eras, photo strata (Nov 19, 2026; docs/archive/VIZ-PLAN-2026-11-19.md 8, 7, 2, 9)
- `#experiments/screens` (drawScreens): the latest year with data. Up = Apple exercise minutes (no walking-minutes metric
  exists); down = watching + call minutes, stacked. Lines are 7-day means (4+ days with data). Fortnite is left out: its daily
  numbers are season totals spread over days, not time played. Countdown counts to 2027-03-01 from today.
- `#experiments/wimhof` (drawWimHof): 2026 calendar of HRV / resting HR / sleep (colour from the 5th to 95th percentile),
  breathwork days dotted. "The morning after" compares the next day's value after a day with 1+ sessions against the next
  day after a day with none (days with no breathwork record are skipped). Shows means, n, difference and a Welch 95% range.
  No causal wording.
- `#experiments/eras` (drawEras): `step-song/data/eras.json` from `scripts/build_eras.py` (reads meta.json + plays-YYYY.json
  in the repo, so run it after build_step_song.py). Artists = each year's top 2, then the decade's biggest, to 16. Stream
  is centred, 3-month weighted smoothing for the shape; tooltips use the raw month. Minutes or share of the month's listening.
  Life chapters (life.json, ranges only) sit behind as bands. Click a chip to isolate an artist.
- `#experiments/strata` (drawStrata): daily.json photos (by capture date, type dim) + Lightroom frames (own catalog, so it is
  stacked on top, not part of the library). Items or GB (GB has no per-type split, so it is one layer). Built up or per month.
  There is no game-clip category in the photo data yet.

## IRON//LOG (fitness/, Nov 20, 2026)
- Source workbooks (Jack's, 2015-2024), to live in `jsbv data`: `MetaData.dot.xlsx`, `The Journey of 1000lbs Begins with a Single
  Rep.xlsx`, `Training_.xlsx`. `scripts/build_fitness.py` finds them there (or takes the three paths).
- Seven logs kept apart in `sources[]`: runs2016 (Run Dec-March grid), lift1000 (weekly bests, no reps), comprehensive (2017,
  every set; its volume sums to the sheet's own 1,466,530 lb), journey (weekly top sets; "Copy of Sheet1" is identical and not
  read), bwlifts (pushups/pullups by grip + short runs), zimmerman (Mar 2019), training2024 (Nov 2024 logbook).
- Dates are kept as written. Journey + Comprehensive say Jan-Jul 2017 and the weekly lift log agrees; Jack remembered 2019 and
  chose (Nov 20) to keep 2017. Suspect cells are listed, never fixed, in the sqlite `issue` table (e.g. a pushup row dated
  2018-01-01 after 2018-12-31; Zimmerman times typed as h:mm meaning m:ss, read as m:ss).
- Exercise names: `canon()` + `SYN` merge spellings for the joined tables only (raw names stay in the src_* tables). Big four:
  squat, bench, deadlift (hex bar counts, named in tooltips), press (OHP / military / standing press). Groups come from the
  2024 ExerciseTags sheet, then `GROUPS`.
- Public `fitness/data/fitness.json`: sessions with sets, weekly top sets, 1000 lb club totals, cardio, bodyweight reps. Never:
  body weight, body fat, macros, sleep, the 2024 notes, anything from the Money sheet (never opened) or the Sleep.Habits habit
  columns (never read).
- Private: `meta-log/data/private/fitness.sqlite` (every cell read in `raw_cell`, one src_* table per sheet, joined `session`,
  `lift_set`, `top_set`, `club_total`, `run`, `bw_reps`, views `best_lift`, `session_volume`, plus `issue`). Body + diet + the
  hand sleep log become the daily dataset `fitness_body` (`meta-log/data/private/fitness_body.json`), listed in privacy.json,
  sealed by build_meta_log.py into private.enc.json. The page's Body tab shows only in a browser already unlocked on the home
  page (it reads the saved key, never asks for the passphrase itself).
- Axes squeeze any stretch over a year with no entries into a fixed gap (`timeAxis`), so 2016-19 and Nov 2024 both get room.

## IRON//LOG: whiteboard 2025, tally, PRs (Nov 20, 2026)
- Source 8, `whiteboard2025`: the claude.ai Sheet "Whiteboard Workout Log 2025" (slug a8e17f72-fd4a-4bfc-b747-68e005cf7021; Log 442
  set rows from 24 whiteboard photos, Mar 27 - Aug 10 2025; Sessions; Best Lifts). "Pull the whiteboard sheet" = Claude reads it
  with the Docs tools (readCells Log A1:H…, Sessions A1:F…) and writes `jsbv data/Whiteboard-Workout-Log-2025.json` (rows as in the
  Sheet; the Est. 1RM column is a formula and is left out). Checked on the first pull: 442 rows, 240,150 lb, every Best Lifts
  heaviest matched. Rows that the Sheet names "Squat" but notes as bodyweight / goblet / sissy keep their name; with no weight
  they add nothing to volume or PRs. Session minutes come from the Sessions time ranges where both ends are written.
- Tally (`tally` in fitness.json, `volume_tally` in the sqlite): reps x lbs of every logged set, by day, with the running total.
  The weekly top-set logs (lift1000, journey) are not added: they repeat logged sets or have no reps. 1,898,519 lb at this build.
- PRs (`pr`, `pr_event`): walking every weighted set and weekly top set in date order, a PR is a weight above every earlier
  weight for that exercise with at least one full rep (so 4/24/25's half rep at 225 bench is not one). The first weight logged
  is kept as the starting mark, not counted. The tab lists the big four and every exercise with a PR; click one for its steps.

## IRON//LOG: gym notes 2022-23 (Nov 20, 2026)
- Source 9, `gymnotes2023`: the claude.ai Sheet "Gym Notes 2022-23" (slug 5e081d89-a7b0-4027-8aab-c1b20bfb4814; Log: 211 set rows,
  18 sessions, Aug 2-17 2022 and Jan 17 - Feb 27 2023), transcribed from Jack's phone notes. Jack gave the year (2023); the August
  block is read as 2022, the summer before. "Pull the gym notes sheet" = read Log A1:H… and write `jsbv data/Gym-Notes-2022-23.json`
  as `{"log": [[date, exercise, set, reps, lbs, superset, note, as_written], …]}`.
- The notes flip notation: Aug 2022 is reps@lbs, Jan-Feb 2023 is lbs@reps. Bicep 7s count as 21 reps a set. "&" pairs are supersets
  (A/B/C). Bike, rower, planks and farmer's-carry laps keep their numbers in Note. Note and As written stay in the sqlite only.
- Issues listed: 8/4/22 bench 3 @ 185 noted "3/4 rep"; two sets with weight but no reps (farmer's carry 1/29, seated row 2/16).

## IRON//LOG: gym notebooks (Nov 20, 2026)
- Source 10, `notebooks`: Jack's paper gym notebooks, photographed a page at a time and transcribed into the claude.ai Sheet
  "Gym Notebooks" (slug 056a433e-b48f-4eaa-92e6-7936d2246f70). Log: date, exercise, set, reps, lbs, seconds, miles, time, note,
  photo. Pages: each dated entry on each photo, Added or "Duplicate, skipped" (a day already in another log, set for set).
- "Pull the notebooks sheet" = read Log A1:J… and write `jsbv data/Gym-Notebooks.json` as `{"log": [[…10 columns…], …]}`.
- Run / walk / row / bike rows go to cardio (miles + m:ss time); everything else is sets. An X on the page is a row with no reps
  and Note "X". BW in Note = bodyweight, no pounds. Jack (Nov 20): keep every note, past and future, including notes on
  pages whose sets are skipped as duplicates (Pages "Notes on page"). They live in the sqlite only (`src_notebooks`,
  `src_notebooks_pages`), never fitness.json.
- Jack's answers (Nov 20): where a notebook date and Comprehensive Workout Data disagree, the notebook wins. `REDATE` in
  build_fitness.py moves Comprehensive session 39 (4/13 -> 4/12/17) and 66 (7/3 -> 7/2/17); the workbook cell stays as written and
  the change is listed in `issue`. A weight with no reps means the set was not done: not logged (notebooks and gym notes alike).
  Planks list the weight on his back in Lbs with the time in Seconds.
- First pages (IMG_6378-6379): 1/1/17 and 1/2/17 home workouts, 1/4/17 run 1.09 mi in 9:31. 1/15 and 1/16 matched Comprehensive
  Workout Data and were skipped.
- Batch 3 (IMG_6401-6420, 8/29/17-3/11/19), Jack's answers: 3/11/19 is tracked from the notebook, not the Zimmerman log
  (`NOTEBOOK_WINS`; Zimmerman's 3/11 session and mile stay in src_zimmerman only). The 1000 lb club log's 2/27/19 deadlift 165 and
  squat 155 move to 3/1/19 and its 3/2/19 bench 185 to 3/4/19 (`REDATE_TOP`). A day crossed out with an X means he left halfway:
  the lifts written there are logged (9/15/17). Bodyweight exercises (pushups, pullups, dips...) count with no weight; only a
  weighted set with no reps is dropped.
- Batch 4 (IMG_6421-6440, Jan-Jun 2018 + 3/13-4/1/19), Jack's answers: 3/13-3/15/19 keep the Zimmerman log (the notebook adds
  only 3/14's 4-way delts); more 1000 lb club top sets moved to their notebook day (`REDATE_TOP`). "2 half" = two half reps
  (logged as 1); "+20" on a preacher curl = bar plus 20; "+5" after cable weights = 5 lb added to each; HS = handstand pushups.
- Batch 5 (IMG_6441-6462, Jun-Nov 2018, Dec 2019-Apr 2020, Nov 2024): late June-July 2018 is Jack's study abroad in Singapore,
  so many weights are in kg; they are logged in lb (x2.2046) with the kg noted. 11/7/24 is tracked from the notebook
  (`NOTEBOOK_WINS`: the Training logbook's goblet squat weight was bodyweight x weight); 11/1, 11/2 skipped as duplicates, 11/4
  lunges and 11/8 teakettles added. 1000 lb club 8/30/18 top sets moved to 8/31 (the ORM day). "Rope" = a seated rope-pull
  machine. Quarantime (Apr 2020) daily counts are pushups.
- Batch 6 (IMG_6462-6473, Nov 2024-Oct 2025): 11/10-11/18/24 match the Training logbook and are skipped (page notes kept);
  weighted dips are their own exercise with the added plate weight in Lbs. 1/31/25 was written twice: Jack chose the bigger
  numbers. The notebook says 2/7-9/18/25 is in whiteboard photos (the whiteboard Sheet covers 3/27-8/10/25). Page notes
  (substance, bodyweight, mood) stay in the private sqlite only.

## Lifting in META//LOG (Nov 20, 2026)
- build_fitness.py also writes `meta-log/data/lifting.json` (dataset `lifting`: pounds lifted, sets, training days, logged cardio
  miles per day), folded into daily.json by build_meta_log.py; `site.corr` puts volume and training days in "What moves together".
- Coverage: a day counts when any log has an entry within 7 days; covered days with nothing logged are 0 (rest), longer gaps
  are null so missing records never read as rest. Weekly top-set logs are left out.
- `group_of` falls back to keywords for exercise names no table covers (legs before pull, so "stiff leg deadlift" is legs).

## WORD//COUNT (writing/, Nov 23, 2026)
- Source: `jsbv data/Writing-Log.xlsx`, sheet Writing Sessions, one row per session. The inbox recognises the workbook (sheet name + `word_count` header) and files it as `Writing-Log.xlsx` in the data folder.
- First SQL-first dataset. `build_writing_log.py` writes `src_writing` (date, project, project_id, notebook, words, start, finish, minutes, tod, music public; location private). Finish before start = past midnight. Rows without a date are skipped.
- `export_public.py writing` writes the day dataset (words, sessions, minutes; dims project (auto cats, ranked by words) and time of day) and the session rows column-wise. An empty sheet writes an empty sessions file and no day dataset; the page then says "No sessions logged yet."
- Page: range buttons per year (current first) + ALL. Streak counts back from today (or yesterday if today has no session yet). Links reads every day-grain dataset in `meta-log/data/days/` except Fortnite (season totals spread evenly).
- 2025 history (Nov 23): `jsbv data/Writing-History-Obsidian.xlsx` (sheet Daily Totals: date, word_count, note), copied by Claude from the vault's `Notebook/Notes/Daily Notes` Word Count field (45 notes, Jan 28 – May 6 2025; zeros kept as tracked days). Each row is a day total (project "Daily notes", `session` 0, `src` obsidian): counted in words and days, not in sessions or pace; a day with logged sessions drops its history row. Gaps of more than 21 days with no rows are untracked (missing, not zero). Goal line: 10,000 words/week, from the 2025 dashboard. Home has a Writing tile (report.js GROUPS).

## COLLEGE//LOAD (college/, Dec 5, 2026)
- Source: `scripts/config/college.json`, typed by Claude from the UMaine unofficial transcript and the Aug 2026 CV in `jsbv data/calendar/`. Never copy the student ID, birthdate, address, phone, email or advisor names into it (Jack: GPA and work history may be public, personal details may not).
- Term dates: fall/spring follow the 2017-18 academic calendar (classes begin → last day of finals) moved to each year's weekdays; summers are mid-May to mid-August. Role months are from the CV.
- Load = credits × 3 h a week + each role's `hours_per_week` (Claude's estimates) when the role overlaps the term by 30+ days. "vs load" = GPA minus the least-squares line of GPA on load over the 8 fall/spring terms.
- Data tab: per-term and per-break means from daily.json (steps from Jul 2016, flights from Oct 2018, music from Jan 2016, lifting logs with gaps so a third of the days is enough, photos, Fortnite). ρ = plain Spearman over the terms with data (n ≤ 8), no autocorrelation adjustment.
- Not used yet: the raw Spotify export goes back to 2012, but the music dataset starts 2016-01-03, so Fall 2015 has no listening.
