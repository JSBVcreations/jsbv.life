"""build_fitness.py (IRON//LOG): the Money sheet is never opened, Sleep.Habits habit columns are never decoded, body and
diet numbers are sealed (fitness_body in the git-ignored private folder), notes stay in the private database only."""
import datetime as dt
import json
import os
import sqlite3

import pytest

from synth import NAMES
from xlsx_writer import serial, write_xlsx

SECRET = 'SEALED-' + 'X7Q'          # stands out anywhere it lands
WEIGHT, WAIST = 181.25, 33.5


def t(h, m=0):
    return (h * 60 + m) / 1440


def workbooks(data, whiteboard=True):
    d = lambda y, m, dd: serial(dt.date(y, m, dd))
    write_xlsx(os.path.join(data, 'MetaData.dot.xlsx'), {
        'Comprehensive Workout Data': [
            ['Session', 'Date', 'Exercise', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'Total', 'Session total', 'x', 'Comment ' + SECRET],
            [1, d(2017, 3, 1), 'Squat', 5, 5, 5, None, None, None, 2025, 3000, None, SECRET],
            [None, None, None, 135, 135, 135],
            [None, None, 'Bench', 5, 5, None, None, None, None, 950],
            [None, None, None, 95, 95],
            [2, d(2017, 3, 8), 'squats', 5, 5, 5, None, None, None, 2175, 2175],
            [None, None, None, 145, 145, 145],
        ],
        'Lift Data - 1000lb': [['Date', 'Bench', 'OHP', 'Squat', 'Deadlift', 'Club'],
                               [d(2017, 2, 20), 100, 70, 150, 200, 520], [d(2017, 3, 20), 105, 75, 160, 215, 555]],
        'Zimmerman Fitness Challenge': [['Date', 'Exercise', 'a', 'b'],
                                       [d(2019, 3, 11), 'Pushups', 20, 15],
                                       [None, None, None, None],
                                       [None, 'Run', 1.5],
                                       [None, None, (12 * 60 + 30) / 1440 * 24 / 24]],
        'Run Dec-March': [[d(2015, 12, 6)], ['Goal', 2, 2, 2, 2, 2, 2, 2], ['Run 1', 2.1, None, 'Swim', 3.0],
                          ['Time', t(0, 21), None, t(0, 30), t(0, 33)], ['Pace', 1, 1, 1, 1]],
        'Bodyweight Tracking': [['Date', 'Weight', 'Waist', 'BF'], [d(2017, 3, 1), WEIGHT, WAIST, 0.155]],
        'Bodyweight Lifts': [['x'], ['x'], ['Date', 'Miles', 'Time', None, 'Date', 'Chin', 'Pull', 'Wide', None, 'Date', 'W', 'M', 'C', 'D', 'S', 'O', 'H', 'Dips'],
                             [d(2017, 11, 1), 1.1, t(0, 11), None, d(2017, 11, 2), 8, 6, 4, None, d(2017, 11, 3), 20, 15, 10, 8, 5, 1, 0, 12, None, t(0, 9)]],
        'Macros': [['Date', 'Water', 'Calories', 'Fat', 'Carbs', 'Protein', 'Surplus', 'AM', 'PM', 'Avg'],
                   [d(2017, 3, 2), 90, 2777, 80, 300, 190, 200, 180, 182, 181]],
        'Sleep.Habits': [['Date', 'Wake', 'Bed', 'Hours', 'Meditation', 'Reading', 'Piano'],
                         [d(2017, 3, 2), t(7), t(23), 8, 'Meditated ' + SECRET, 'Read ' + SECRET, SECRET + ' piano'],
                         [d(2017, 3, 3), t(6, 30), t(22, 45), '7.5', SECRET, SECRET, SECRET]],
        'Money': [['Item', 'Amount'], ['Rent ' + SECRET, 1234.56]],
    })
    write_xlsx(os.path.join(data, 'The Journey of 1000lbs Program.xlsx'), {
        'Sheet1': [['Journey'], ['Week', 'Date'],
                   ['Week 1', d(2017, 1, 15), 5, 185, 5, 135, 5, 225, 5, 95, 640, None, d(2017, 1, 15), 179.5, 33, 0.16]],
        'Copy of Sheet1': [['ignored ' + SECRET]],
    })
    log = [['Date', 'Session', 'Key', 'Start', 'End', 'Duration', 'Phase', 'Exercise', None, 'Group', 'Muscle']]
    row = {1: d(2024, 11, 5), 2: 1, 3: 'A', 4: t(17), 5: t(18), 6: t(1), 7: 'Main', 8: 'Deadlift', 10: 'Pull', 11: 'Back',
           13: 5, 14: 5, 23: 225, 24: 235, 43: 235, 52: 'felt off, call ' + NAMES[2] + ' ' + SECRET}
    row2 = dict(row); row2.update({8: 'Lat Pulldown', 13: 10, 14: 10, 23: 100, 24: 110, 52: None})
    write_xlsx(os.path.join(data, 'Training_.xlsx'), {
        'Logbook': [log[0], row, row2],
        'Summary Sheet': [['Date', 'Minutes', 'Volume', 'Squat', 'Bench', 'Deadlift'], [d(2024, 11, 5), t(1), 3500, None, None, 235]],
        'ExerciseTags': [['Name', 'x', 'Group', 'Muscle'], ['Lat Pulldown', None, 'Pull', 'Back']],
    })
    if whiteboard:
        with open(os.path.join(data, 'Whiteboard-Workout-Log-2025.json'), 'w') as f:
            json.dump({'log': [['2025-03-10', 'Bench', 1, 8, 135, 'Main', 'Whiteboard note ' + SECRET],
                               ['2025-03-10', 'Bench', 2, 8, 145, 'Main', None],
                               ['2025-03-10', 'Pull ups', 1, 10, None, 'Accessory', None]],
                       'sessions': [['2025-03-10', '6:15 – 7:20 PM', 'Push', NAMES[3], 61, 'meds ' + SECRET]]}, f)


