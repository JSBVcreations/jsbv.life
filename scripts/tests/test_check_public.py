"""scripts/check_public.py + lib/privacy.py: every rule in scripts/config/public-check.json, and planted private values.

Each test builds a small sandbox repo, plants one thing, and checks the privacy check fails on it (exit 1, the right
kind, the right file) without printing the value itself.
"""
import json
import os

import pytest

from conftest import REPO, fake_email, fake_ip, fake_phone

RULES = json.load(open(os.path.join(REPO, 'scripts', 'config', 'public-check.json'), encoding='utf-8'))


def test_clean_repo_passes(sandbox):
    sandbox.write_json('meta-log/data/days/move.json', {'id': 'move', 'metrics': [{'id': 'steps', 'v': [1, 2, 3]}]})
    sandbox.write('index.html', '<p>Steps 12,345 on 2026-11-02 at 07:15</p>')
    code, out = sandbox.check_public()
    assert code == 0, out
    assert 'clean' in out


# ------------------------------------------------------------------ text patterns
@pytest.mark.parametrize('value', [
    fake_phone(),                                   # dashes
    fake_phone(sep='.'),                            # dots
    fake_phone(sep=' '),                            # spaces
    '(' + '555' + ') ' + '010' + '-' + '0147',      # area code in brackets
    '+1 ' + fake_phone(),                           # country code
    '1-' + fake_phone(),
])
def test_phone_numbers_in_json_fail(sandbox, value):
    sandbox.write_json('phone/data/phone.json', {'participants': [{'alias': 'Cosmic Otter', 'label': value}]})
    code, out = sandbox.check_public()
    assert code == 1
    assert 'phone number' in out and 'phone/data/phone.json' in out
    assert value not in out, 'the report must never print the matched value'


@pytest.mark.parametrize('rel,content', [
    ('docs/NOTES2.md', 'call me on {v}'),
    ('trail/index.html', '<span>{v}</span>'),
    ('assets/views/x.js', "const n = '{v}';"),
])
def test_phone_numbers_in_page_text_fail(sandbox, rel, content):
    v = fake_phone()
    sandbox.write(rel, content.format(v=v))
    code, out = sandbox.check_public()
    assert code == 1 and 'phone number' in out and rel in out
    assert 'line 1' in out


def test_email_fails(sandbox):
    v = fake_email('someone.else', 'mail.example.test')
    sandbox.write_json('meta-log/data/watch.json', {'note': f'sent by {v}'})
    code, out = sandbox.check_public()
    assert code == 1 and 'email address' in out and v not in out


@pytest.mark.parametrize('ip', [fake_ip(), fake_ip('10', '0', '0', '1'), fake_ip('192', '168', '1', '254'), fake_ip('8', '8', '8', '8')])
def test_ipv4_fails(sandbox, ip):
    sandbox.write_json('step-song/data/meta.json', {'artists': ['A', f'played from {ip}']})
    code, out = sandbox.check_public()
    assert code == 1 and 'IP address' in out and ip not in out


@pytest.mark.parametrize('text', ['version 1.2.3.4.5', '2026.11.30', '3.14159', '1.2.3', '256.1.1.1'])
def test_things_that_are_not_ips_pass(sandbox, text):
    sandbox.write_json('meta-log/data/x.json', {'t': text})
    code, out = sandbox.check_public()
    assert code == 0, out


def test_dates_times_and_counts_are_not_phone_numbers(sandbox):
    sandbox.write_json('meta-log/data/x.json', {'d': '2026-11-30', 't': '23:59:59', 'n': '12,345,678', 'v': [5550100147, 1234567]})
    code, out = sandbox.check_public()
    assert code == 0, out


def test_value_in_a_json_key_is_checked(sandbox):
    sandbox.write_json('meta-log/data/x.json', {'by_person': {fake_phone(): 3}})
    code, out = sandbox.check_public()
    assert code == 1 and 'phone number' in out and '(key)' in out


