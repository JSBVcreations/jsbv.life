"""build_phone.py (PHONE//LINES): aliases only in public JSON, and the privacy gate that refuses to write when a number,
a call-log name or an AT&T location reaches it. Inputs: a synthetic AT&T usage export and call-log workbook."""
import datetime as dt
import json
import os

import pytest

import synth
from synth import NAMES, PLACES, num

D = dt.date(2026, 1, 5)
P1, P2, SPAM, P4 = num(1), num(2), num(3), num(4)
SHORT = '72975'


def scenario(sandbox, extra_calls=(), log=True, files=1):
    raw = sandbox.dpath('ATT', 'raw'); os.makedirs(raw, exist_ok=True)
    calls, texts = [], []
    for i in range(6):                                   # P1: long calls, logged by hand
        d = D + dt.timedelta(days=i * 2)
        calls.append((d, '7:30 PM', P1, 25 + i, 'OUTGOING' if i % 2 else 'INCOMING', PLACES[0]))
    for i in range(3):                                   # P4: quick calls, logged
        calls.append((D + dt.timedelta(days=i), '9:05 AM', P4, 4, 'OUTGOING', PLACES[1]))
    calls += [(D, '3:00 PM', SPAM, 1, 'INCOMING', PLACES[0]), (D + dt.timedelta(days=3), '3:10 PM', SPAM, 1, 'INCOMING', PLACES[0])]
    calls += list(extra_calls)
    for i in range(12):                                  # P2 texts both ways late at night; P1 a few texts
        texts.append((D + dt.timedelta(days=i), '11:45 PM', P2, 'SMS' if i % 3 else 'MMS', 'INCOMING' if i % 2 else 'OUTGOING'))
    texts += [(D + dt.timedelta(days=1), '8:00 AM', P1, 'SMS', 'OUTGOING'), (D + dt.timedelta(days=2), '6:00 AM', SHORT, 'SMS', 'INCOMING')]
    data = [(D + dt.timedelta(days=i), '2:00 PM', 12.5 + i) for i in range(10)]
    synth.att_usage(os.path.join(raw, 'ATT-usage-2026-01.xlsx'), calls, texts, data)
    if files == 2:                                       # an overlapping second period: the same rows again
        synth.att_usage(os.path.join(raw, 'ATT-usage-2026-02.xlsx'), calls[-3:], texts[-2:], data[-2:])
    if log:
        rows = [(D + dt.timedelta(days=i * 2), 19 * 60 + 31, 25 + i, NAMES[0]) for i in range(6)]
        rows += [(D + dt.timedelta(days=i), 9 * 60 + 5, 4, NAMES[1]) for i in range(3)]
        synth.call_log(sandbox.dpath('2026-01-Call-Log.xlsx'), rows)
    return calls, texts


def forbidden(sandbox):
    """Every value that must never be published: numbers in any format, names (and each word of them), places."""
    out = []
    for n in (P1, P2, SPAM, P4):
        out += [n, synth.dashed(n), n[3:]]
    for nm in NAMES[:2]:
        out += [nm] + [w for w in nm.replace('-', ' ').split() if len(w) >= 3]
    out += PLACES + [p.split(',')[0] for p in PLACES]
    return out


def test_builds_aliases_only(sandbox):
    scenario(sandbox)
    r = sandbox.run('build_phone.py')
    pub = sandbox.read_json('phone/data/phone.json')
    day = sandbox.read_json('meta-log/data/phone.json')
    assert pub['totals']['people'] == 3 and pub['totals']['spam_numbers'] == 1 and pub['totals']['services'] == 1
    assert [p['id'] for p in pub['participants']] == ['P01', 'P02', 'P03']
    for p in pub['participants']:
        adj, noun = p['alias'].split(' ')
        assert adj[0].isupper() and noun[0].isupper()
    blob = json.dumps(pub) + json.dumps(day) + r.stdout
    for v in forbidden(sandbox):
        assert v not in blob, f'{v!r} reached public output'
    assert day['id'] == 'phone' and len(day['metrics'][0]['v']) == pub['n']


def test_private_files_stay_in_the_data_folder(sandbox):
    scenario(sandbox)
    sandbox.run('build_phone.py')
    att = sandbox.dpath('ATT')
    for f in ('phone-people.json', 'phone-records.csv', 'phone-data-usage.csv', 'phone-people.csv', 'phone-decoder.json', 'call-matches.csv'):
        assert os.path.exists(os.path.join(att, f)), f
    dec = json.load(open(os.path.join(att, 'phone-decoder.json')))
    assert set(dec['names'].values()) == {NAMES[0], NAMES[1]}
    assert P1 not in json.dumps(dec)                     # the decoder maps alias -> name, never numbers
    code, out = sandbox.check_public()                   # with the key present, the repo check also looks for names + numbers
    assert code == 0, out


def test_call_log_notes_and_other_sheets_never_reach_any_output(sandbox):
    """The call log's Notes column and its Contacts sheet are not used: nothing from them lands in public or private output."""
    scenario(sandbox)
    sandbox.run('build_phone.py')
    att = sandbox.dpath('ATT')
    private = ''.join(open(os.path.join(att, f), encoding='utf-8').read() for f in os.listdir(att) if os.path.isfile(os.path.join(att, f)))
    assert 'private note' not in private + sandbox.public_text()


