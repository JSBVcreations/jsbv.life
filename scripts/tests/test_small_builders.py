"""The hand-kept logs: call log, breathwork, water, smoking (sealed), watch list, scorecard, timelines, Fortnite.
Each reads only its named columns; free-text notes and people's names never reach the output."""
import datetime as dt
import json
import os
import sys
import types

import pytest

from synth import NAMES, PLACES, write_csv
from xlsx_writer import serial, write_xlsx

NOTE = 'NOTE-' + 'K9Z'                  # a marker for every column that must stay unread


# ------------------------------------------------------------------ call log (calls.json)
def test_call_log_reads_four_columns_only(sandbox):
    p = write_xlsx(sandbox.dpath('2024-11-Call-Log-Backup.xlsx'), {
        'Cover': [['About'], ['nothing here']],
        'Call-Input': [['Month', 'Day', 'HHMM', 'HrMin', 'Who', 'Who Two'],
                       [1, 5, 1153, 6, NAMES[0], NAMES[1]],
                       [1, 5, 2359, 119, NAMES[0], None],
                       [2, 29, 800, 10, NAMES[2], None],            # 2024 is a leap year: kept
                       [2, 30, 800, 10, NAMES[2], None],            # not a date: skipped
                       [3, 1, 30, 60, NAMES[3], None],
                       [None, None, None, None, NAMES[3], None]],
    })
    r, log = sandbox.spy('build_call_log.py', p)
    assert not any(n in v for v in log['decoded'] for n in NAMES), 'Who / Who Two was decoded'
    c = sandbox.read_json('meta-log/data/calls.json')
    assert c['start'] == '2024-01-01' and c['n'] == (dt.date(2024, 3, 1) - dt.date(2024, 1, 1)).days + 1
    m = {x['id']: x['v'] for x in c['metrics']}
    assert m['calls'][4] == 2 and m['minutes'][4] == 6 + 79
    assert m['calls'][59] == 1                                       # Feb 29
    tod = c['dims'][0]['v']['calls']
    assert tod['morning'][4] == 1 and tod['evening'][4] == 1 and tod['night'][60] == 1
    ln = c['dims'][1]['v']['minutes']
    assert ln['marathon'][60] == 60 and ln['marathon'][4] == 79 and ln['short'][4] == 6   # an hour counts as 'over an hour'
    assert not any(n in json.dumps(c) for n in NAMES)


def test_call_log_year_from_argument(sandbox):
    p = write_xlsx(sandbox.dpath('calls.xlsx'), {'S': [['Month', 'Day', 'HHMM', 'HrMin'], [12, 31, 1000, 5]]})
    r = sandbox.run('build_call_log.py', p, check=False)
    assert r.returncode != 0
    sandbox.run('build_call_log.py', p, '2025')
    assert sandbox.read_json('meta-log/data/calls.json')['n'] == 365


# ------------------------------------------------------------------ breathwork
def test_breath_log_skips_notes_and_other_exercises(sandbox):
    p = write_csv(sandbox.dpath('export_results.csv'), [
        ['Exercise', 'Date', 'Results', 'Note'],
        ['breathing_basics', '2025-15-01', '01:30 | 01:03 | 01:36', NOTE + ' with ' + NAMES[0]],
        ['breathing_basics', '2025-15-01', '02:00', ''],
        ['cold_shower', '2025-16-01', '03:00', NOTE],
        ['breathing_basics', '2025-31-02', '01:00', ''],             # Feb 31: skipped
        ['breathing_basics', '2025-01-03', '00:45 | 00:50 | 01:10 | 01:20 | 01:30', ''],
    ])
    sandbox.run('build_breath_log.py', p)
    b = sandbox.read_json('meta-log/data/breath.json')
    assert NOTE not in json.dumps(b) and NAMES[0] not in json.dumps(b)
    m = {x['id']: x['v'] for x in b['metrics']}
    i = 14                                                            # Jan 15 (year-DAY-month)
    assert b['start'] == '2025-01-01' and m['sessions'][i] == 2 and m['rounds'][i] == 4
    assert m['best_hold'][i] == 120 and m['avg_hold'][i] == round((90 + 63 + 96 + 120) / 4, 1)
    j = (dt.date(2025, 3, 1) - dt.date(2025, 1, 1)).days
    assert m['rounds'][j] == 5 and b['dims'][0]['v']['sessions']['long'][j] == 1
    assert sum(m['sessions']) == 3


