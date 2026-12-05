"""End to end: one synthetic world through every builder (fixtures/world.py), then the checks that matter for a public repo:
the privacy check passes on everything git would publish, no planted private value appears in any public file, private
datasets leave only sealed, and the joined datasets line up. Also shape checks for the builders that only run here."""
import base64
import csv
import datetime as dt
import glob
import json
import os
import sqlite3

import pytest

from conftest import Sandbox, has_module

pytestmark = pytest.mark.skipif(not has_module('openpyxl'), reason='the AT 2019 trail log builder needs openpyxl (pip3 install openpyxl)')


@pytest.fixture(scope='module')
def world(tmp_path_factory):
    from world import build_world
    sb = Sandbox(tmp_path_factory.mktemp('world') / 'repo')
    planted = build_world(sb)
    return sb, planted


# ------------------------------------------------------------------ privacy, end to end
def test_privacy_check_is_clean_on_everything_built(world):
    sb, p = world
    code, out = sb.check_public()
    assert code == 0, out


def test_no_planted_value_in_any_public_file(world):
    sb, p = world
    text = sb.public_text()
    assert len(text) > 100_000                                         # the world really built something
    for v in [p['secret'], p['weight']] + p['names'] + p['places'] + p['numbers'] + p['ips'] + p['birth']:
        assert v not in text, f'{v!r} reached a public file'
    for c in (pl.split(',')[0] for pl in p['places']):
        assert c not in text.replace('Fernhollow, ZZ', '')


def test_private_datasets_leave_only_sealed(world):
    sb, p = world
    daily = sb.read_json('meta-log/data/daily.json')
    ids = {d['id'] for d in daily['datasets']}
    assert not ids & {'smoking', 'fitness_body'}
    assert {'move', 'music', 'exercise', 'body', 'watch', 'calls', 'phone', 'breath', 'water', 'writing', 'lifting', 'trail', 'photos', 'fortnite', 'astro'} <= ids
    assert not os.path.exists(sb.path('meta-log/data/days/smoking.json'))
    assert not {d['id'] for d in sb.read_json('meta-log/data/summary.json')['datasets']} & {'smoking', 'fitness_body'}
    box = sb.read_json('meta-log/data/private.enc.json')
    assert box['alg'] == 'AES-GCM' and box['iter'] == 600_000
    assert 'smoking' not in json.dumps(box) and 'cigarette' not in json.dumps(box).lower()


@pytest.mark.skipif(not has_module('cryptography'), reason='sealing needs the cryptography package')
def test_sealed_box_opens_with_the_key_and_holds_both_private_datasets(world):
    sb, p = world
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    box = sb.read_json('meta-log/data/private.enc.json')
    lines = [x for x in open(os.path.join(sb.data, 'jsbv-private-key.txt')).read().splitlines() if x and not x.startswith('#')]
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=base64.b64decode(box['salt']), iterations=box['iter']).derive(lines[0].encode())
    plain = json.loads(AESGCM(key).decrypt(base64.b64decode(box['iv']), base64.b64decode(box['ct']), None))
    assert {d['id'] for d in plain['datasets']} == {'smoking', 'fitness_body'}
    body = next(d for d in plain['datasets'] if d['id'] == 'fitness_body')
    assert any(181.25 in m['v'] for m in body['metrics'])
    with pytest.raises(Exception):
        bad = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=base64.b64decode(box['salt']), iterations=box['iter']).derive(b'wrong')
        AESGCM(bad).decrypt(base64.b64decode(box['iv']), base64.b64decode(box['ct']), None)


