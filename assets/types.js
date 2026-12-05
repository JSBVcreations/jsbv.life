/* Shapes of the JSON the site's front end reads, as JSDoc typedefs for the dev-only type check (`npx -p typescript tsc -p .`).
   Nothing imports this file at run time and no page loads it: modules name a shape with
   /** @type {import('../types.js').Dataset} *\/ and the browser never sees more than a comment.
   Each shape is taken from the Python builder that writes the file (named on each typedef); keep both in step.
   A field the builder only sometimes writes is optional (`?`); a value the builder may leave out as None is `| null`. */
// @ts-check

// ---------------------------------------------------------------- day datasets (meta-log/data/days/*.json, summary.json)

/** One series in a dataset, one value per day from the dataset's offset (build_meta_log.py; null = no data that day).
 * @typedef {object} Metric
 * @property {string} id
 * @property {string} name
 * @property {string} unit             e.g. 'steps', 'min' (the home page turns min into h), '%', 'bpm'
 * @property {'sum' | 'mean'} agg      how days add up into weeks and months
 * @property {string} color
 * @property {(number | null)[]} v
 */

/** @typedef {{ id: string, name: string, color: string }} DimCat */

/** A breakdown of some metrics by category (time of day, genre, sign…): v[metricId][catId] is a day series like Metric.v.
 * @typedef {object} Dim
 * @property {string} id
 * @property {string} name
 * @property {DimCat[]} cats
 * @property {Record<string, Record<string, (number | null)[]>>} v
 */

/** Text the Data view shows for a dataset, and which metrics the Lab correlates by default. A sealed private dataset
 * (build_fitness.py fitness_body, build_smoking_log.py) brings its own dashboard tile as group: [label, colour, metric ids],
 * so nothing about it is written into the public page. per_day lists metrics the Dashboard shows as a daily average
 * (read by assets/views/report.js; no builder writes it as of Dec 2026).
 * @typedef {{ blurb?: string, corr?: string[], group?: [string, string, string[]], per_day?: string[] }} DatasetSite
 */

/** One day dataset as build_daily_web.py writes it to meta-log/data/days/<id>.json (and summary.json, cut to 60 days).
 * Day i of a metric is day index offset + i (day indexes count from 2015-01-01).
 * @typedef {object} Dataset
 * @property {string} id
 * @property {string} name
 * @property {string} source
 * @property {'day' | 'month'} grain   'month': one value per month (offset and n still count days)
 * @property {number} offset           first day index
 * @property {number} n                days in every metric's v
 * @property {Metric[]} metrics
 * @property {Dim[]} [dims]
 * @property {string} [note]
 * @property {DatasetSite} [site]
 * @property {number} [from]           summary.json: the full dataset's first day (summary rows start later)
 */

/** A Dataset after assets/views/state.js has loaded it: from and end are always set, and hidden metrics are split off.
 * @typedef {Dataset & { from: number, end: number, hidden?: Metric[] }} LoadedDataset
 */

/** A count of the photo library on one date (photo-library tracker, via build_meta_log.py snapshots). Counts only.
 * @typedef {object} PhotoSnapshot
 * @property {string} date
 * @property {number} total
 * @property {number} gb
 * @property {number} sorted
 * @property {number} bucket
 * @property {number} unfiled
 * @property {number} added
 * @property {number} removed
 * @property {number} newly_sorted
 * @property {number} camera_photo
 * @property {number} camera_video
 * @property {number} screenshot
 * @property {number} screen_rec
 * @property {number} saved_photo
 * @property {number} saved_video
 * @property {number} import_photo
 * @property {number} import_video
 * @property {number} other
 */
/** The Lightroom catalogue on one date (same source). disk_* and uncataloged* appear only on later rows.
 * @typedef {object} LightroomSnapshot
 * @property {string} date
 * @property {string} catalog_saved
 * @property {number} total
 * @property {number} added
 * @property {number} removed
 * @property {number} edited
 * @property {number} flagged
 * @property {number} rejected
 * @property {number} unrated
 * @property {number} low
 * @property {number} mid
 * @property {number} high
 * @property {number} newly_reviewed
 * @property {number} in_collection
 * @property {number} classic_only
 * @property {number} cloud_linked
 * @property {number} missing
 * @property {number} [disk_files]
 * @property {number} [disk_gb]
 * @property {number} [uncataloged]
 * @property {number} [uncataloged_gb]
 */