def test_breath_log_late_night_counts_toward_the_day_before(sandbox):
    """Jack, Dec 5 2026: a session from midnight to 4:59 AM means he was up late, so it belongs to the day before."""
    p = write_csv(sandbox.dpath('export_results.csv'), [
        ['Exercise', 'Date', 'Results'],
        ['breathing_basics', '2025-15-01', '01:00'],                    # no time: stays on Jan 15
        ['breathing_basics', '2025-15-01 00:00', '01:01'],              # midnight: Jan 14
        ['breathing_basics', '2025-15-01 04:59', '01:02'],              # 4:59 AM: Jan 14
        ['breathing_basics', '2025-15-01 05:00', '01:03'],              # 5 AM: Jan 15
        ['breathing_basics', '2025-15-01 11:30 PM', '01:04'],           # 11:30 PM: Jan 15
        ['breathing_basics', '2025-16-01 2:15 AM', '01:05'],            # 12-hour clock: Jan 15
        ['breathing_basics', '2025-16-01 12:10 AM', '01:06'],           # 12:10 AM is just after midnight: Jan 15
        ['breathing_basics', '2025-01-03T03:00:00', '01:07'],           # Mar 1 3 AM: Feb 28 (month boundary)
        ['breathing_basics', '2025-01-01 01:00', '01:08'],              # Jan 1 1 AM: Dec 31 2024 (year boundary)
        ['breathing_basics', '2025-20-01T07:30:00Z', '01:09'],          # 7:30 UTC = 2:30 AM in New York: Jan 19
        ['breathing_basics', '2025-20-01T10:30:00+00:00', '01:10'],     # 10:30 UTC = 5:30 AM in New York: Jan 20
        ['breathing_basics', '2025-21-01 25:00', '01:11'],              # unreadable time: skipped, never guessed
    ])
    r = sandbox.run('build_breath_log.py', p)
    b = sandbox.read_json('meta-log/data/breath.json')
    m = {x['id']: x['v'] for x in b['metrics']}
    assert b['start'] == '2024-01-01'                                 # the Jan 1 1 AM session reaches back into 2024
    day = lambda y, mo, d: (dt.date(y, mo, d) - dt.date(2024, 1, 1)).days
    best = {day(2024, 12, 31): 68, day(2025, 1, 14): 62, day(2025, 1, 15): 66,     # longest hold = which rows landed there
            day(2025, 2, 28): 67, day(2025, 1, 19): 69, day(2025, 1, 20): 70}
    assert {i: v for i, v in enumerate(m['best_hold']) if v is not None} == best
    assert m['sessions'][day(2025, 1, 15)] == 5 and m['sessions'][day(2025, 1, 14)] == 2
    assert m['minutes'][day(2025, 1, 15)] == round((60 + 63 + 64 + 65 + 66) / 60, 1)
    assert sum(m['sessions']) == 11
    assert '7 late-night moved' in r.stdout


def test_breath_log_time_column(sandbox):
    p = write_csv(sandbox.dpath('export_results.csv'), [
        ['Exercise', 'Date', 'Time', 'Results'],
        ['breathing_basics', '2025-15-01', '03:40', '01:30'],           # Jan 14
        ['breathing_basics', '2025-15-01', '21:00', '01:30'],           # Jan 15
        ['breathing_basics', '2025-15-01', '', '01:30'],                # no time: Jan 15
    ])
    sandbox.run('build_breath_log.py', p)
    m = {x['id']: x['v'] for x in sandbox.read_json('meta-log/data/breath.json')['metrics']}
    assert m['sessions'][13] == 1 and m['sessions'][14] == 2


