#!/usr/bin/env python3
"""Daily web games (Map Tap, Krillion, Wordle, ...) -> store table src_daily_games (SQL-first: scripts/lib/store.py). Stdlib only.

    python3 scripts/build_daily_games.py "jsbv data/2026-12-05-daily-score.csv"

The export is one CSV of every play so far (it is cumulative, so only the newest file is read): game, puzzle_number,
score, guesses, solved, duration_seconds, hints, logged_at (UTC, ISO). Each row is one play.
The day is logged_at in America/New_York, and a play logged midnight-4:59 AM counts toward the day before (the same
late-night rule as the Wim Hof log).
How a play is scored comes from scripts/config/daily_games.json (measure score or guesses, higher or lower is better).
`pct` puts each play against every play of the same game: mid-rank percentile, 100 = best ever, 0 = worst, a failed
play below every solved one. The day's game score is the mean pct of the plays that day.
export_public.py (registry row `games`) then writes meta-log/data/games.json (per day) and games/data/daily.json.

Inputs:  *daily-score*.csv, outside the repo
Outputs: store table src_daily_games in "jsbv data"/jsbv.sqlite; export_public.py writes the JSON
Privacy: scores, puzzle numbers and the local time of each play only; every column is public.
"""
import csv
import datetime as dt
import json
import os
import re
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.paths import repo  # noqa: E402
from lib.store import put_table  # noqa: E402

TZ = ZoneInfo('America/New_York')
LATE = 5                     # plays before 5 AM belong to the day before
COLS = ('game', 'puzzle_number', 'score', 'guesses', 'solved', 'duration_seconds', 'hints', 'logged_at')


def config():
    return json.load(open(repo('scripts', 'config', 'daily_games.json'), encoding='utf-8'))['games']


def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-') or 'x'


def number(v):
    v = (v or '').strip()
    if not v: return None
    try: x = float(v)
    except ValueError: return None
    return int(x) if x.is_integer() else x


def when(v):
    """(local day, HH:MM) for an ISO UTC stamp, with the before-5-AM rule."""
    t = dt.datetime.fromisoformat(v.strip().replace('Z', '+00:00'))
    if t.tzinfo is None: t = t.replace(tzinfo=dt.timezone.utc)
    t = t.astimezone(TZ)
    d = t.date() - dt.timedelta(days=1) if t.hour < LATE else t.date()
    return d, t.strftime('%H:%M')


def rule(game, row, cfg):
    c = cfg.get(game)
    if c: return c['measure'], c['better']
    return ('score', 'high') if row.get('score') is not None else ('guesses', 'low')


def percentiles(plays):
    """Mid-rank percentile of each play within its game (100 = best). Failed plays sort below every solved play."""
    by = {}
    for p in plays: by.setdefault(p['game'], []).append(p)
    for ps in by.values():
        def key(p):
            if not p['solved'] or p['value'] is None: return (0, 0)
            return (1, p['value'] if p['better'] == 'high' else -p['value'])
        ks = [key(p) for p in ps]
        n = len(ps)
        for p, k in zip(ps, ks):
            below = sum(1 for o in ks if o < k); same = sum(1 for o in ks if o == k)
            p['pct'] = round(100 * (below + 0.5 * (same - 1)) / (n - 1), 1) if n > 1 else 50.0


def read(path):
    cfg, plays, skipped = config(), [], 0
    with open(path, newline='', encoding='utf-8-sig') as f:
        rd = csv.DictReader(f)
        missing = [c for c in ('game', 'logged_at') if c not in (rd.fieldnames or [])]
        if missing: sys.exit(f'{path}: no {missing} column(s); is this the daily-score export?')
        for r in rd:
            r = {k: r.get(k) for k in COLS}       # only the known columns are read
            game = (r['game'] or '').strip()
            if not game or not (r['logged_at'] or '').strip():
                skipped += 1; continue
            try: d, hm = when(r['logged_at'])
            except ValueError:
                skipped += 1; continue
            p = {'date': d.isoformat(), 'time': hm, 'game': game, 'game_id': slug(game), 'puzzle': (r['puzzle_number'] or '').strip() or None,
                 'score': number(r['score']), 'guesses': number(r['guesses']), 'seconds': number(r['duration_seconds']), 'hints': number(r['hints']),
                 'solved': 0 if (r['solved'] or '').strip().lower() in ('false', '0', 'no') else 1}
            p['measure'], p['better'] = rule(game, p, cfg)
            p['value'] = p[p['measure']]
            plays.append(p)
    percentiles(plays)
    plays.sort(key=lambda p: (p['date'], p['time'], p['game']))
    return plays, skipped


FIELDS = [('date', 'TEXT'), ('time', 'TEXT'), ('game', 'TEXT'), ('game_id', 'TEXT'), ('puzzle', 'TEXT'), ('score', 'REAL'),
          ('guesses', 'INTEGER'), ('solved', 'INTEGER'), ('seconds', 'INTEGER'), ('hints', 'INTEGER'), ('measure', 'TEXT'),
          ('better', 'TEXT'), ('value', 'REAL'), ('pct', 'REAL'), ('play', 'INTEGER')]


def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    plays, skipped = read(sys.argv[1])
    for p in plays: p['play'] = 1
    n = put_table('daily_games', [(c, t, 'public') for c, t in FIELDS], [tuple(p[c] for c, _ in FIELDS) for p in plays])
    games = sorted({p['game'] for p in plays})
    span = f'{plays[0]["date"]} → {plays[-1]["date"]}' if plays else 'no plays'
    print(f'daily games: {n} plays of {len(games)} games, {span}' + (f' ({skipped} rows skipped)' if skipped else ''))


if __name__ == '__main__':
    main()