@pytest.fixture
def built(sandbox):
    workbooks(sandbox.data)
    r, log = sandbox.spy('build_fitness.py')
    return sandbox, r, log


def test_money_sheet_is_never_opened(built):
    sb, r, log = built
    from lib.xlsx import Book
    parts = Book(sb.dpath('MetaData.dot.xlsx')).parts
    opened = [p for wb, p in log['zip_parts'] if wb == 'MetaData.dot.xlsx']
    assert parts['Money'] not in opened
    assert parts['Sleep.Habits'] in opened                     # the test would be empty if nothing were read
    assert not any('Rent' in v for v in log['decoded'])


def test_habit_columns_and_journey_copy_are_never_decoded(built):
    sb, r, log = built
    leaked = [v for v in log['decoded'] if SECRET in v]
    # the 2024 logbook's notes are read on purpose (private database only); nothing else holding the marker may be decoded
    assert leaked == ['felt off, call ' + NAMES[2] + ' ' + SECRET], leaked


def test_raw_cell_table_holds_only_cells_that_were_read(built):
    sb, r, log = built
    db = sqlite3.connect(sb.path('meta-log/data/private/fitness.sqlite'))
    sheets = {s for (s,) in db.execute('SELECT DISTINCT sheet FROM raw_cell')}
    assert 'Money' not in sheets and 'Copy of Sheet1' not in sheets
    assert db.execute("SELECT MAX(col) FROM raw_cell WHERE sheet = 'Sleep.Habits'").fetchone()[0] == 4
    assert db.execute("SELECT MAX(col) FROM raw_cell WHERE sheet = 'Comprehensive Workout Data'").fetchone()[0] <= 12


def test_public_json_has_numbers_only(built):
    sb, r, log = built
    txt = sb.read_text('fitness/data/fitness.json')
    pub = json.loads(txt)
    assert SECRET not in txt and NAMES[2] not in txt and NAMES[3] not in txt
    for v in (str(WEIGHT), str(WAIST), '2777', '179.5', 'felt off', 'meds'):
        assert v not in txt, v
    assert {s['s'] for s in pub['sessions']} >= {'comprehensive', 'zimmerman', 'training2024', 'whiteboard2025'}
    assert 'body' not in txt.lower().replace('bodyweight', '').replace('body weight, body fat', '')