def test_breath_log_missing_column(sandbox):
    p = write_csv(sandbox.dpath('x.csv'), [['Exercise', 'Date'], ['breathing_basics', '2025-01-01']])
    r = sandbox.run('build_breath_log.py', p, check=False)
    assert r.returncode != 0 and 'missing column' in r.stderr


# ------------------------------------------------------------------ water
def test_water_merges_logs_and_never_reads_notes(sandbox):
    a = write_csv(sandbox.dpath('2025-09-Water-Log.csv'), [
        ['date', 'time', 'fill_ml', 'note'], ['2025-09-01', '07:30', '500', NOTE], ['2025-09-01', '1305', '750', ''],
        ['2025-09-01', '23:59', '0', 'logged, nothing drunk'], ['2025-09-03', '25:00', '500', 'bad time'], ['bad', '07:00', '1', '']])
    b = write_csv(sandbox.dpath('2025-10-Water-Log.csv'), [
        ['date', 'time', 'fill_ml', 'note'], ['2025-09-01', '07:30', '500', 'duplicate of the other file'], ['2025-09-03', '0:05', '250', '']])
    sandbox.run('build_water_log.py', a, b)
    w = sandbox.read_json('meta-log/data/water.json')
    assert NOTE not in json.dumps(w)
    m = {x['id']: x['v'] for x in w['metrics']}
    assert w['start'] == '2025-09-01' and w['n'] == 3
    assert m['liters'] == [1.25, 0, 0.25] and m['fills'] == [2, 0, 1]
    tod = w['dims'][0]['v']['liters']
    assert tod['morning'][0] == 0.5 and tod['afternoon'][0] == 0.75 and tod['night'][2] == 0.25


# ------------------------------------------------------------------ smoking (sealed dataset)
def test_smoking_reads_five_columns_and_writes_only_to_private(sandbox):
    p = write_xlsx(sandbox.dpath('2026-fall-smoking.xlsx'), {
        'Log': [['Year', 'Month', 'Day', 'Time (hhmm)', 'Type', 'Pouch / Pack', 'Note'],
                [2026, 10, 9, 730, 'Cigarette', 'Pack A ' + NOTE, NOTE + ' with ' + NAMES[1]],
                [2026, 10, 9, '16:20', 'spliff', None, NOTE],
                [2026, 10, 10, 2330, 'Edible', None, None],
                [2026, 10, 10, None, 'Pen', None, None],
                [2026, 10, None, None, None, None, None],            # month filled down ahead
                [2026, 10, 11, 900, 'Cigar', None, NOTE]],           # unknown kind: skipped
        'Summary': [['Total ' + NOTE]],
    })
    r, log = sandbox.spy('build_smoking_log.py', p)
    assert not any(NOTE in v for v in log['decoded']), [v for v in log['decoded'] if NOTE in v]
    assert not os.path.exists(sandbox.path('meta-log/data/smoking.json'))
    s = sandbox.read_json('meta-log/data/private/smoking.json')
    m = {x['id']: x['v'] for x in s['metrics']}
    assert s['start'] == '2026-10-09' and m['total'] == [2, 2] and m['cigarettes'] == [1, 0] and m['edibles'] == [0, 1]
    assert m['first_h'] == [7.5, 23.5]
    assert '1 row skipped' in r.stdout
    assert sandbox.check_public()[0] == 0


def test_smoking_older_layout(sandbox):
    p = write_xlsx(sandbox.dpath('old-smoking.xlsx'), {'Log': [['Date', 'Time', 'Type', 'Note'],
                                                               ['2026-10-09', '7:15 PM', 'Joint', NOTE], [serial(dt.date(2026, 10, 9)), '12:30 am', 'Pinner', None]]})
    sandbox.run('build_smoking_log.py', p)
    s = sandbox.read_json('meta-log/data/private/smoking.json')
    m = {x['id']: x['v'] for x in s['metrics']}
    assert m['joints'] == [1] and m['pinners'] == [1] and m['first_h'] == [0.5]


