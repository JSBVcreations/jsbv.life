"""Gaps the first test pass left open (PR 6), now closed:

- check_public finds IPv6 addresses and bare 10/11-digit US numbers, without flagging times, epoch stamps or code constants
- build_phone.py decodes only the columns it needs from the AT&T export and the call log
- build_step_song.py and build_eras.py stop cleanly on empty input and keep the files they would have replaced

Planted values are assembled at run time, so this file passes check_public itself.
"""
import datetime as dt
import json
import os

import pytest

import synth
from synth import NAMES, PLACES, num

MARK = 'zz-unread-' + 'marker'


def v6(*groups):
    return ':'.join(groups)


def bare(*parts):
    return ''.join(parts)


# ------------------------------------------------------------------ check_public: IPv6
@pytest.mark.parametrize('ip', [
    v6('2001', 'db8', '', '7'),                                           # compressed (documentation range)
    v6('2001', '0db8', '85a3', '0000', '0000', '8a2e', '0370', '7334'),   # full, eight groups
    v6('fe80', '', '1ff', 'fe23', '4567', '890a'),                        # link-local, compressed
    v6('', '', 'ffff', '.'.join(['198', '51', '100', '7'])),                                   # IPv4-mapped
    v6('2001', 'DB8', '1', '', ''),                                       # upper case, trailing ::
])
def test_ipv6_fails(sandbox, ip):
    sandbox.write_json('step-song/data/meta.json', {'artists': ['A', f'played from {ip}']})
    code, out = sandbox.check_public()
    assert code == 1 and 'IP address' in out and ip not in out


def test_ipv6_in_page_text_fails(sandbox):
    sandbox.write('docs/NOTES2.md', 'seen from ' + v6('2001', 'db8', '', '42'))
    code, out = sandbox.check_public()
    assert code == 1 and 'IP address' in out and 'line 1' in out


@pytest.mark.parametrize('text', [
    '23:59:59', '12:30', '07:15:00.250',                       # times
    'li::before', 'a::after', 'std::map', 'x[1::2]', 'a::b',   # CSS pseudo-elements, C++ scopes, slices
    v6('', '', '1'), v6('', ''),                               # loopback and unspecified say nothing about anyone
    'deadbeef:cafe',                                           # one colon is never an address
])
def test_things_that_are_not_ipv6_pass(sandbox, text):
    sandbox.write_json('meta-log/data/x.json', {'t': text})
    sandbox.write('assets/views/x.js', f"const t = '{text}';")
    code, out = sandbox.check_public()
    assert code == 0, out


# ------------------------------------------------------------------ check_public: bare 10-digit numbers
@pytest.mark.parametrize('value', [
    bare('207', '555', '0147'),          # 10 digits, no separators (555-01xx is the fiction block): slipped through before
    bare('1', '207', '555', '0147'),     # with the country code
    bare('+1', '207', '555', '0147'),
])
@pytest.mark.parametrize('where', ['json', 'md'])
def test_bare_phone_numbers_fail(sandbox, value, where):
    if where == 'json':
        sandbox.write_json('phone/data/phone.json', {'participants': [{'alias': 'Cosmic Otter', 'label': value}]})
    else:
        sandbox.write('docs/NOTES2.md', f'call {value} later')
    code, out = sandbox.check_public()
    assert code == 1 and 'phone number' in out and value not in out


def test_bare_phone_number_in_file_name_fails(sandbox):
    sandbox.write('photo-library/' + bare('207', '555', '0147') + '.txt', 'x')
    code, out = sandbox.check_public()
    assert code == 1 and 'phone number in file name' in out


@pytest.mark.parametrize('text', [
    bare('1733', '400', '000'),          # epoch seconds (start with 1, never a valid area code)
    bare('1733', '400', '000', '123'),   # epoch milliseconds (13 digits)
    bare('123', '456', '7890'),          # area code can't start with 1
    bare('207', '555', '0147', '0'),     # 11 digits not starting with 1
    bare('207', '123', '4567'),          # exchange can't start with 0 or 1
    'id_' + bare('207', '555', '0147'),  # inside an identifier
    'v' + bare('207', '555', '0147'),
    bare('207', '555', '0147') + '.25',  # a decimal
    bare('42949', '67296'),              # 2^32 in hashing code
    bare('21474', '83647'),              # 2^31 - 1 in random-number code
    bare('21661', '36261'),              # FNV-1a offset basis
])
def test_long_numbers_that_are_not_phones_pass(sandbox, text):
    sandbox.write_json('meta-log/data/x.json', {'t': text})
    sandbox.write('assets/views/x.js', f'const t = {text!r};')
    code, out = sandbox.check_public()
    assert code == 0, out


def test_numeric_json_values_are_not_checked(sandbox):
    """Only strings are scanned in JSON: a count that happens to have 10 digits is data, not a contact."""
    sandbox.write_json('meta-log/data/x.json', {'v': [int(bare('207', '555', '0147'))]})
    code, out = sandbox.check_public()
    assert code == 0, out


# ------------------------------------------------------------------ build_phone.py reads only the columns it needs
D = dt.date(2026, 1, 5)


