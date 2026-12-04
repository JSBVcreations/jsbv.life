#!/usr/bin/env python3
"""The privacy check's newer rules catch what they should, on synthetic inputs only (this repo is public).

    python3 scripts/tests/test_privacy_rules.py

Planted values are assembled at run time, so this file never holds anything the check itself would flag.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from lib.privacy import Checker  # noqa: E402

RULES = {'keys': [], 'allow': [], 'private_ids': ['smoking', 'fitness_body']}
NEVER = [{'glob': 'JSBV meta/*'}, {'glob': '*astroseek*'}, {'glob': 'meta-log/data/private/*'}, {'glob': '.env*'}]


def kinds(fn):
    c = Checker(RULES, [])
    fn(c)
    return sorted(p['kind'] for p in c.out)


def fake(prefix, n, ch='A'):
    return prefix + ch * n


def test_secrets():
    planted = [fake('gh' + 'p_', 36), fake('AK' + 'IA', 16, 'Q'), fake('sk' + '-ant-', 40, 'x'), fake('AI' + 'za', 35, 'b'),
               fake('xo' + 'xb-', 20, '1'), fake('sk' + '_live_', 24, 'z'), '-----BEGIN ' + 'RSA PRIVATE KEY-----']
    for s in planted:
        got = kinds(lambda c: c.text('x.md', 'line 1', 'value ' + s + ' end'))
        assert got and all(k.startswith('secret: ') for k in got), (s[:6], got)
    assert kinds(lambda c: c.text('x.md', 'line 1', 'sk-short and ghp_tooShort')) == []


def test_gps():
    precise = '[' + '41.' + '12345' + ', -73.' + '54321' + ']'
    city = '[' + '41.' + '2795' + ', -72.' + '5984' + ']'
    assert kinds(lambda c: c.gps('a.json', precise)) == ['precise coordinates']
    assert kinds(lambda c: c.gps('a.json', city)) == []
    assert kinds(lambda c: c.gps('a.json', '[0.' + '38709927, 0.00000037]')) == []   # orbital elements, not a place


def test_private_dataset_as_own_file():
    assert kinds(lambda c: c.plain_private('meta-log/data/smoking.json', {'id': 'smoking', 'metrics': []})) == ['private dataset in plain form']
    assert kinds(lambda c: c.plain_private('any/where/fitness_body.json', {'rows': []})) == ['private dataset in plain form']
    assert kinds(lambda c: c.plain_private('meta-log/data/days/move.json', {'id': 'move'})) == []
    assert kinds(lambda c: c.plain_private('meta-log/data/daily.json', {'datasets': [{'id': 'smoking'}]})) == ['private dataset in plain form']


def test_never_paths():
    for f in ['JSBV meta/text.txt', 'img/chart_astroseek_1.png', 'meta-log/data/private/fitness_body.json', '.env.local']:
        assert kinds(lambda c: c.path(f, NEVER)) == ['never-commit path'], f
    assert kinds(lambda c: c.path('assets/core.js', NEVER)) == []
    assert kinds(lambda c: c.path('notes/call-' + '555-' + '010-' + '0199.txt', NEVER)) == ['phone number in file name']


if __name__ == '__main__':
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            fn()
            print('ok', name)