def test_smoking_empty_log_writes_nothing(sandbox):
    p = write_xlsx(sandbox.dpath('empty-smoking.xlsx'), {'Log': [['Year', 'Month', 'Day', 'Time (hhmm)', 'Type']]})
    r = sandbox.run('build_smoking_log.py', p)
    assert 'nothing written' in r.stdout and not os.path.exists(sandbox.path('meta-log/data/private/smoking.json'))


def test_smoking_time_parsers():
    import build_smoking_log as S
    assert S.hhmm_hour(1620) == 16 + 20 / 60 and S.hhmm_hour(825) == 8 + 25 / 60 and S.hhmm_hour('0730') == 7.5
    assert S.hhmm_hour(1675) is None or S.hhmm_hour(1675) != 16 + 75 / 60
    assert S.as_hour('12:15 AM') == 0.25 and S.as_hour('12:15 PM') == 12.25 and S.as_hour(0.75) == 18
    assert S.as_date('10/9/26') == dt.date(2026, 10, 9) and S.as_date('2026-10-09') == dt.date(2026, 10, 9) and S.as_date('soon') is None


# ------------------------------------------------------------------ watch list
def watch_book(path, titles_extra=()):
    d = lambda m, dd: serial(dt.date(2026, m, dd))
    return write_xlsx(path, {
        'Movie Log': [['Watch Date', 'Title', 'Minutes Watched', 'Primary Genre', 'Platform', 'Where / With', 'Notes', 'Rewatch', 'In Theaters', 'Portion', 'Speed'],
                      [d(1, 3), 'The Glass Orchard', 112.0, 'Drama', 'Cinema', 'with ' + NAMES[0], NOTE, 'N', 'Y', 1.0, 1.0],
                      [d(1, 9), 'The Glass Orchard', 56.0, 'Drama', 'Home', 'with ' + NAMES[1], NOTE, 'Y', 'N', 0.5, 1.0],
                      [d(2, 1), 'Unlisted Picture', None, None, None, NAMES[2], None, None, None, None, None],
                      [None, None, None, None, None, None, None, None, None, None, None]],
        'TV Log': [['Watch Date', 'Show', 'Episode Count', 'Minutes Watched', 'Primary Genre', 'Platform', 'Where / With', 'Review', 'Portion', 'Speed'],
                   [d(1, 4), 'Harbour Lights', 3.0, 135.0, 'Mystery', None, 'with ' + NAMES[3], NOTE, None, None]],
        'Titles': [['Title', 'Type', 'My Rating', 'Tier', 'Year', 'Runtime (min)', 'Genre', 'Director', 'IMDb Rating', 'Poster URL', 'IMDb ID', 'Themes / Notes'],
                   ['The Glass Orchard', 'Movie', 8.0, 'A', 1999.0, 112.0, 'Drama, Mystery', 'R. Vance', 7.4, 'https://example.test/p.jpg', 'tt0000001', NOTE],
                   ['Harbour Lights', 'TV Series', None, None, 2020.0, 45.0, 'Mystery', None, None, 'http://insecure.test/p.jpg', 'not-an-id', None],
                   ['Never Watched', 'Movie', 5.0, 'C', 2001.0, 90.0, None, None, None, None, None, None]] + list(titles_extra),
        'Friends': [['Name'], [NAMES[0]]],
    })


def test_watch_log_never_reads_who_or_notes(sandbox):
    p = watch_book(sandbox.dpath('2026-Watch-List.xlsx'))
    r, log = sandbox.spy('build_watch_log.py', p)
    bad = [v for v in log['decoded'] if NOTE in v or any(n in v for n in NAMES)]
    assert not bad, bad
    out = sandbox.read_text('meta-log/data/watch.json') + sandbox.read_text('meta-log/data/watch-titles.json')
    assert NOTE not in out and not any(n in out for n in NAMES)
    assert sandbox.check_public()[0] == 0