/** @typedef {{ photos?: PhotoSnapshot[], lightroom?: LightroomSnapshot[] }} Snapshots */

/** meta-log/data/days/index.json (build_daily_web.py): which dataset files to fetch, each with its content hash.
 * @typedef {object} DaysIndex
 * @property {string} generated
 * @property {string} start            '2015-01-01', day index 0
 * @property {Snapshots} snapshots
 * @property {{ id: string, v: string, dv?: string }[]} datasets   dv: hash of <id>.dims.json, when the dataset has breakdowns
 */

/** daily.json's content, as assets/daily.js assembles it in the browser (summary.json has the same shape, minus snapshots).
 * @typedef {object} Daily
 * @property {string} generated
 * @property {string} start
 * @property {Snapshots} [snapshots]
 * @property {Dataset[]} datasets
 */

/** meta-log/data/private.enc.json (scripts/private_box.py): AES-256-GCM over {datasets: Dataset[]}, key from PBKDF2-SHA256.
 * @typedef {{ v: number, alg: string, kdf: string, iter: number, salt: string, iv: string, ct: string }} PrivateBox
 */

/** What this browser keeps after "remember": the derived key (base64) and the salt it was derived with.
 * @typedef {{ k: string, salt: string }} SavedKey
 */

// ---------------------------------------------------------------- life chapters, hand-logged metrics, timelines

/** meta-log/data/life.json (hand-edited; life.private.json has the same shape): a stretch (start–end) or a point (date).
 * @typedef {object} LifeEntry
 * @property {string} id
 * @property {string} label
 * @property {string} color
 * @property {string} [start]
 * @property {string} [end]
 * @property {string} [date]
 * @property {string} [note]
 */

/** A LifeEntry as state.js prepares it: day indexes a…b, and the timeline's stretches when one is linked by life_id.
 * @typedef {LifeEntry & { point: boolean, a: number, b: number, segs: { a: number, b: number, color: string, first: boolean }[] | null }} LifeChapter
 */

/** meta-log/data/manual.json: metrics logged by hand, entries as [date, value].
 * @typedef {object} ManualMetric
 * @property {string} id
 * @property {string} name
 * @property {string} [unit]
 * @property {string} [agg]
 * @property {string} [color]
 * @property {[string, number][]} [entries]
 */
/** @typedef {{ how?: string, metrics?: ManualMetric[] }} Manual */

/** One stretch of a timeline: a…b in status s at place p (build_timelines.py).
 * @typedef {{ a: string, b: string, s: string, p?: string }} TimelineSegment
 */

/** Listening in a window around a timeline's end event (build_timelines.py).
 * @typedef {object} TimelineWindow
 * @property {string} id
 * @property {string} label
 * @property {string} a
 * @property {string} b
 * @property {number} days
 * @property {number} hours
 * @property {number} plays
 * @property {[string, number][]} artists   [artist, hours]
 * @property {[string, string, number][]} tracks   [track, artist, plays]
 */

/** meta-log/data/timelines.json, one timeline (build_timelines.py from the Timeline workbooks).
 * @typedef {object} Timeline
 * @property {string} id
 * @property {string} name
 * @property {string} kind
 * @property {string} start
 * @property {string} end
 * @property {string} [end_event]
 * @property {string} [life_id]        the life.json chapter it paints
 * @property {Record<string, { label: string, color: string }>} statuses
 * @property {TimelineSegment[]} segments
 * @property {Record<string, number[]>} [places]   place → [lat, lon]
 * @property {{ through: string, windows: TimelineWindow[] }} [music]
 */
/** @typedef {{ generated: string, timelines: Timeline[] }} Timelines */

// ---------------------------------------------------------------- page data read by the home page views

/** One Strava activity (pct-training/data/activities.json, appended from the Strava connector; titles and numbers only).
 * @typedef {object} Activity
 * @property {string} date
 * @property {string} name
 * @property {number} miles
 * @property {number} gain_ft
 * @property {number} moving_min
 * @property {number | null} [pack_lb]
 */
/** @typedef {{ how?: string, source?: string, through?: string, activities: Activity[] }} Activities */

