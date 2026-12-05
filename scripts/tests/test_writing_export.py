"""build_writing_log.py -> store (SQL-first) -> export_public.py: the location column is tagged private and never leaves
the store; export_public refuses private, sealed-to-public and untagged columns; times, midnight runs, Obsidian history."""
import datetime as dt
import json
import os
import sqlite3

import pytest

from synth import PLACES
from xlsx_writer import serial, write_xlsx

COLS = ['project', 'notebook', 'word_count', 'session_date', 'start_time', 'finish_time', 'music', 'location']


def log_book(path, rows, extra=None):
    sheets = {'Writing Sessions': [COLS] + rows}
    sheets.update(extra or {'Journal': [['entry'], ['Dear diary ' + PLACES[1]]]})
    return write_xlsx(path, sheets)


ROWS = [
    ['Novel', 'Black notebook', 1200, serial(dt.date(2026, 11, 2)), '9:30 PM', '10:45 PM', 'Ambient', PLACES[0]],
    ['Novel', 'Black notebook', '1,050', '2026-11-03', 23.5 / 24, 0.25 / 24, None, PLACES[0]],      # runs past midnight
    ['Poems', None, 300, '11/04/2026', '07:05', '07:35:00', 'Jazz', PLACES[1]],
    ['Poems', None, 50, None, '08:00', '08:10', None, PLACES[1]],                                     # no date: skipped
    [None, None, 10, '2026-11-05', None, None, None, None],                                           # untitled, no times
]


@pytest.fixture
def built(sandbox):
    log_book(sandbox.dpath('Writing-Log.xlsx'), ROWS)
    write_xlsx(sandbox.dpath('Writing-History-Obsidian.xlsx'), {'Daily Totals': [
        ['date', 'word_count', 'note'], ['2026-11-02', 999, 'note text'], ['2026-10-30', 0, None], ['2026-10-31', 420, 'x']]})
    r, log = sandbox.spy('build_writing_log.py', sandbox.dpath('Writing-Log.xlsx'), sandbox.data)
    sandbox.run('export_public.py', 'writing')
    return sandbox, r, log


def store_rows(sb):
    db = sqlite3.connect(sb.env['JSBV_STORE'])
    db.row_factory = sqlite3.Row
    return [dict(r) for r in db.execute('SELECT * FROM src_writing ORDER BY date, start')]


def test_location_is_private_in_the_store_and_absent_from_the_site(built):
    sb, r, log = built
    db = sqlite3.connect(sb.env['JSBV_STORE'])
    tags = dict(db.execute('SELECT "column", privacy FROM src_columns WHERE "table" = \'src_writing\''))
    assert tags['location'] == 'private' and all(v == 'public' for k, v in tags.items() if k != 'location')
    pub = sb.read_text('meta-log/data/writing.json') + sb.read_text('writing/data/sessions.json')
    for p in PLACES:
        assert p.split(',')[0] not in pub
    assert 'location' not in pub


def test_only_the_sessions_sheet_is_opened(built):
    sb, r, log = built
    assert not any('Dear diary' in v for v in log['decoded'])
    assert not any('note text' == v for v in log['decoded'])


def test_times_minutes_and_time_of_day(built):
    sb, r, log = built
    rows = store_rows(sb)
    by = {(x['date'], x['project']): x for x in rows if x['src'] == 'log'}
    a = by[('2026-11-02', 'Novel')]
    assert (a['start'], a['finish'], a['minutes'], a['tod'], a['words']) == ('21:30', '22:45', 75, 'evening', 1200)
    b = by[('2026-11-03', 'Novel')]
    assert (b['start'], b['finish'], b['minutes'], b['words']) == ('23:30', '00:15', 45, 1050)
    c = by[('2026-11-04', 'Poems')]
    assert (c['start'], c['minutes'], c['tod']) == ('07:05', 30, 'morning')
    u = by[('2026-11-05', 'Untitled')]
    assert u['minutes'] is None and u['tod'] is None and u['project_id'] == 'untitled'
    assert 'without a date skipped' in r.stdout


def test_obsidian_history_days(built):
    sb, r, log = built
    obs = {x['date']: x for x in store_rows(sb) if x['src'] == 'obsidian'}
    assert set(obs) == {'2026-10-30', '2026-10-31'}                   # 11-02 has logged sessions, so the log wins
    assert obs['2026-10-30']['words'] == 0 and obs['2026-10-30']['session'] == 0