def test_watch_day_totals_and_titles(sandbox):
    sandbox.run('build_watch_log.py', watch_book(sandbox.dpath('2026-Watch-List.xlsx')))
    w = sandbox.read_json('meta-log/data/watch.json')
    m = {x['id']: x['v'] for x in w['metrics']}
    assert w['start'] == '2026-01-01' and m['minutes'][2] == 112 and m['movies'][2] == 1 and m['episodes'][3] == 3
    plat = next(d for d in w['dims'] if d['id'] == 'platform')
    assert [c['name'] for c in plat['cats']] == ['Cinema', 'Home']
    T = {t['t']: t for t in sandbox.read_json('meta-log/data/watch-titles.json')['titles']}
    assert set(T) == {'The Glass Orchard', 'Harbour Lights'}                     # never-watched titles stay off; no runtime = no tile without OMDb
    g = T['The Glass Orchard']
    assert g['sit'] == 2 and g['min'] == 168 and g['rewatch'] and g['theater'] and g['id'] == 'tt0000001' and g['days'] == [0, 6]
    h = T['Harbour Lights']
    assert h['type'] == 'tv' and 'poster' not in h and 'id' not in h and h['n'] == 3


def test_watch_fills_minutes_from_the_omdb_cache(sandbox):
    with open(sandbox.dpath('omdb-cache.json'), 'w') as f:
        json.dump({'x': {'status': 'ok', 'title': 'Unlisted Picture', 'runtime': 100, 'genre': ['Horror'], 'imdb': 'tt0000002',
                         'poster': 'https://example.test/u.jpg', 'omdb_year': '2010', 'type': 'movie'}}, f)
    r = sandbox.run('build_watch_log.py', watch_book(sandbox.dpath('2026-Watch-List.xlsx')))
    assert 'filled from the OMDb runtime' in r.stdout
    T = {t['t']: t for t in sandbox.read_json('meta-log/data/watch-titles.json')['titles']}
    assert T['Unlisted Picture']['min'] == 100 and T['Unlisted Picture']['year'] == 2010


def test_watch_missing_sheet_exits(sandbox):
    p = write_xlsx(sandbox.dpath('w.xlsx'), {'Movie Log': [['Watch Date']]})
    r = sandbox.run('build_watch_log.py', p, check=False)
    assert r.returncode != 0 and 'not found' in r.stderr


# ------------------------------------------------------------------ scorecard
def test_scorecard_copies_scores_and_notes_but_no_people(sandbox):
    fields = ['title', 'year', 'type', 'genre', 'scores', 'story', 'movie', 'critical', 'personal', 'final', 'stars', 'imdb',
              'verdict', 'notes', 'custom', 'guys', 'items', 'propaganda', 'propaganda_by', 'with', 'watched_with', 'who']
    row = ['The Glass Orchard', 1999, 'Movie', 'Drama', {'plot': 8, 'vibes': 9, 'bogus': 3, 'acting': 'x'}, 8, 7, 6, 9, 7.6, 4, None,
           'Worth it', {'plot': ' Tight. ', 'g:craft': 'ok', 'secret_field': NOTE}, [{'name': ' Score ', 'v': 3, 'note': ''}, {'name': ''}],
           [{'name': 'Lead actor', 'note': 'great'}], [{'k': 'plot', 'name': 'Plot', 'quad': 'Story', 'v': 8, 'desc': 'Tight'}], 2, ' a studio ',
           NAMES[0], NAMES[1], NAMES[2]]
    unscored = ['Not Scored', 2000, 'Movie', None, {}, None, None, None, None, None, None, None, None, None, None, None, None, None, None, None, None, None]
    with open(sandbox.dpath('scorecard.json'), 'w') as f:
        json.dump({'source': 'test', 'fields': ','.join(fields), 'rows': [row, unscored]}, f)
    sandbox.write_json('meta-log/data/watch-titles.json', {'titles': [{'t': 'The Glass Orchard (1999)', 'type': 'movie', 'id': 'tt0000001'}]})
    sandbox.run('build_scorecard.py')
    out = sandbox.read_text('meta-log/data/watch-scores.json')
    assert not any(n in out for n in NAMES) and NOTE not in out
    s = json.loads(out)
    (t,) = s['titles']
    assert t['s'] == {'plot': 8, 'vibes': 9} and t['notes'] == {'plot': 'Tight.', 'g:craft': 'ok'}
    assert t['id'] == 'tt0000001' and t['prop_by'] == 'a studio' and t['custom'] == [{'name': 'Score', 'v': 3, 'note': ''}]
    assert t['items'] == [[0, 8, 0]] and s['rows'] == [['plot', 'Plot', 'Story', 'Story']] and s['descs'] == ['Tight']