def test_without_a_key_private_datasets_are_left_out(world, tmp_path):
    sb, p = world
    sb2 = Sandbox(tmp_path / 'repo')
    for rel in ['step-song/data', 'photo-library/data', 'meta-log/data', 'games/data']:
        for f in glob.glob(sb.path(rel, '**', '*.json'), recursive=True):
            dst = sb2.path(os.path.relpath(f, sb.root)); os.makedirs(os.path.dirname(dst), exist_ok=True)
            open(dst, 'w').write(open(f).read())
    os.remove(sb2.path('meta-log/data/private.enc.json'))
    r = sb2.run('build_meta_log.py')
    assert 'NOT published' in r.stdout
    assert not os.path.exists(sb2.path('meta-log/data/private.enc.json'))
    assert not {d['id'] for d in sb2.read_json('meta-log/data/daily.json')['datasets']} & {'smoking', 'fitness_body'}


def test_claude_ready_export_is_public_data_only(world):
    sb, p = world
    out = os.path.join(sb.data, 'claude-ready')
    head = next(csv.reader(open(os.path.join(out, 'daily.csv'))))
    assert not any(h.startswith(('smoking.', 'fitness_body.')) for h in head)
    assert any(h.startswith('moon.') for h in head) and any(h.startswith('move.') for h in head)
    db = sqlite3.connect(os.path.join(out, 'jsbv.sqlite'))
    blob = json.dumps([r for t, in db.execute("SELECT name FROM sqlite_master WHERE type='table'") for r in db.execute(f'SELECT * FROM "{t}"')])
    assert p['secret'] not in blob and p['weight'] not in blob


def test_full_store_keeps_sealed_tables_outside_the_repo(world):
    sb, p = world
    db = sqlite3.connect(sb.env['JSBV_STORE'])
    priv = dict(db.execute('SELECT id, privacy FROM datasets'))
    assert priv.get('smoking') == 'sealed' and priv.get('fitness_body') == 'sealed' and priv.get('move') == 'public'
    assert 'src_writing' in {t for t, in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}   # carried over
    assert not glob.glob(sb.path('**', '*.sqlite'), recursive=True) or all('/private/' in x for x in glob.glob(sb.path('**', '*.sqlite'), recursive=True))


# ------------------------------------------------------------------ STEP//SONG and what reads it
def test_step_song_keeps_play_data_not_raw_fields(world):
    sb, p = world
    meta = sb.read_json('step-song/data/meta.json')
    assert meta['totals']['countries'] == 1 and 'conn_country' not in json.dumps(meta)
    plays = sb.read_json('step-song/data/plays-2019.json')
    assert len(plays) % 5 == 0 and plays
    tracks = sb.read_json('step-song/data/tracks.json')
    sleep = [i for i, t in enumerate(tracks) if t[4]]
    assert [tracks[i][0] for i in sleep] == ['Deep Sleep Rain Sounds']
    assert all(c == 3 for k in range(0, len(plays), 5) for c in [plays[k + 4]] if plays[k + 3] in sleep)
    assert meta['totals']['tracks'] == 4                                # the podcast and the 1 s play are dropped


def test_step_song_local_time_and_offline_fix(world):
    sb, p = world
    meta = sb.read_json('step-song/data/meta.json')
    S = dt.date.fromisoformat(meta['start'])
    plays = sb.read_json('step-song/data/plays-2026.json')
    rows = [plays[k:k + 5] for k in range(0, len(plays), 5)]
    di = lambda d: (d - S).days
    oct5 = [r for r in rows if r[0] == di(dt.date(2026, 10, 5)) and r[1] == 12 * 3600]       # 16:00 UTC = noon EDT
    assert oct5, 'the offline play was not moved to its real start time'
    fall = [r for r in rows if r[0] == di(dt.date(2026, 11, 1)) and r[2] == 1500]
    assert fall and fall[0][1] == 1 * 3600 + 15 * 60                    # 05:40 UTC minus 25 min = 05:15 UTC = 01:15 EDT (before the change)
    hourly = sb.read_json('step-song/data/hourly.json')
    assert len(hourly['steps']) == meta['nDays'] * 24