def test_nested_lists_are_walked(sandbox):
    sandbox.write_json('meta-log/data/x.json', {'a': [[{'b': [[fake_email()]]}]]})
    code, out = sandbox.check_public()
    assert code == 1 and 'email address' in out and '.a[][].b[][]' in out


# ------------------------------------------------------------------ raw-export keys (every key in the rules)
@pytest.mark.parametrize('key', RULES['keys'])
def test_every_raw_export_key_fails(sandbox, key):
    sandbox.write_json('step-song/data/plays-2026.json', [{'ts': '2026-01-01T00:00:00Z', key: 'x'}])
    code, out = sandbox.check_public()
    assert code == 1, f'{key} was not flagged'
    assert 'raw-export key' in out and 'step-song/data/plays-2026.json' in out


@pytest.mark.parametrize('key', ['IP_ADDR', 'Description', 'Latitude'])
def test_raw_export_keys_match_any_case(sandbox, key):
    sandbox.write_json('pct-training/data/activities.json', {'activities': [{'name': 'Loop', key: 'x'}]})
    code, out = sandbox.check_public()
    assert code == 1 and 'raw-export key' in out


def test_spotify_raw_row_fails_on_several_counts(sandbox):
    """A raw Streaming_History row copied into the site: IP, user agent, username and country all flagged."""
    row = {'ts': '2019-07-01T12:00:00Z', 'username': 'someuser', 'platform': 'iOS', 'ms_played': 200000,
           'conn_country': 'US', 'ip_addr': fake_ip(), 'ip_addr_decrypted': fake_ip('198', '51', '100', '4'),
           'user_agent_decrypted': 'unknown', 'master_metadata_track_name': 'Song', 'spotify_track_uri': 'spotify:track:0000'}
    sandbox.write_json('trail/data/trail-radio.json', {'tracks': [row]})
    code, out = sandbox.check_public()
    assert code == 1
    for k in ('ip_addr', 'ip_addr_decrypted', 'conn_country', 'user_agent_decrypted', 'username'):
        assert f'.tracks[].{k}' in out
    assert 'IP address' in out


def test_strava_polyline_and_description_fail(sandbox):
    sandbox.write_json('pct-training/data/activities.json', {'activities': [
        {'date': '2026-11-01', 'name': 'Loop', 'miles': 3.7, 'description': 'went with a friend', 'map': {'summary_polyline': 'abc'},
         'start_latlng': [41.0, -72.0]}]})
    code, out = sandbox.check_public()
    assert code == 1
    for k in ('description', 'map', 'summary_polyline', 'start_latlng'):
        assert f'.{k}' in out


def test_watched_with_key_fails(sandbox):
    sandbox.write_json('meta-log/data/watch-titles.json', {'titles': [{'t': 'A Film', 'watched_with': 'someone'}]})
    code, out = sandbox.check_public()
    assert code == 1 and 'watched_with' in out


# ------------------------------------------------------------------ private datasets in plain form
@pytest.mark.parametrize('ds', ['smoking', 'fitness_body'])
def test_private_dataset_in_daily_json_fails(sandbox, ds):
    sandbox.write_json('meta-log/data/daily.json', {'start': '2015-01-01', 'datasets': [{'id': 'move'}, {'id': ds}]})
    code, out = sandbox.check_public()
    assert code == 1 and 'private dataset in plain form' in out and 'daily.json' in out


@pytest.mark.parametrize('ds', ['smoking', 'fitness_body'])
def test_private_dataset_shard_fails(sandbox, ds):
    sandbox.write_json(f'meta-log/data/days/{ds}.json', {'id': ds, 'metrics': []})
    code, out = sandbox.check_public()
    assert code == 1 and 'private dataset in plain form' in out


def test_private_dataset_in_summary_fails(sandbox):
    sandbox.write_json('meta-log/data/summary.json', {'datasets': [{'id': 'smoking'}]})
    code, out = sandbox.check_public()
    assert code == 1 and 'private dataset in plain form' in out