def test_scorecard_missing_export(sandbox):
    r = sandbox.run('build_scorecard.py', check=False)
    assert r.returncode != 0 and 'no scorecard export' in r.stderr


# ------------------------------------------------------------------ timelines
TL_COLS = ['Date 1', 'Date 2', 'Jack Location', 'Status', 'Other Location', 'Travel notes', 'Notes']


def timeline_setup(sandbox, rows):
    sandbox.write_json('scripts/config/places.json', {'places': {'Fernhollow, ZZ': [10.0, 20.0], 'Quillmouth, ZZ': [11.0, 21.0],
                                                                 'Tidewell, ZZ': [12.0, 22.0], 'Ashgrove, ZZ': [13.0, 23.0]}})
    return write_xlsx(sandbox.dpath('Timeline-Emily-Relationship.xlsx'), {'Timeline': [['Relationship timeline'], TL_COLS] + rows})


def test_timeline_reads_only_configured_columns(sandbox):
    d = lambda m, dd: serial(dt.date(2020, m, dd))
    timeline_setup(sandbox, [
        [d(1, 1), d(2, 1), PLACES[0], 'Apart', 'Elsewhere ' + NOTE, NOTE, NOTE],          # leading Apart rows are trimmed
        [d(2, 1), d(3, 1), PLACES[0], 'Together', 'Elsewhere ' + NOTE, NOTE, NOTE],
        [d(3, 1), d(3, 20), PLACES[1], 'Apart', NOTE, None, None],
        [d(3, 20), d(4, 2), 'Nowhere, ZZ', 'Together', None, None, None],
        [d(4, 2), d(4, 2), PLACES[0], 'Unknown status', None, None, None],
    ])
    r, log = sandbox.spy('build_timelines.py')
    assert not any(NOTE in v for v in log['decoded'])
    assert 'no coordinates for' in r.stdout
    T = sandbox.read_json('meta-log/data/timelines.json')['timelines'][0]
    assert NOTE not in json.dumps(T)
    assert [(s['a'], s['b'], s['s']) for s in T['segments']] == [
        ('2020-02-01', '2020-02-29', 'together'), ('2020-03-01', '2020-03-19', 'apart'), ('2020-03-20', '2020-04-02', 'together')]
    assert T['start'] == '2020-02-01' and T['end'] == '2020-04-02' and set(T['places']) == set(PLACES)
    assert T['music'] is None                                                            # no STEP//SONG data in the sandbox


def test_timeline_missing_workbook_keeps_last_good_entry(sandbox):
    sandbox.write_json('meta-log/data/timelines.json', {'timelines': [{'id': 'emily', 'segments': [{'a': '2020-01-01'}], 'start': '2020-01-01',
                                                                       'end': '2020-01-02', 'end_event': None}]})
    sandbox.run('build_timelines.py')
    assert sandbox.read_json('meta-log/data/timelines.json')['timelines'][0]['segments'] == [{'a': '2020-01-01'}]