/** writing/data/sessions.json (export_public.py): one column array per field, n rows.
 * @typedef {object} WritingSessions
 * @property {string[]} cols
 * @property {number} n
 * @property {{ date: string[], project_id: string[], notebook: string[], words: number[], start: (string | null)[],
 *   finish: (string | null)[], minutes: (number | null)[], music: (string | null)[], src: string[] }} v
 */

/** games/data/daily.json (export_public.py from build_daily_games.py): one column array per field, n plays, oldest first.
 * pct = the play against every play of that game (100 best, 0 worst, a failed play below every solved one).
 * @typedef {object} DailyGames
 * @property {string[]} cols
 * @property {number} n
 * @property {{ date: string[], time: string[], game: string[], game_id: string[], puzzle: (string | null)[], score: (number | null)[],
 *   guesses: (number | null)[], solved: number[], seconds: (number | null)[], hints: (number | null)[], measure: string[],
 *   better: string[], value: (number | null)[], pct: number[] }} v
 */

/** One title in meta-log/data/watch-titles.json (build_watch_log.py; who Jack watched with is never read).
 * @typedef {object} WatchTitle
 * @property {string} t                title
 * @property {'movie' | 'tv'} type
 * @property {number} min              minutes watched
 * @property {number} n                times logged (episodes for a show)
 * @property {number} sit              sittings
 * @property {string} first            first day watched, 'YYYY-MM-DD'
 * @property {string} last
 * @property {number[]} [days]         days with a sitting, as offsets from first (only when more than one)
 * @property {number} [year]
 * @property {number} [rt]             runtime, minutes
 * @property {string[]} [genre]
 * @property {string} [dir]
 * @property {number} [imdb]           IMDb rating
 * @property {string} [id]             IMDb id, tt…
 * @property {string} [poster]         https URL (TMDB or OMDb)
 * @property {number} [rating]         Jack's own rating
 * @property {string} [tier]
 * @property {true} [rewatch]
 * @property {true} [theater]
 * @property {ScoredTitle} [sc]        attached in the browser by assets/views/movies.js, never in the file
 */
/** @typedef {{ through: string, titles: WatchTitle[] }} WatchTitles */

/** A Scorecard v3 row as the file packs it: [index into WatchScores.rows, value, index into WatchScores.descs].
 * @typedef {[number, number, number]} PackedItem
 */
/** The same row once movies.js has unpacked it.
 * @typedef {{ k: string, name: string, quad: string, group: string, v: number, desc: string }} ScoreItem
 */
/** One scored title in meta-log/data/watch-scores.json (build_scorecard.py). Notes are published in full at Jack's request.
 * @typedef {object} ScoredTitle
 * @property {string} t
 * @property {'movie' | 'tv'} type
 * @property {number | null} [year]
 * @property {string | null} [sgenre]
 * @property {string} [sgenre2]
 * @property {Record<string, number | null>} q    quadrant scores (story, movie, critical, personal), 0–100
 * @property {Record<string, number>} s           category scores, 1–10
 * @property {number | null} final
 * @property {number | null} stars
 * @property {string} [id]
 * @property {string} [verdict]
 * @property {number} [prop]                      propaganda meter, 0–10
 * @property {string} [prop_by]
 * @property {Record<string, string>} [notes]
 * @property {{ name: string, v: number | null, note: string }[]} [custom]
 * @property {{ name: string, note: string }[]} [guys]
 * @property {PackedItem[] | ScoreItem[]} [items]
 * @property {string[]} [badges]
 */
/** @typedef {{ pulled: string, quads: string[], cats: { k: string, name: string, quad: string, bands: string[] }[], rows: [string, string, string, string][], descs: string[], titles: ScoredTitle[] }} WatchScores */

/** games/data/fortnite.json (build_fortnite.py; only "Past Seasons" stats). Future seasons carry nulls.
 * @typedef {object} FortniteSeason
 * @property {number} n
 * @property {string} name
 * @property {string} chapter
 * @property {string} season
 * @property {string} theme
 * @property {string} start
 * @property {string | null} end
 * @property {string} from
 * @property {boolean} current
 * @property {number | null} level
 * @property {number | null} bp_level
 * @property {number | null} wins
 * @property {number | null} xp
 * @property {boolean | null} paid
 */
