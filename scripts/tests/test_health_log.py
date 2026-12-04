"""build_health_log.py: only the MOVE + VITALS files are ever opened; day totals, vitals, nights, merging, edge days."""
import datetime as dt
import os

import pytest

import synth
from synth import HV_LABELS, NEVER_READ, default_cell, healthview

S = dt.date(2026, 10, 30)


def export(sandbox, start=S, days=6, cell=default_cell, name='health export 2026-11-04', **kw):
    return healthview(sandbox.dpath(name), start, days, cell, **kw)


def test_only_whitelisted_files_are_opened(sandbox):
    folder = export(sandbox)
    r, log = sandbox.spy('build_health_log.py', folder)
    opened = [os.path.basename(p) for p in log['opened'] if p.startswith(folder)]
    assert opened, 'nothing opened?'
    for lab in NEVER_READ:
        assert not any(f'_{lab}_' in f for f in opened), f'{lab} was opened'
    assert {f.split('_')[1] for f in opened} == set(HV_LABELS)
    h = sandbox.read_json('meta-log/data/health.json')
    assert '999' not in str(h)


def test_day_totals_and_vitals(sandbox):
    folder = export(sandbox)
    sandbox.run('build_health_log.py', folder)
    h = sandbox.read_json('meta-log/data/health.json')
    assert h['start'] == S.isoformat() and h['n'] == 5                    # the last (part) day is left out
    d0 = S
    exp_steps = sum(int(default_cell('STEPS', d0, x) or 0) for x in range(24))
    assert h['steps'][0] == exp_steps
    assert sum(h['tod']['steps'][k][0] for k in ('night', 'morning', 'afternoon', 'evening')) == exp_steps
    ex = [h['exercise_min'][i] for i in range(5)]
    assert all(e in (25, 90) for e in ex)                                  # '25m' at 7, '1h 5m' at 17 on odd days
    flights = sum(int(default_cell('FLIGHTS CLIMBED', d0, x) or 0) for x in range(24))
    assert h['flights'][0] == flights and h['elev_ft'][0] == flights * 10
    V = h['vitals']
    k = d0.toordinal()
    assert V['resting_hr'][0] == 50 + k % 6 and V['walking_hr'][0] == 95 + k % 9
    assert V['hrv'][0] == (40 + k % 20 + 60 + k % 20) / 2
    assert V['hr_low'][0] == 48 and V['hr_high'][0] == 122                 # lows from HEART RATE, not the HRV file
    assert V['sleep_h'][0] == round((6 * 55 + 40) / 60, 2)


def test_keep_last_day(sandbox):
    folder = export(sandbox)
    sandbox.run('build_health_log.py', folder, '--keep-last-day')
    h = sandbox.read_json('meta-log/data/health.json')
    assert h['n'] == 6 and h['history']['n'] == 6


def test_gap_day_is_zero_movement_and_null_vitals(sandbox):
    gap = S + dt.timedelta(days=2)
    def cell(lab, d, h):
        return '' if d == gap else default_cell(lab, d, h)
    folder = export(sandbox, cell=cell)
    sandbox.run('build_health_log.py', folder)
    h = sandbox.read_json('meta-log/data/health.json')
    assert h['steps'][2] == 0 and h['miles'][2] == 0
    assert all(h['vitals'][k][2] is None for k in ('resting_hr', 'walking_hr', 'hrv', 'hr_low', 'hr_high', 'sleep_h'))


def test_missing_day_rows(sandbox):
    """A day with no row at all in any file (export skipped it) still gets a slot."""
    folder = export(sandbox, days=6)
    for f in os.listdir(folder):
        p = os.path.join(folder, f)
        lines = open(p).read().splitlines()
        open(p, 'w').write('\n'.join(lines[:4] + lines[5:]) + '\n')        # drop the third day
    sandbox.run('build_health_log.py', folder)
    h = sandbox.read_json('meta-log/data/health.json')
    assert h['n'] == 5 and h['steps'][2] == 0 and h['vitals']['resting_hr'][2] is None


def test_leap_day_and_year_end(sandbox):
    folder = export(sandbox, start=dt.date(2024, 2, 27), days=5, name='health export 2024-03-02')
    sandbox.run('build_health_log.py', folder, '--keep-last-day')
    h = sandbox.read_json('meta-log/data/health.json')
    assert h['start'] == '2024-02-27' and h['n'] == 5 and h['steps'][2] > 0          # Feb 29 has its own day
    folder = export(sandbox, start=dt.date(2025, 12, 30), days=4, name='health export 2026-01-02')
    sandbox.run('build_health_log.py', folder, '--keep-last-day')
    assert sandbox.read_json('meta-log/data/health.json')['n'] == 4