def test_public_dataset_shard_passes(sandbox):
    sandbox.write_json('meta-log/data/days/water.json', {'id': 'water', 'metrics': []})
    assert sandbox.check_public()[0] == 0


def test_private_dir_is_gitignored_so_plain_copies_there_pass(sandbox):
    """meta-log/data/private/ is where builders put plain copies; git never commits it, so the check skips it."""
    sandbox.write_json('meta-log/data/private/smoking.json', {'id': 'smoking', 'note': fake_phone()})
    assert sandbox.check_public()[0] == 0


def test_sealed_file_is_skipped(sandbox):
    """private.enc.json is ciphertext (base64 can look like anything); it is in the rules' skip list."""
    assert 'meta-log/data/private.enc.json' in RULES['skip']
    sandbox.write_json('meta-log/data/private.enc.json', {'v': 1, 'ct': fake_ip() + ' ' + fake_phone()})
    assert sandbox.check_public()[0] == 0


# ------------------------------------------------------------------ raw files git would commit
@pytest.mark.parametrize('name', ['export.csv', 'Writing-Log.xlsx', 'jsbv.sqlite', 'store.db', 'epic.pdf', 'x.zip', 'log.numbers', 'a.xlsm'])
def test_raw_export_files_fail_even_if_forced_past_gitignore(sandbox, name):
    sandbox.write(f'meta-log/data/{name}', 'x')
    sandbox.git('add', '-f', f'meta-log/data/{name}')
    code, out = sandbox.check_public()
    assert code == 1 and 'raw export or database file' in out and name in out


def test_gitignored_raw_files_are_not_committable(sandbox):
    sandbox.write('Writing-Log.xlsx', 'x')
    sandbox.write('ATT-2026/usage.json', json.dumps({'number': fake_phone()}))
    assert sandbox.check_public()[0] == 0


def test_invalid_json_is_reported(sandbox):
    sandbox.write('meta-log/data/broken.json', '{"a": ')
    code, out = sandbox.check_public()
    assert code == 1 and 'not valid JSON' in out


# ------------------------------------------------------------------ the private phone key on this machine
def plant_people(sandbox, people):
    os.makedirs(sandbox.dpath('ATT'), exist_ok=True)
    with open(sandbox.dpath('ATT', 'phone-people.json'), 'w', encoding='utf-8') as f:
        json.dump(people, f)


def test_call_log_numbers_and_names_from_the_key_fail(sandbox):
    num = '555' + '0100' + '163'
    plant_people(sandbox, {num: {'alias': 'Velvet Heron', 'name': 'Quintessa Marlowe', 'name_votes': {'Quin': 2}}})
    sandbox.write_json('meta-log/data/a.json', {'x': f'id {num}'})                       # bare digits: only the key catches this
    sandbox.write_json('meta-log/data/b.json', {'x': 'with Quintessa Marlowe'})
    sandbox.write_json('meta-log/data/c.json', {'x': 'Quin said hi'})
    code, out = sandbox.check_public()
    assert code == 1
    assert out.count('call-log number') == 1 and 'meta-log/data/a.json' in out
    assert out.count('call-log name') == 2
    assert num not in out and 'Quintessa' not in out


def test_key_names_match_whole_words_only(sandbox):
    plant_people(sandbox, {'5550100163': {'alias': 'Velvet Heron', 'name': 'Rowan'}})
    sandbox.write_json('meta-log/data/a.json', {'x': 'Rowanberry jam; Brownstone'})
    assert sandbox.check_public()[0] == 0


def test_short_names_and_short_codes_in_the_key_are_ignored(sandbox):
    plant_people(sandbox, {'72975': {'alias': 'Faded Kite', 'name': 'Al'}, 'email:' + fake_email('bot'): {'alias': 'Hazy Owl'}})
    sandbox.write_json('meta-log/data/a.json', {'x': 'Al 72975 bot'})
    assert sandbox.check_public()[0] == 0