/** @typedef {{ generated: string, current_season: number, note?: string, totals: { seasons: number, wins: number, levels: number }, seasons: FortniteSeason[] }} Fortnite */

/** A plan's target for one week (plan.json, or plan-adjusted.json as TrainingWeek.alt). null targets: no target that week.
 * @typedef {{ phase: string, note: string, target_units: number | null, target_miles: number | null, pack_lb: number | null }} WeekPlan
 */
/** One training week in pct-training/data/training.json (build_pct_training.py): the plan's target and what was hiked (Strava).
 * alt is plan-adjusted.json's target for the week; proj the "Projected" plan the build computes from the last 14 days.
 * @typedef {WeekPlan & {
 *   week: number, start: string, end: string,
 *   miles: number, hours: number, gain_ft: number, hikes: number, active_days: number, max_pack_lb: number | null,
 *   alt?: WeekPlan,
 *   proj?: WeekPlan
 * }} TrainingWeek
 */

/** pct-training/data/training.json (build_pct_training.py). Only the fields the home page reads are spelled out.
 * @typedef {object} Training
 * @property {string} generated
 * @property {{ start: string, trail: string, trail_miles: number, peak_week_miles: number, unit_miles: number, flat_mph: number }} plan
 * @property {TrainingWeek[]} weeks
 * @property {Activity[]} activities
 * @property {string} activities_through
 * @property {Record<string, any>} [at]
 * @property {Record<string, any>} [plan_alt]
 * @property {Record<string, any>} [plan_proj]
 * @property {Record<string, any>} [pre_at]
 * @property {Record<string, any>} [health]
 */

/** One month row in meta-log/data/months.json (build_report_cards.py): v values, n days with data, g [grade, rank].
 * @typedef {object} MonthCard
 * @property {string} m                'YYYY-MM'
 * @property {string} name
 * @property {number} days
 * @property {string} through
 * @property {boolean} partial
 * @property {number | null} gpa
 * @property {Record<string, number>} v
 * @property {Record<string, number>} n
 * @property {Record<string, [string, number, number?, number?]>} g   [letter, percentile] or, graded on under 20 days, [letter, percentile, lo, hi]
 * @property {[string, number]} [artist]
 * @property {{ n: number, mi: number, ft: number }} [hikes]
 */
/** @typedef {{ id: string, label: string, unit: string, cluster: string, better: number, months_on_record: number }} MonthMetric */
/** @typedef {{ generated: string, year: number, through: string, metrics: MonthMetric[], months: MonthCard[] }} Months */

/** step-song/data/hourly.json (build_step_song.py): totals by hour of the day, 24 values each.
 * @typedef {{ steps: number[], flights: number[], miles: number[], listen: number[] }} Hourly
 */

/** step-song/data/eras.json (build_eras.py): minutes per artist per month.
 * @typedef {{ generated: string, note?: string, months: string[], total: number[], artists: { name: string, peak: string, min: number[] }[] }} Eras
 */

/** One number's statistics over a season (build_seasons.py): daily mean, median, SD, the high and its date, the total.
 * @typedef {object} SeasonStat
 * @property {string} id               'dataset.metric', e.g. 'move.steps'
 * @property {string} label
 * @property {string} unit
 * @property {'sum' | 'mean'} agg
 * @property {number} days
 * @property {number} mean
 * @property {number} median
 * @property {number | null} sd
 * @property {number} max
 * @property {string} max_date
 * @property {number | null} total
 * @property {string} [note]
 */
/** A title in a season's movie or show list. @typedef {{ t: string, type: 'movie' | 'tv', year?: number, imdb?: number, poster?: string, id?: string, new?: boolean }} SeasonTitle */
/** meta-log/data/seasons.json (build_seasons.py), read by assets/seasons.js.
 * @typedef {object} Season
 * @property {string} id
 * @property {string} name
 * @property {string} start
 * @property {string} end
 * @property {string} through
 * @property {number} days
 * @property {boolean} partial
 * @property {SeasonStat[]} stats
 * @property {{ hours: number, plays: number, through: string, artists: [string, number][], genres: [string, string, number][], tracks: [string, string, number][] }} [music]
 *   artists [name, hours] · genres [name, colour, % of time] · tracks [title, artist, full listens]
 * @property {{ hours: number, movies: number, shows: number, new_shows: number, best: SeasonTitle | null, movie_list: SeasonTitle[], show_list: SeasonTitle[] }} [watch]
 * @property {{ n: number, miles: number, gain_ft: number, max_pack_lb: number }} [hikes]
 */