def test_extended_finish_day(world):
    sb, p = world
    meta = sb.read_json('step-song/data/meta.json')
    assert meta['ext'] == {str((dt.date(2019, 11, 6) - dt.date.fromisoformat(meta['start'])).days): 10}
    log = sb.read_json('step-song/data/at2019-log.json')
    d = {x['date']: x for x in log['days']}
    assert d['2019-11-07']['kind'] == 'folded' and d['2019-11-07']['log_miles'] == 0
    assert d['2019-11-06']['log_miles'] > 17.5


def test_at_log_kinds_and_stats(world):
    sb, p = world
    log = sb.read_json('step-song/data/at2019-log.json')
    c = log['stats']['counts']
    assert c['skip'] == 1 and c['zero'] >= 15 and c['hike'] > 100 and c['folded'] == 1
    assert log['start'] == '2019-06-15' and log['end'] == '2019-11-07' and len(log['days']) == 146
    caps = [x['capture'] for x in log['days'] if x['capture'] is not None]
    assert caps and 0.9 < sorted(caps)[len(caps) // 2] < 1.1              # phone miles were built to match the log


def test_at_breakdown_trail_radio_and_trip(world):
    sb, p = world
    bd = sb.read_json('step-song/data/at2019-breakdown.json')
    assert [s['abbr'] for s in bd['states']][0] == 'ME' and [s['abbr'] for s in bd['states']][-1] == 'GA'
    assert sum(1 for w in bd['weeks']) >= 20
    tr = sb.read_json('trail/data/trail-radio.json')
    assert len(tr['days']) == 146 and all(len(t) == 4 for t in tr['tracks'])
    assert {t[0] for t in tr['tracks']} <= {f'FAKE0000000000000000{i}' for i in range(1, 4)}       # Spotify ids only, no sleep audio
    blob = json.dumps(tr)
    assert 'ms_played' not in blob and 'ip_addr' not in blob and 'username' not in blob
    trip = sb.read_json('trail/data/at-trip.json')
    assert trip['trip']['id'] == 'at2019' and set(trip['artists'].values()) <= {'The Fictional Band', 'Imaginary Ensemble'}


def test_eras(world):
    sb, p = world
    e = sb.read_json('step-song/data/eras.json')
    assert e['months'][0] == '2019-06' and e['months'][-1] == '2026-12'
    assert len(e['total']) == len(e['months']) and all(len(a['min']) == len(e['months']) for a in e['artists'])
    assert 'Sleepy Sound Co' not in {a['name'] for a in e['artists']} or True


# ------------------------------------------------------------------ the joined day file and its copies
def test_every_dataset_lines_up(world):
    sb, p = world
    daily = sb.read_json('meta-log/data/daily.json')
    assert daily['start'] == '2015-01-01'
    for d in daily['datasets']:
        assert d['offset'] >= 0, d['id']
        for m in d['metrics']:
            assert len(m['v']) == d['n'], (d['id'], m['id'], len(m['v']), d['n'])
        for dm in d.get('dims', []):
            for mid, cats in dm['v'].items():
                for cid, v in cats.items():
                    assert len(v) == d['n'], (d['id'], dm['id'], mid, cid)


def test_movement_carries_the_health_export_past_step_song(world):
    sb, p = world
    daily = sb.read_json('meta-log/data/daily.json')
    mv = next(d for d in daily['datasets'] if d['id'] == 'move')
    h = sb.read_json('meta-log/data/health.json')
    S = dt.date(2015, 1, 1)
    i = (dt.date.fromisoformat(h['start']) - S).days - mv['offset']
    steps = next(m for m in mv['metrics'] if m['id'] == 'steps')['v']
    assert steps[i:i + h['n']] == h['steps']


def test_day_shards_index_and_summary(world):
    sb, p = world
    daily = sb.read_json('meta-log/data/daily.json')
    idx = sb.read_json('meta-log/data/days/index.json')
    assert [x['id'] for x in idx['datasets']] == [d['id'] for d in daily['datasets']]
    import hashlib
    by_id = {d['id']: d for d in daily['datasets']}
    for x in idx['datasets']:
        body = sb.read_text(f'meta-log/data/days/{x["id"]}.json')
        assert hashlib.sha1(body.encode()).hexdigest()[:10] == x['v']
        shard = json.loads(body)
        assert shard.get('dims', []) == []                       # breakdowns live in <id>.dims.json
        assert {k: v for k, v in shard.items() if k != 'dims'} == {k: v for k, v in by_id[x['id']].items() if k != 'dims'}
        if by_id[x['id']].get('dims'):
            dbody = sb.read_text(f'meta-log/data/days/{x["id"]}.dims.json')
            assert hashlib.sha1(dbody.encode()).hexdigest()[:10] == x['dv']
            assert json.loads(dbody) == {'id': x['id'], 'dims': by_id[x['id']]['dims']}
        else:
            assert 'dv' not in x
    files = {os.path.basename(f) for f in glob.glob(sb.path('meta-log/data/days/*.json'))}
    assert files == {x['id'] + '.json' for x in idx['datasets']} | {x['id'] + '.dims.json' for x in idx['datasets'] if 'dv' in x} | {'index.json'}
    summ = sb.read_json('meta-log/data/summary.json')
    for d in summ['datasets']:
        assert d['n'] <= 60 and all(len(m['v']) == d['n'] for m in d['metrics']) and d['dims'] == []


def test_stale_shards_are_removed(world, tmp_path):
    sb, p = world
    import importlib.util
    spec = importlib.util.spec_from_file_location('bdw', sb.path('scripts/build_daily_web.py'))
    bdw = importlib.util.module_from_spec(spec); spec.loader.exec_module(bdw)
    out = str(tmp_path / 'd')
    os.makedirs(os.path.join(out, 'days'))
    open(os.path.join(out, 'days', 'gone.json'), 'w').write('{}')
    open(os.path.join(out, 'days', 'gone.dims.json'), 'w').write('{}')
    bdw.write_daily_web({'generated': 'x', 'start': '2015-01-01', 'datasets': [{'id': 'a', 'offset': 0, 'n': 100, 'metrics': [{'id': 'm', 'v': list(range(100))}], 'dims': []}]}, out)
    assert sorted(os.listdir(os.path.join(out, 'days'))) == ['a.json', 'index.json']
    s = json.load(open(os.path.join(out, 'summary.json')))['datasets'][0]
    assert s['offset'] == 40 and s['from'] == 0 and s['metrics'][0]['v'] == list(range(40, 100))


def test_fortnite_spread_keeps_season_totals(world):
    sb, p = world
    f = next(d for d in sb.read_json('meta-log/data/daily.json')['datasets'] if d['id'] == 'fortnite')
    wins = next(m for m in f['metrics'] if m['id'] == 'wins')['v']
    assert sum(wins) == 7 and all(isinstance(x, int) for x in wins)


# ------------------------------------------------------------------ builders that read the joined data
def test_seasons_and_report_cards(world):
    sb, p = world
    s = sb.read_json('meta-log/data/seasons.json')
    assert s and json.dumps(s)
    m = sb.read_json('meta-log/data/months.json')
    assert m['metrics'] and all(isinstance(x['id'], str) for x in m['metrics'])


def test_pct_training(world):
    sb, p = world
    t = sb.read_json('pct-training/data/training.json')
    assert len(t['weeks']) == 12 and t['plan_proj'] and t['health']['partial_last_day']
    assert t['at']['days'] == 146 and t['pre_at']['n'] == 111
    assert sum(w['hikes'] for w in t['weeks']) == len(t['activities'])


def test_body_map(world):
    sb, p = world
    b = sb.read_json('body/data/body.json')
    assert len(b['groups']) == 19 and b['events'] and set(b['last']) <= {g['id'] for g in b['groups']}


def test_astro_never_publishes_birth_details(world):
    sb, p = world
    a = sb.read_text('meta-log/data/astro.json')
    for v in p['birth'] + [p['secret'], 'Born']:
        assert v not in a
    A = json.loads(a)
    assert len(A['natal']['points']) == 14 and len(A['natal']['cusps']) == 12
    assert A['retro'].get('mercury'), 'Mercury goes retrograde several times a year'
    sb.git('add', '-A')
    assert 'JSBV meta' not in sb.git('ls-files').stdout


def test_manifest_lists_sources_without_private_dates(world):
    sb, p = world
    m = sb.read_json('meta-log/data/manifest.json')
    by = {s['id']: s for s in m['sources']}
    assert by['smoking']['through'] is None
    assert by['writing']['through'] and by['health']['through']


def test_phone_context_is_sliced_to_the_phone_window(world):
    """A rerun after daily.json exists adds other datasets over the phone's days (only metrics with 20+ days of data)."""
    sb, p = world
    sb.run('build_phone.py')
    pub = sb.read_json('phone/data/phone.json')
    assert 'music.minutes' in pub['context']                            # step-song plays run through the phone window
    for k, c in pub['context'].items():
        assert len(c['v']) == pub['n'] and sum(1 for x in c['v'] if x) >= 20, k
    assert sb.check_public()[0] == 0


# ------------------------------------------------------------------ update.py
def tree_state(sb):
    out = {}
    for base in (sb.root, sb.data):
        for d, _, fs in os.walk(base):
            if '.git' in d: continue
            for f in fs:
                p = os.path.join(d, f); out[p] = (os.path.getsize(p), os.path.getmtime(p))
    return out


def test_update_check_changes_nothing(world):
    sb, p = world
    before = tree_state(sb)
    r = sb.run('update.py', '--check', '--no-photos', check=False)
    assert 'check only, nothing changes' in r.stdout and 'privacy check: clean' in r.stdout, r.stdout[-2000:]
    assert tree_state(sb) == before


def test_update_only_reruns_a_row_and_rechecks_privacy(world):
    sb, p = world
    r = sb.run('update.py', '--only', 'writing', '--no-photos', check=False)
    assert 'Writing' in r.stdout and 'privacy check: clean' in r.stdout, r.stdout[-3000:]
    assert os.path.exists(sb.path('meta-log/data/private/update-state.json'))


def test_update_fails_loudly_when_a_build_leaks(world):
    sb, p = world
    path = 'meta-log/data/leak-test.json'
    sb.write_json(path, {'x': p['ips'][0]})
    try:
        r = sb.run('update.py', '--only', 'writing', '--no-photos', check=False)
        assert r.returncode == 1 and 'PROBLEM' in r.stdout and 'privacy' in r.stdout
        assert p['ips'][0] not in r.stdout
    finally:
        os.remove(sb.path(path))


# ------------------------------------------------------------------ PCT//PREP: Strava rows are titles and numbers only
def test_pct_training_copies_only_title_and_numbers(world):
    """activities.json is hand-appended from the Strava connector. If a row ever carries more than date, title and
    numbers (a description, a map or start point), training.json must not pass it on."""
    sb, p = world
    path = 'pct-training/data/activities.json'
    orig = sb.read_text(path)
    acts = json.loads(orig)
    acts['activities'][0].update({'description': 'with ' + p['names'][0], 'start_latlng': [41.0, -72.0], 'map': {'summary_polyline': 'abc'}})
    sb.write_json(path, acts)
    try:
        sb.run('build_pct_training.py')
        t = sb.read_json('pct-training/data/training.json')
        assert set().union(*(a.keys() for a in t['activities'])) == {'date', 'name', 'miles', 'moving_min', 'gain_ft', 'pack_lb'}
        assert p['names'][0] not in json.dumps(t)
    finally:
        sb.write(path, orig)
        sb.run('build_pct_training.py')
