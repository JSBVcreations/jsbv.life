"""Small helpers and edge cases that the bigger tests don't reach: the private box, grade letters, season spans,
manifest dates, the PCT projection with no hikes."""
import datetime as dt
import json
import os
import stat

import pytest

from conftest import has_module

import build_manifest
import build_pct_training
import build_report_cards
import build_seasons
import private_box


# --- private_box ------------------------------------------------------------------------------------------------

def test_seal_without_a_key_file_returns_none(tmp_path, monkeypatch):
    monkeypatch.setattr(private_box, 'KEY_FILE', str(tmp_path / 'none.txt'))
    assert private_box.read_key() is None
    assert private_box.seal({'a': 1}) is None


def test_init_makes_a_private_key_file_and_never_overwrites(tmp_path, monkeypatch, capsys):
    key = tmp_path / 'deep' / 'key.txt'
    monkeypatch.setattr(private_box, 'KEY_FILE', str(key))
    private_box.init()
    assert stat.S_IMODE(os.stat(key).st_mode) == 0o600
    first = key.read_text()
    pw, salt = private_box.read_key()
    assert pw and len(salt) == 16
    private_box.init()
    assert key.read_text() == first
    assert 'not changed' in capsys.readouterr().out


def test_one_line_key_file_stops_the_build(tmp_path, monkeypatch):
    key = tmp_path / 'key.txt'
    key.write_text('# comment\nonly-a-passphrase\n')
    monkeypatch.setattr(private_box, 'KEY_FILE', str(key))
    with pytest.raises(SystemExit):
        private_box.read_key()


@pytest.mark.skipif(not has_module('cryptography'), reason='needs cryptography')
def test_sealed_box_opens_with_the_key_and_hides_the_plain_text(tmp_path, monkeypatch):
    import base64
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    key = tmp_path / 'key.txt'
    monkeypatch.setattr(private_box, 'KEY_FILE', str(key))
    private_box.init()
    secret = {'smoking': {'note': 'PLANTED-' + 'BOX'}}
    box = private_box.seal(secret)
    assert 'PLANTED' not in json.dumps(box)
    assert box['iter'] == 600_000 and box['alg'] == 'AES-GCM'
    pw, salt = private_box.read_key()
    k = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=box['iter']).derive(pw.encode())
    plain = AESGCM(k).decrypt(base64.b64decode(box['iv']), base64.b64decode(box['ct']), None)
    assert json.loads(plain) == secret
    assert private_box.seal(secret)['iv'] != box['iv']          # a fresh nonce every time


# --- report cards, seasons, manifest ----------------------------------------------------------------------------

@pytest.mark.parametrize('p,want', [(100, 'A'), (80, 'A'), (79.99, 'B'), (60, 'B'), (40, 'C'), (39.9, 'D'), (20, 'D'),
                                    (19.99, 'F'), (0, 'F')])
def test_grade_letters_at_the_edges(p, want):
    assert build_report_cards.letter(p) == want


@pytest.mark.parametrize('year,last_feb', [(2024, 29), (2026, 28), (2100, 28), (2000, 29)])
def test_seasons_cover_the_year_once_including_leap_day(year, last_feb):
    spans = build_seasons.season_spans(year)
    days = set()
    for _, _, a, b in spans:
        assert a <= b
        n = (b - a).days + 1
        new = {a + dt.timedelta(days=i) for i in range(n)}
        assert not days & new
        days |= new
    assert len(days) == (366 if last_feb == 29 else 365)
    assert dt.date(year, 2, last_feb) in days


def test_manifest_reads_every_date_shape(tmp_path):
    def f(obj):
        p = tmp_path / f'{len(list(tmp_path.iterdir()))}.json'
        p.write_text(json.dumps(obj) if not isinstance(obj, str) else obj)
        return str(p)
    dt_ = build_manifest.data_through
    assert dt_(f({'through': '2026-01-02'})) == '2026-01-02'
    assert dt_(f({'activities_through': '2026-01-03'})) == '2026-01-03'
    assert dt_(f({'start': '2024-02-28', 'n': 3})) == '2024-03-01'
    assert dt_(f({'start': '2023-02-28', 'nDays': 2})) == '2023-03-01'
    assert dt_(f({'sessions': [{'d': '2026-01-01'}, {'d': '2026-02-01'}, 'junk']})) == '2026-02-01'
    assert dt_(f({'generated': '2026-12-04'})) is None
    assert dt_(f({'generated': '2026-12-04'}), by_build=True) == '2026-12-04'
    assert dt_(f([1, 2])) is None
    assert dt_(f('{not json')) is None
    assert dt_(str(tmp_path / 'missing.json')) is None


# --- PCT projection ---------------------------------------------------------------------------------------------

def test_projection_needs_at_least_one_hike():
    assert build_pct_training.project([], [], {'unit_miles': 5}, None) is None


def test_projection_from_a_flat_week_is_flat():
    plan = {'unit_miles': 5}
    start = dt.date(2026, 11, 1)                      # a Sunday
    rows = [{'date': (start + dt.timedelta(days=i)).isoformat(), 'miles': 2.0} for i in range(21)]
    weeks = [{'week': k, 'start': (start + dt.timedelta(days=7 * k)).isoformat(), 'target_units': 4,
              'miles': 14.0 if k < 3 else 0.0, 'max_pack_lb': None} for k in range(6)]
    meta = build_pct_training.project(weeks, rows, plan, rows[-1]['date'])
    assert meta['rate_per_week'] == 0 and meta['base_week_miles'] == 14
    # the last hike is a Saturday, so its own week is "this week" and already projected
    assert [w['proj']['phase'] for w in weeks] == ['Logged'] * 2 + ['Projected'] * 4
    assert weeks[2]['proj']['note'].startswith('This week')
    assert all(w['proj']['target_miles'] == 14 for w in weeks[2:])
    assert 'peak at 14' in meta['how']