/** @typedef {{ generated: string, year: number, through: string, seasons: Season[] }} Seasons */

// ---------------------------------------------------------------- AT 2019 (trail/, read by trail/at.js and assets/phases.js)

/** One day of the 2019 southbound AT log (step-song/data/at2019-log.json, build_at_log.py), joined to the phone's numbers.
 * kind: hike, nero, zero, skip (a skipped stretch), unknown (no log entry) or folded (merged into another day).
 * @typedef {object} AtLogDay
 * @property {number} day
 * @property {string} date
 * @property {number} di               day index (from 2015-01-01)
 * @property {'hike' | 'nero' | 'zero' | 'skip' | 'unknown' | 'folded'} kind
 * @property {'Hiked' | 'Slackpacked' | 'Skipped'} mode
 * @property {string} location
 * @property {number} start_mile
 * @property {number | null} end_mile
 * @property {number | null} section_miles
 * @property {number | null} hiked_miles
 * @property {number | null} log_miles
 * @property {number | null} cum_hiked
 * @property {number} phone_miles
 * @property {number} phone_steps
 * @property {number} phone_flights
 * @property {number} phone_has        hours with any phone data
 * @property {number | null} phone_mph
 * @property {number} listen_min
 * @property {number} active_h
 * @property {number} dark_h
 * @property {number} gain_ft
 * @property {number} moving_h
 * @property {number} climb_h
 * @property {number} ma7
 * @property {number | null} ma7_hiking
 * @property {number | null} capture   phone miles ÷ logged miles
 * @property {number | null} missed_mi
 * @property {number | null} extra_mi
 * @property {number | null} raw_mph
 * @property {number | null} adj_mph
 * @property {number | null} model_h
 * @property {number | null} model_vs_phone_h
 * @property {string} [merged_into]
 * @property {number} [phone_cmp]
 */
/** A spread of daily values (build_at_log.py). @typedef {{ n: number, total: number, mean: number, median: number, sd: number, max: number, min: number }} AtSpread */
/** at2019-log.json's stats: per-day spreads, phone capture, pace. biggest_days rows are [date, miles, where].
 * @typedef {object} AtLogStats
 * @property {number} days
 * @property {string[]} unknown_days
 * @property {Record<'hike' | 'nero' | 'zero' | 'skip' | 'unknown' | 'folded', number>} counts
 * @property {number} walked_mi
 * @property {number} on_at_mi
 * @property {number} skipped_mi
 * @property {number} at_official_mi
 * @property {AtSpread} per_day_all
 * @property {AtSpread} per_day_no_zeros
 * @property {number} longest_hiking_streak
 * @property {[string, number, string][]} biggest_days
 * @property {{ total_mi: number, net_capture: number, missed_mi: number, missed_pct: number, extra_on_hiking_days_mi: number, extra_on_rest_days_mi: number,
 *   capture_bands: Record<string, number>, median_daily_capture: number, dark_days: unknown[][], mph_hourly_est: AtSpread }} phone
 * @property {Record<string, { log: number, phone: number, missed: number, days: number, capture: number }>} by_month   keyed 'YYYY-MM'
 * @property {{ rule: string, flat_mph_stated: number, gain_ft_profile: number, gain_ft_official: number, days_used: number,
 *   raw_mph: AtSpread, adj_mph: AtSpread, climb_share_of_time: number, model_minus_phone_h: number }} pace
 */
/** step-song/data/at2019-log.json.
 * @typedef {{ source: string, trip: string, direction: string, start: string, end: string, notes: string[], stats: AtLogStats, days: AtLogDay[] }} AtLog
 */

/** step-song/data/at2019-breakdown.json (build_at_breakdown.py): the log by Sunday week, by state, by clock hour, and what held up.
 * Means of nothing are null (build_at_breakdown.py's mean()).
 * @typedef {object} AtBreakdown
 * @property {string} generated
 * @property {string} trip
 * @property {string} direction
 * @property {string} start
 * @property {string} end
 * @property {string} borders_source
 * @property {AtWeek[]} weeks
 * @property {AtState[]} states
 * @property {{ rule: string, all: AtClock, by_month: (AtClock & { month: string })[], start_hist: number[], stop_hist: number[], stretch_hist: number[],
 *   hour_profile: number[], days: Record<string, unknown>[] }} time
 * @property {{ by_miles: AtSustain[], by_hours: AtSustain[], by_start: AtSustain[],
 *   stretches: { start: string, end: string, days: number, miles: number, mi_per_day: number }[],
 *   best_weeks: { start: string, miles: number, zeros: number, max_day: number, min_day: number, moving_h: number }[],
 *   stretch_summary: { n: number, median_days: number, longest_days: number, mean_mi_per_day: number } }} sustain
 */
/** @typedef {{ week: number, start: string, end: string, days: number, miles: number, mi_per_day: number, zeros: number, neros: number, steps: number,
 *   moving_h: number, gain_ft: number, raw_mph: number | null, adj_mph: number | null, pace_days: number, start_h: number | null, stop_h: number | null,
 *   states: string[], mile_a: number, mile_b: number, cum_mi: number }} AtWeek */
/** A state southbound: sobo_a … sobo_b in trail miles from Katahdin; date_in and the per-day rates are null for a state skipped whole.
 * @typedef {{ name: string, abbr: string, sobo_a: number, sobo_b: number, trail_mi: number, walked_mi: number, skipped_mi: number, days: number, zeros: number,
 *   hiking_days: number, date_in: string | null, date_out: string | null, mi_per_day: number | null, mi_per_hiking_day: number | null, moving_h: number,
 *   steps: number, raw_mph: number | null, adj_mph: number | null, pace_days: number, start_h: number | null, stop_h: number | null, clock_days: number,
 *   elev_low: number, elev_high: number, elev_mean: number, gain_ft: number, loss_ft: number, gain_per_mi: number, profile: number[] }} AtState */
/** Clock-hour averages over a set of days. @typedef {{ n: number, start_mean: number, start_median: number, stop_mean: number, stop_median: number,
 *   span_h: number, active_h: number, moving_h: number, breaks: number, stretch_median: number, stretch_mean: number, longest_mean: number,
 *   miles: number, adj_mph: number | null, raw_mph: number | null }} AtClock */
/** Days grouped by label, and how the following days went. @typedef {{ label: string, n: number, miles: number, moving_h: number, adj_mph: number | null,
 *   next_day_mi: number | null, next3_mi: number | null, zero_within_2: number | null }} AtSustain */

/** The 2019 trip in trail/data/at-trip.json (build_at_trip.py, a slice of step-song's meta.json). a and b are day indexes counted
 * from the file's start; hours holds one entry per trail hour (24 a day from a, plus the extended day's extra hours): pos trail mile,
 * ele ft, up and dn ft that hour, genre index (−1 = no music), listen seconds, track id (−1 = none). bySlope: for climb, roll and
 * descend, minutes per genre index (as a string key) plus 'silence' and '_hours'. bigDay = [date, miles, steps].
 * @typedef {object} AtTrip
 * @property {string} id
 * @property {string} name
 * @property {string} start
 * @property {string} end
 * @property {string} direction
 * @property {number} miles
 * @property {number} gainFt
 * @property {number} modelGainFt
 * @property {number[]} profile        elevation (ft) every profileStepMi miles
 * @property {number} profileStepMi
 * @property {[string, string]} ends
 * @property {number} a
 * @property {number} b
 * @property {number} days
 * @property {number} capMiles
 * @property {number} capFt
 * @property {number} capSteps
 * @property {number} pctMiles
 * @property {number} pctFt
 * @property {number} listenH
 * @property {[string, number, number]} bigDay
 * @property {{ pos: number[], ele: number[], up: number[], dn: number[], genre: number[], listen: number[], track: number[] }} [hours]
 * @property {Record<string, Record<string, number>>} bySlope
 */
/** trail/data/at-trip.json. tracks: id → [title, artist id, album, …]; elev: the phone's flights-derived climb by day index; ext: extended days → extra hours.
 * @typedef {{ start: string, trip: AtTrip, genres: { id: string, name: string, color: string }[], artists: Record<string, string>,
 *   tracks: Record<string, [string, number, ...unknown[]]>, elev: Record<string, number>, ext?: Record<string, number> }} AtTripFile
 */

export {};