def test_broken_key_file_is_ignored_not_fatal(sandbox):
    os.makedirs(sandbox.dpath('ATT'), exist_ok=True)
    with open(sandbox.dpath('ATT', 'phone-people.json'), 'w') as f: f.write('{not json')
    assert sandbox.check_public()[0] == 0


# ------------------------------------------------------------------ allow rules
def test_allow_rule_by_sha_and_kind(sandbox):
    import sys
    sys.path.insert(0, sandbox.path('scripts'))
    from lib.privacy import digest
    v = fake_phone('555', '010', '0199')
    rules = dict(RULES); rules['allow'] = RULES['allow'] + [{'file': 'step-song/data/*.json', 'kind': 'phone number', 'sha': digest(v), 'why': 'test'}]
    sandbox.write_json('scripts/config/public-check.json', rules)
    sandbox.write_json('step-song/data/meta.json', {'artists': [v]})
    assert sandbox.check_public()[0] == 0
    # same value in another file, or another value in the same file: still flagged
    sandbox.write_json('meta-log/data/x.json', {'a': v})
    sandbox.write_json('step-song/data/meta.json', {'artists': [v, fake_phone('555', '010', '0123')]})
    code, out = sandbox.check_public()
    assert code == 1 and out.count('phone number') == 2


def test_allow_rule_by_key(sandbox):
    rules = dict(RULES); rules['allow'] = [{'file': 'meta-log/data/x.json', 'kind': 'raw-export key', 'key': 'description', 'why': 'test'}]
    sandbox.write_json('scripts/config/public-check.json', rules)
    sandbox.write_json('meta-log/data/x.json', {'ds': {'description': 'a dataset blurb'}})
    assert sandbox.check_public()[0] == 0
    sandbox.write_json('meta-log/data/y.json', {'ds': {'description': 'a dataset blurb'}})
    assert sandbox.check_public()[0] == 1


def test_allow_rule_with_wrong_kind_does_not_apply(sandbox):
    v = fake_email()
    import hashlib
    rules = dict(RULES); rules['allow'] = [{'file': '*', 'kind': 'phone number', 'sha': hashlib.sha256(v.encode()).hexdigest()[:12]}]
    sandbox.write_json('scripts/config/public-check.json', rules)
    sandbox.write_json('meta-log/data/x.json', {'a': v})
    assert sandbox.check_public()[0] == 1


def test_shipped_allow_rules_never_spell_out_a_value():
    for a in RULES['allow']:
        assert 'text' not in a or len(a['text']) < 4
        assert a.get('why'), a


# ------------------------------------------------------------------ files argument, report, git failures
def test_named_files_only(sandbox):
    sandbox.write_json('meta-log/data/bad.json', {'a': fake_email()})
    sandbox.write_json('meta-log/data/good.json', {'a': 1})
    code, out = sandbox.check_public('meta-log/data/good.json')
    assert code == 0, out
    code, out = sandbox.check_public('meta-log/data/bad.json')
    assert code == 1


def test_report_lists_at_most_40_and_counts_the_rest(sandbox):
    sandbox.write_json('meta-log/data/x.json', {'a': [fake_email(f'u{i}') for i in range(45)]})
    code, out = sandbox.check_public()
    assert code == 1 and 'PRIVACY CHECK: 45 problems' in out and '... and 5 more' in out


def test_no_git_never_reports_clean(sandbox, tmp_path):
    import shutil
    shutil.rmtree(sandbox.path('.git'))
    sandbox.env['GIT_CEILING_DIRECTORIES'] = str(tmp_path)
    code, out = sandbox.check_public()
    assert code != 0 and 'clean' not in out


# ------------------------------------------------------------------ this test suite itself
def test_the_test_suite_passes_the_privacy_check():
    """Every file under scripts/tests is public too: planted values must be built at run time, never written out."""
    import subprocess, sys
    files = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard', 'scripts/tests'], cwd=REPO, capture_output=True,
                           text=True).stdout.split()
    assert files, 'run from a git checkout'
    r = subprocess.run([sys.executable, os.path.join(REPO, 'scripts', 'check_public.py'), *files], cwd=REPO, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout
