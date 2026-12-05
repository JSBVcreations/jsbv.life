"""build_daily_games.py -> store (SQL-first) -> export_public.py: the day is local time with the before-5-AM rule,
percentiles run best = 100 within each game (lower-is-better games and failed plays included), and only the known
export columns are read. All rows below are invented."""
import csv
import sqlite3

import pytest

HEAD = ['game', 'puzzle_number', 'score', 'guesses', 'solved', 'duration_seconds', 'hints', 'logged_at', 'extra_note']
ROWS = [
    # Map Tap: higher is better
    ['Map Tap', '1', '800.00', '', 'true', '', '', '2026-11-01T14:00:00.000Z', 'note one'],
    ['Map Tap', '2', '900.00', '', 'true', '', '', '2026-11-02T14:00:00.000Z', ''],
    ['Map Tap', '3', '700.00', '', 'true', '', '', '2026-11-03T14:00:00.000Z', ''],
    # Wordle: fewer guesses is better, a failed play is the worst
    ['Wordle', '10', '', '3', 'true', '', '', '2026-11-01T15:00:00.000Z', ''],
    ['Wordle', '11', '', '', 'false', '', '', '2026-11-02T15:00:00.000Z', ''],
    ['Wordle', '12', '', '5', 'true', '', '', '2026-11-03T15:00:00.000Z', ''],
    # Fermi: lower score is better (config)
    ['Fermi', '20', '2.50', '', 'true', '', '', '2026-11-01T16:00:00.000Z', ''],
    ['Fermi', '21', '9.00', '', 'true', '', '', '2026-11-02T16:00:00.000Z', ''],
    # 03:58 UTC on Nov 4 = 10:58 PM Nov 3 in New York; 07:30 UTC Nov 5 = 2:30 AM Nov 5 -> counts toward Nov 4
    ['Fermi', '22', '5.00', '', 'true', '', '', '2026-11-04T03:58:00.000Z', ''],
    ['Fermi', '23', '4.00', '', 'true', '', '', '2026-11-05T07:30:00.000Z', ''],
    # a game the config doesn't know: scored by score, higher is better
    ['Brand New', '1', '10', '', 'true', '', '', '2026-11-03T17:00:00.000Z', ''],
    ['', '1', '10', '', 'true', '', '', '2026-11-03T17:00:00.000Z', ''],          # no game: skipped
]


@pytest.fixture
def built(sandbox):
    p = sandbox.dpath('2026-11-05-daily-score.csv')
    with open(p, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f); w.writerow(HEAD); w.writerows(ROWS)
    r, log = sandbox.spy('build_daily_games.py', p)
    sandbox.run('export_public.py', 'games')
    db = sqlite3.connect(sandbox.env['JSBV_STORE']); db.row_factory = sqlite3.Row
    rows = [dict(x) for x in db.execute('SELECT * FROM src_daily_games')]
    return sandbox, r, rows


def by(rows, game, puzzle):
    return next(x for x in rows if x['game'] == game and x['puzzle'] == puzzle)


def test_counts_and_skips(built):
    sb, r, rows = built
    assert len(rows) == 11 and '1 rows skipped' in r.stdout


def test_local_day_and_late_night_rule(built):
    _, _, rows = built
    assert by(rows, 'Fermi', '22')['date'] == '2026-11-03' and by(rows, 'Fermi', '22')['time'] == '22:58'
    assert by(rows, 'Fermi', '23')['date'] == '2026-11-04'


def test_percentiles_run_best_high(built):
    _, _, rows = built
    assert [by(rows, 'Map Tap', p)['pct'] for p in '123'] == [50.0, 100.0, 0.0]
    assert by(rows, 'Wordle', '10')['pct'] == 100.0 and by(rows, 'Wordle', '11')['pct'] == 0.0 and by(rows, 'Wordle', '12')['pct'] == 50.0
    f = {p: by(rows, 'Fermi', p)['pct'] for p in ('20', '21', '22', '23')}
    assert f['20'] == 100.0 and f['21'] == 0.0 and f['23'] > f['22']
    assert by(rows, 'Brand New', '1')['better'] == 'high' and by(rows, 'Brand New', '1')['pct'] == 50.0


def test_every_column_public_and_unknown_columns_unread(built):
    sb, _, rows = built
    db = sqlite3.connect(sb.env['JSBV_STORE'])
    tags = dict(db.execute('SELECT "column", privacy FROM src_columns WHERE "table" = \'src_daily_games\''))
    assert tags and set(tags.values()) == {'public'}
    assert 'extra_note' not in tags
    assert 'note one' not in sb.read_text('games/data/daily.json') + sb.read_text('meta-log/data/games.json')


def test_day_export(built):
    sb, _, _ = built
    g = sb.read_json('meta-log/data/games.json')
    assert g['id'] == 'games' and g['start'] == '2026-11-01' and g['n'] == 4
    m = {x['id']: x['v'] for x in g['metrics']}
    assert m['played'] == [3, 3, 4, 1]
    assert m['score'][0] == round((50 + 100 + 100) / 3, 1)
    d = sb.read_json('games/data/daily.json')
    assert d['n'] == 11 and 'pct' in d['cols']