def test_timeline_with_no_rows_yet_keeps_last_good_entry(sandbox):
    """A new or emptied workbook (header only) must not crash the update; the last good timeline stays."""
    sandbox.write_json('meta-log/data/timelines.json', {'timelines': [{'id': 'emily', 'segments': [{'a': '2020-01-01'}], 'start': '2020-01-01',
                                                                       'end': '2020-01-02', 'end_event': None}]})
    timeline_setup(sandbox, [[None, None, None, None, None, None, None]])
    sandbox.run('build_timelines.py')
    assert sandbox.read_json('meta-log/data/timelines.json')['timelines'][0]['segments'] == [{'a': '2020-01-01'}]


# ------------------------------------------------------------------ Fortnite (Epic export PDF + calendar workbook)
EPIC_TEXT = '\n'.join([
    'Account', 'Email: ' + '@'.join(['player', 'example.test']), 'IP: ' + '.'.join(['203', '0', '113', '9']), 'Display name: SomeoneElse',
    'Fortnite Profile', 'Version season28-cl', 'Past Seasons',
    'Season 27', 'Wins: 3', 'seasonXp: 1200', 'seasonLevel: 55', 'bookLevel: 40', 'purchasedVIP: true',
    'Season 28', 'Wins: undefined', 'seasonXp: 10', 'seasonLevel: 2', 'bookLevel: undefined', 'purchasedVIP: false',
    'Items', 'Card ending 4242 purchase', '',
])


@pytest.fixture
def fortnite(monkeypatch, tmp_path):
    pypdf = types.ModuleType('pypdf')
    pypdf.PdfReader = lambda path: types.SimpleNamespace(pages=[types.SimpleNamespace(extract_text=lambda: EPIC_TEXT)])
    rows = [('Chapter', 'Season', 'Season Name', 'Start Date', 'End Date', 'Season Theme', 'Notes', 'Group Chat Iteration'),
            ('Chapter 4', 'Season OG', 'OG', dt.datetime(2023, 11, 3), dt.datetime(2023, 12, 2), 'Classic,', NOTE, NAMES[0]),
            ('Chapter 5', 'Season 1', 'Underground', dt.datetime(2023, 12, 3), dt.datetime(2024, 3, 7), 'Heist', NOTE, NAMES[1]),
            ('Chapter 9', 'Season 9', 'Unknown', dt.datetime(2030, 1, 1), None, '', NOTE, None)]
    table = types.SimpleNamespace(rows=lambda values_only=True: rows)
    np = types.ModuleType('numbers_parser')
    np.Document = lambda path: types.SimpleNamespace(sheets=[types.SimpleNamespace(tables=[table])])
    monkeypatch.setitem(sys.modules, 'pypdf', pypdf)
    monkeypatch.setitem(sys.modules, 'numbers_parser', np)
    import build_fortnite as F
    monkeypatch.setattr(F, 'OUT', str(tmp_path / 'fortnite.json'))
    return F


def test_fortnite_reads_only_past_seasons(fortnite):
    stats, current = fortnite.read_pdf('x.pdf')
    assert current == 28
    assert stats == {27: {'level': 55, 'wins': 3, 'xp': 1200, 'bp_level': 40, 'paid': True},
                     28: {'level': 2, 'wins': 0, 'xp': 10, 'bp_level': None, 'paid': False}}


def test_fortnite_output_has_no_account_details_or_friends(fortnite, monkeypatch):
    monkeypatch.setattr(sys, 'argv', ['build_fortnite.py', 'x.pdf', 'cal.numbers'])
    fortnite.main()
    out = open(fortnite.OUT).read()
    for bad in ('player', '203.0', 'SomeoneElse', '4242', NOTE, NAMES[0], NAMES[1]):
        assert bad not in out, bad
    S = {s['n']: s for s in json.loads(out)['seasons']}
    assert S[27]['theme'] == 'Classic' and S[27]['level'] == 55 and S[28]['current']
    assert 41 in S and S[41]['from'] == 'public'                       # supplement seasons from 39 on are always listed


def test_fortnite_calendar_must_be_numbers(fortnite):
    with pytest.raises(SystemExit):
        fortnite.read_calendar('cal.xlsx')