def test_dst_change_rows_with_odd_cell_counts(sandbox):
    """On a clock change a row may carry 23 or 25 hourly cells; the day is still one day of 24 slots."""
    fall = dt.date(2026, 11, 1)
    folder = export(sandbox, start=dt.date(2026, 10, 31), days=3, name='health export 2026-11-02')
    for f in os.listdir(folder):
        if 'STEPS' not in f: continue
        p = os.path.join(folder, f)
        lines = open(p).read().splitlines()
        lines[3] = lines[3] + ',77'                                          # 25 cells on fall-back day
        lines[2] = ','.join(lines[2].split(',')[:24])                        # 23 cells the day before
        open(p, 'w').write('\n'.join(lines) + '\n')
    sandbox.run('build_health_log.py', folder, '--keep-last-day')
    h = sandbox.read_json('meta-log/data/health.json')
    assert h['n'] == 3 and all(isinstance(x, int) for x in h['steps'])


def test_two_digit_and_four_digit_years(sandbox):
    folder = export(sandbox, days=3)
    for f in os.listdir(folder):
        p = os.path.join(folder, f)
        txt = open(p).read().replace('/26,', '/2026,')
        open(p, 'w').write(txt)
    sandbox.run('build_health_log.py', folder, '--keep-last-day')
    assert sandbox.read_json('meta-log/data/health.json')['start'] == S.isoformat()


def test_vitals_from_older_folder_merge_into_history(sandbox):
    old = healthview(sandbox.dpath('heart rate and others'), S - dt.timedelta(days=10), 12, default_cell,
                     labels=['RESTING HEART RATE', 'HEART RATE VARIABILITY', 'HEART RATE', 'SLEEP', 'BLOOD OXYGEN'], end_name='10-31-2026')
    def cell(lab, d, h):
        if lab == 'RESTING HEART RATE' and h == 0: return '44'
        return default_cell(lab, d, h)
    folder = export(sandbox, cell=cell)
    r, log = sandbox.spy('build_health_log.py', folder, '--vitals-from', old)
    assert not any('BLOOD OXYGEN' in p for p in log['opened'])
    H = sandbox.read_json('meta-log/data/health.json')['history']
    assert H['start'] == (S - dt.timedelta(days=10)).isoformat()
    assert H['n'] == 15                                                     # 10 older days + 6 export days, last part day dropped
    i = 10                                                                  # S: in both folders, the newer export wins
    assert H['resting_hr'][i] == 44
    assert H['walking_hr'][0] is None                                       # the older folder has no walking HR file
    assert H['folders'] == ['heart rate and others', 'health export 2026-11-04']


def test_nights_bed_and_wake(sandbox):
    def cell(lab, d, h):
        if lab == 'SLEEP':
            return {23: '30m', 0: '60m', 1: '60m', 2: '60m', 3: '60m', 4: '60m', 5: '60m', 6: '30m'}.get(h, '')
        return default_cell(lab, d, h)
    folder = export(sandbox, cell=cell)
    sandbox.run('build_health_log.py', folder)
    H = sandbox.read_json('meta-log/data/health.json')['history']
    assert H['night_h'][0] == 6.5                                           # first day: only the morning half is known
    assert H['night_h'][1] == 7.0 and H['bed_h'][1] == 23.5 and H['wake_h'][1] == 6.5


def test_missing_required_file_exits(sandbox):
    folder = export(sandbox, labels=['STEPS'])
    r = sandbox.run('build_health_log.py', folder, check=False)
    assert r.returncode != 0 and 'No HealthView file' in (r.stdout + r.stderr)


def test_no_args_prints_usage(sandbox):
    r = sandbox.run('build_health_log.py', check=False)
    assert r.returncode != 0 and 'HealthView' in r.stderr


def test_cell_and_span_parsers():
    import build_health_log as H
    assert H.cell('') == 0 and H.cell('12') == 12 and H.cell('1h 5m') == 65 and H.cell('50m') == 50 and H.cell('2h') == 120
    assert H.cell('junk') == 0
    assert H.span('') is None and H.span('62') == (62, 62) and H.span('58 - 131') == (58, 131) and H.span('x - y') is None