def test_day_json_and_rows_file(built):
    sb, r, log = built
    w = sb.read_json('meta-log/data/writing.json')
    assert w['id'] == 'writing' and w['start'] == '2026-10-30' and w['n'] == 7
    m = {x['id']: x['v'] for x in w['metrics']}
    assert m['words'] == [0, 420, 0, 1200, 1050, 300, 10]               # Oct 30 - Nov 5; Nov 1 has nothing
    assert m['sessions'] == [0, 0, 0, 1, 1, 1, 1]                       # Obsidian days are day totals, not sessions
    proj = next(d for d in w['dims'] if d['id'] == 'project')
    assert [c['name'] for c in proj['cats']] == ['Novel', 'Daily notes', 'Poems', 'Untitled']   # biggest first, by words
    s = sb.read_json('writing/data/sessions.json')
    assert s['cols'] == ['date', 'project_id', 'notebook', 'words', 'start', 'finish', 'minutes', 'music', 'src']
    assert s['n'] == len(s['v']['date']) == 6
    assert sb.check_public()[0] == 0


# ------------------------------------------------------------------ export_public's own guards
def set_export(sb, **change):
    reg = sb.read_json('scripts/config/registry.json')
    row = next(s for s in reg['sources'] if s['id'] == 'writing')
    for k, v in change.items():
        if k == 'rows_cols': row['run']['export']['rows']['cols'] = v
        elif k == 'metric_col': row['run']['export']['metrics'][0]['col'] = v
        else: row['run']['export'][k] = v
    sb.write_json('scripts/config/registry.json', reg)


def test_export_refuses_a_private_column(built):
    sb, r, log = built
    set_export(sb, rows_cols=['date', 'words', 'location'])
    r = sb.run('export_public.py', 'writing', check=False)
    assert r.returncode != 0 and "refusing to export private column(s) ['location']" in r.stderr


def test_export_refuses_an_untagged_column(built):
    sb, r, log = built
    set_export(sb, metric_col='mood')
    r = sb.run('export_public.py', 'writing', check=False)
    assert r.returncode != 0 and 'no privacy tag' in r.stderr


def test_export_refuses_sealed_columns_outside_the_private_folder(sandbox):
    from lib import store
    store.STORE = sandbox.env['JSBV_STORE']
    store.put_table('writing', [('date', 'TEXT', 'public'), ('words', 'INTEGER', 'sealed'), ('session', 'INTEGER', 'public'),
                                ('minutes', 'INTEGER', 'public'), ('project_id', 'TEXT', 'public'), ('project', 'TEXT', 'public'),
                                ('tod', 'TEXT', 'public'), ('notebook', 'TEXT', 'public'), ('start', 'TEXT', 'public'),
                                ('finish', 'TEXT', 'public'), ('music', 'TEXT', 'public'), ('src', 'TEXT', 'public')],
                    [('2026-01-01', 5, 1, 10, 'a', 'A', 'morning', None, '08:00', '08:10', None, 'log')])
    r = sandbox.run('export_public.py', 'writing', check=False)
    assert r.returncode != 0 and 'sealed column(s)' in r.stderr
    assert not os.path.exists(sandbox.path('meta-log/data/writing.json'))


def test_export_without_a_store_table(sandbox):
    r = sandbox.run('export_public.py', 'writing', check=False)
    assert r.returncode != 0


def test_export_unknown_id(built):
    sb, r, log = built
    r = sb.run('export_public.py', 'nope', check=False)
    assert r.returncode != 0 and 'no registry row' in r.stderr


def test_empty_log_writes_no_day_json(sandbox):
    log_book(sandbox.dpath('Writing-Log.xlsx'), [])
    sandbox.write_json('meta-log/data/writing.json', {'stale': True})
    sandbox.run('build_writing_log.py', sandbox.dpath('Writing-Log.xlsx'))
    r = sandbox.run('export_public.py', 'writing')
    assert 'left out' in r.stdout
    assert not os.path.exists(sandbox.path('meta-log/data/writing.json'))
    assert sandbox.read_json('writing/data/sessions.json')['n'] == 0


def test_parsers():
    import build_writing_log as W
    assert W.minute('9:30 PM') == 21 * 60 + 30 and W.minute('12:05 am') == 5 and W.minute('12:05 PM') == 12 * 60 + 5
    assert W.minute('21:05:00') == 21 * 60 + 5 and W.minute(0.5) == 720 and W.minute(1.25) == 360
    assert W.minute('25:00') is None and W.minute('noon') is None and W.minute(None) is None
    assert W.day('2024-02-29') == dt.date(2024, 2, 29) and W.day('2/29/24') == dt.date(2024, 2, 29) and W.day('2023-02-29') is None
    assert W.words('1,234') == 1234 and W.words(-5) == 0 and W.words('lots') is None
    assert W.slug('Café Notes!') == 'caf-notes' and W.slug('!!!') == 'x'