def test_aliases_are_stable_between_runs(sandbox):
    scenario(sandbox)
    sandbox.run('build_phone.py')
    a = {p['id']: p['alias'] for p in sandbox.read_json('phone/data/phone.json')['participants']}
    sandbox.run('build_phone.py')
    b = {p['id']: p['alias'] for p in sandbox.read_json('phone/data/phone.json')['participants']}
    assert a == b


def test_overlapping_exports_count_each_row_once(sandbox):
    scenario(sandbox, files=1)
    sandbox.run('build_phone.py')
    one = sandbox.read_json('phone/data/phone.json')['totals']
    scenario(sandbox, files=2)
    sandbox.run('build_phone.py')
    two = sandbox.read_json('phone/data/phone.json')['totals']
    assert one['calls'] == two['calls'] and one['texts'] == two['texts'] and two['periods'] == 2


def test_two_identical_calls_in_one_export_both_count(sandbox):
    dup = (D + dt.timedelta(days=20), '1:00 PM', P4, 3, 'OUTGOING', PLACES[1])
    scenario(sandbox, extra_calls=[dup, dup])
    sandbox.run('build_phone.py')
    pub = sandbox.read_json('phone/data/phone.json')
    i = (dup[0] - dt.date.fromisoformat(pub['start'])).days
    assert pub['day']['calls_out'][i] == 2


def test_capture_rate_from_the_call_log(sandbox):
    scenario(sandbox)
    sandbox.run('build_phone.py')
    cap = sandbox.read_json('phone/data/phone.json')['capture']
    jan = cap[0]
    assert jan['month'] == '2026-01' and jan['att_calls'] == 9 and jan['got_calls'] == 9 and jan['rate_calls'] == 1.0


def test_without_a_call_log(sandbox):
    scenario(sandbox, log=False)
    sandbox.run('build_phone.py')
    pub = sandbox.read_json('phone/data/phone.json')
    assert pub['log_window'] is None and pub['capture'] == []


def test_no_exports_exits(sandbox):
    r = sandbox.run('build_phone.py', check=False)
    assert r.returncode != 0 and 'no AT&T exports' in r.stderr
    assert not os.path.exists(sandbox.path('phone/data/phone.json'))


# ------------------------------------------------------------------ the privacy gate
def tamper(sandbox, number, alias):
    """Edit the private key by hand (as Jack might) so the alias for `number` carries something it must not."""
    p = sandbox.dpath('ATT', 'phone-people.json')
    key = json.load(open(p))
    key[number]['alias'] = alias
    json.dump(key, open(p, 'w'))


def refused(sandbox, what):
    before = sandbox.read_text('phone/data/phone.json')
    r = sandbox.run('build_phone.py', check=False)
    assert r.returncode != 0, f'gate let {what} through'
    assert 'PRIVACY GATE' in r.stderr
    assert sandbox.read_text('phone/data/phone.json') == before, 'public file changed after a refusal'
    return r.stderr


@pytest.fixture
def built(sandbox):
    scenario(sandbox)
    sandbox.run('build_phone.py')
    return sandbox


def test_gate_refuses_a_number_in_an_alias(built):
    tamper(built, P2, f'Neon {P1}')
    assert 'number' in refused(built, 'a bare number')


def test_gate_refuses_a_dashed_number_in_an_alias(built):
    tamper(built, P2, 'Neon ' + synth.dashed(num(9)))
    assert 'number pattern' in refused(built, 'a dashed number')


def test_gate_refuses_a_full_call_log_name(built):
    tamper(built, P2, NAMES[1])
    assert 'name:' in refused(built, 'a call-log name')


def test_gate_refuses_a_call_log_first_name_in_an_alias(built):
    """A hand-edited alias that carries a real first name ('Quintessa Otter') must be refused, even though the name is
    now one of the alias's own words. Only the generator's own adjectives and nouns are exempt."""
    tamper(built, P2, NAMES[0].split()[0] + ' Otter')
    assert 'name:' in refused(built, 'a first name inside an alias')


def test_gate_refuses_the_full_att_location(built):
    tamper(built, P2, PLACES[0])
    assert 'location' in refused(built, 'a location')


def test_gate_refuses_the_city_of_an_att_location(built):
    """AT&T's Location column is 'City, ST'. The city on its own ('Fernhollow Otter') must be refused too."""
    tamper(built, P2, PLACES[0].split(',')[0] + ' Otter')
    assert 'location' in refused(built, 'a city')


def test_gate_refuses_an_upper_case_city(built):
    tamper(built, P2, PLACES[1].split(',')[0].upper() + ' Otter')
    assert 'location' in refused(built, 'a city in capitals')


def test_gate_allows_generated_aliases_that_share_a_word_with_a_name(sandbox):
    """Generated aliases come from fixed word lists; a call-log contact who happens to be called 'Robin' must not block
    the build because some alias is 'Sweet Robin'."""
    scenario(sandbox)
    sandbox.run('build_phone.py')
    synth.call_log(sandbox.dpath('2026-01-Call-Log.xlsx'), [(D + dt.timedelta(days=i * 2), 19 * 60 + 31, 25 + i, 'Robin') for i in range(6)])
    tamper(sandbox, P2, 'Sweet Robin')
    r = sandbox.run('build_phone.py')
    assert 'Sweet Robin' in sandbox.read_text('phone/data/phone.json')