def test_body_and_diet_are_sealed_not_published(built):
    sb, r, log = built
    body = sb.read_json('meta-log/data/private/fitness_body.json')
    assert body['id'] == 'fitness_body'
    m = {x['id']: x['v'] for x in body['metrics']}
    i = (dt.date(2017, 3, 1) - dt.date.fromisoformat(body['start'])).days
    assert m['weight_lbs'][i] == WEIGHT and m['body_fat_pct'][i] == 15.5
    assert 'sleep_h' in m and 'calories' in m
    sb.git('add', '-A')
    assert 'meta-log/data/private' not in sb.git('ls-files').stdout          # git-ignored: never committed
    code, out = sb.check_public()
    assert code == 0, out
    assert str(WEIGHT) not in sb.public_text()


def test_notes_and_people_only_in_the_private_db(built):
    sb, r, log = built
    db = sqlite3.connect(sb.path('meta-log/data/private/fitness.sqlite'))
    assert db.execute('SELECT notes FROM src_training2024 WHERE notes IS NOT NULL').fetchone()[0].startswith('felt off')
    assert db.execute('SELECT with_whom FROM src_whiteboard2025_sessions').fetchone()[0] == NAMES[3]


def test_sets_tally_and_prs(built):
    sb, r, log = built
    pub = sb.read_json('fitness/data/fitness.json')
    ex = {v['name']: k for k, v in pub['ex'].items()}
    assert 'Squat' in ex and 'squats' not in ex                              # synonyms join
    sq = [s for s in pub['sessions'] if s['s'] == 'comprehensive']
    assert sq[0]['x'][0] == [ex['Squat'], [5, 5, 5], [135, 135, 135]]
    tally = {d: (v, c) for d, v, c in pub['tally']}
    assert tally['2017-03-01'][0] == 5 * 135 * 3 + 5 * 95 * 2
    assert tally['2017-03-08'][1] == tally['2017-03-01'][1] + 5 * 145 * 3
    prs = [p for p in pub['pr'] if p[2] == ex['Squat']]
    assert [p[3] for p in prs] == sorted(p[3] for p in prs)                  # each PR beats the one before
    assert prs[0][5] is None and all(p[5] is not None for p in prs[1:])
    wb = next(s for s in pub['sessions'] if s['s'] == 'whiteboard2025')
    assert wb['min'] == 65


def test_cardio_and_bodyweight(built):
    sb, r, log = built
    pub = sb.read_json('fitness/data/fitness.json')
    runs = {(x[0], x[2]): x for x in pub['runs']}
    assert runs[('2015-12-06', 'run')][3] == 2.1 and runs[('2015-12-06', 'run')][4] == 21
    assert ('2015-12-08', 'swim') in runs
    assert ('2017-11-01', 'run') in runs
    assert ['2017-11-02', 'pullups', 'Chin-ups', 8] in pub['bw']


def test_lifting_day_dataset_rest_days_and_gaps(built):
    sb, r, log = built
    L = sb.read_json('meta-log/data/lifting.json')
    s = dt.date.fromisoformat(L['start'])
    v = {m['id']: m['v'] for m in L['metrics']}
    at = lambda iso: (dt.date.fromisoformat(iso) - s).days
    assert v['sessions'][at('2017-03-01')] == 1
    assert v['sessions'][at('2017-03-04')] == 0                               # within a week of a workout: a rest day
    assert v['sessions'][at('2018-06-01')] is None                            # months with no log: blank, not zero
    assert 'lift1000' not in json.dumps(L)


def test_works_without_the_optional_sheets_json(sandbox):
    workbooks(sandbox.data, whiteboard=False)
    sandbox.run('build_fitness.py')
    pub = sandbox.read_json('fitness/data/fitness.json')
    assert 'whiteboard2025' not in {s['s'] for s in pub['sessions']}


def test_missing_workbook_exits(sandbox):
    workbooks(sandbox.data)
    os.remove(sandbox.dpath('Training_.xlsx'))
    r = sandbox.run('build_fitness.py', check=False)
    assert r.returncode != 0 and 'training' in r.stderr


def test_copies_and_lockfiles_are_not_picked(sandbox):
    workbooks(sandbox.data)
    os.rename(sandbox.dpath('MetaData.dot.xlsx'), sandbox.dpath('MetaData.dot copy.xlsx'))
    r = sandbox.run('build_fitness.py', check=False)
    assert r.returncode != 0 and 'metadata' in r.stderr