def phone_inputs(sandbox, who_header='Person'):
    raw = sandbox.dpath('ATT', 'raw'); os.makedirs(raw, exist_ok=True)
    fmt = lambda d: d.strftime('%b %d, %Y')
    talk = [['Usage details: Talk'], ['Incoming/Outgoing', 'Date', 'Time', 'Contact', 'Location', 'Minutes', 'Type', 'Rate Note']]
    talk += [['OUTGOING', fmt(D + dt.timedelta(days=i)), '7:30 PM', synth.dashed(num(1)), PLACES[0], 20 + i, 'VOICE', f'{MARK} talk {i}']
             for i in range(5)]
    text = [['Usage details: Text'], ['Incoming/Outgoing', 'Date', 'Time', 'Contact', 'Type', 'Rate Note']]
    text += [['INCOMING', fmt(D + dt.timedelta(days=i)), '11:45 PM', synth.dashed(num(2)), 'SMS', f'{MARK} text {i}'] for i in range(5)]
    dat = [['Usage details: Data'], ['Date', 'Time', 'Usage (MB)', 'Rate Note']]
    dat += [[fmt(D + dt.timedelta(days=i)), '2:00 PM', 10 + i, f'{MARK} data {i}'] for i in range(5)]
    synth.write_xlsx(os.path.join(raw, 'ATT-usage-2026-01.xlsx'), {'Talk': talk, 'Text': text, 'Data': dat})
    log = [['Date', 'When', 'How Long', who_header, 'Notes', 'Mood']]
    log += [[synth.serial(D + dt.timedelta(days=i)), (19 * 60 + 31) / 1440, (20 + i) / 1440, NAMES[0], f'{MARK} note {i}', f'{MARK} mood']
            for i in range(5)]
    synth.write_xlsx(sandbox.dpath('2026-01-Call-Log.xlsx'), {'Call-List': log, 'Contacts': [['Person', 'Number'], [NAMES[1], MARK]]})


@pytest.mark.parametrize('who_header', ['Person', 'Who'])
def test_phone_decodes_only_the_columns_it_uses(sandbox, who_header):
    phone_inputs(sandbox, who_header)
    r, log = sandbox.spy('build_phone.py')
    assert log['exit'] == 0, r.stdout + r.stderr
    leaked = [v for v in log['decoded'] if MARK in v]
    assert not leaked, f'{len(leaked)} unused cells were decoded'
    assert not any(part.endswith('sheet3.xml') and book.endswith('Call-Log.xlsx') for book, part in log['zip_parts'])
    # the call log still matched by name, whichever header the log uses
    with open(sandbox.dpath('ATT', 'phone-records.csv'), encoding='utf-8') as f:
        rows = f.read()
    assert rows.count(',yes') + rows.count(',segment') >= 5
    assert MARK not in rows + sandbox.public_text()


def test_phone_minutes_and_numbers_survive_the_column_reader(sandbox):
    """Integer cells come back as ints (as before), so a number stored as a number still normalises to 10 digits."""
    phone_inputs(sandbox)
    raw = sandbox.dpath('ATT', 'raw', 'ATT-usage-2026-01.xlsx')
    os.remove(raw)
    talk = [['Usage details: Talk'], ['Incoming/Outgoing', 'Date', 'Time', 'Contact', 'Location', 'Minutes']]
    talk += [['OUTGOING', (D + dt.timedelta(days=i)).strftime('%b %d, %Y'), '7:30 PM', int(num(1)), PLACES[0], 20 + i] for i in range(5)]
    synth.write_xlsx(raw, {'Talk': talk, 'Text': [['Usage details: Text']], 'Data': [['Usage details: Data'], ['Date', 'Time', 'Usage (MB)'],
                                                                                    [D.strftime('%b %d, %Y'), '1:00 PM', 5]]})
    sandbox.run('build_phone.py')
    with open(sandbox.dpath('ATT', 'phone-records.csv'), encoding='utf-8') as f:
        nums = {line.split(',')[4] for line in f.read().splitlines()[1:]}
    assert nums == {num(1)}


# ------------------------------------------------------------------ empty input keeps the last good output
def test_step_song_with_no_plays_exits_cleanly_and_keeps_old_files(sandbox, tmp_path):
    from world import write_health_for_step_song
    sp = tmp_path / 'spotify'; sp.mkdir()
    (sp / 'Streaming_History_Audio_2026.json').write_text('[]')
    hs = tmp_path / 'health'; write_health_for_step_song(str(hs))
    old = sandbox.write_json('step-song/data/meta.json', {'keep': 'me'})
    r = sandbox.run('build_step_song.py', sp, hs, sandbox.path('step-song/data'), check=False)
    assert r.returncode != 0 and 'no plays' in r.stderr and 'Traceback' not in r.stderr
    assert json.load(open(old)) == {'keep': 'me'}


def test_step_song_with_no_health_files_says_which(sandbox, tmp_path):
    sp = tmp_path / 'spotify'; sp.mkdir()
    hs = tmp_path / 'health'; hs.mkdir()
    r = sandbox.run('build_step_song.py', sp, hs, sandbox.path('step-song/data'), check=False)
    assert r.returncode != 0 and 'STEPS' in r.stderr and 'Traceback' not in r.stderr


def test_eras_with_no_plays_exits_cleanly_and_keeps_old_file(sandbox):
    sandbox.write_json('step-song/data/meta.json', {'start': '2016-01-01', 'artists': ['A'], 'tracks': [['t', 0, 'al', 200, 0]]})
    sandbox.write_json('step-song/data/plays-2026.json', [])
    old = sandbox.write_json('step-song/data/eras.json', {'keep': 'me'})
    r = sandbox.run('build_eras.py', check=False)
    assert r.returncode != 0 and 'no plays' in r.stderr and 'Traceback' not in r.stderr
    assert json.load(open(old)) == {'keep': 'me'}


def test_eras_with_one_play(sandbox):
    sandbox.write_json('step-song/data/meta.json', {'start': '2016-01-01', 'artists': ['A'], 'tracks': [['t', 0, 'al', 200, 0]]})
    sandbox.write_json('step-song/data/plays-2016.json', [3, 600, 180, 0, 0])
    sandbox.run('build_eras.py')
    e = sandbox.read_json('step-song/data/eras.json')
    assert e['months'] == ['2016-01'] and e['total'] == [3] and e['artists'][0]['peak'] == '2016-01'
