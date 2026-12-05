"""COLLEGE//LOAD (build_college.py): term load, cumulative GPA, tracker means, and the config's privacy line."""
import json
import os
import re

import build_college as bc

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def term(tid, season, start, end, gpa, credits, year='freshman'):
    return {'id': tid, 'label': tid, 'year': year, 'season': season, 'start': start, 'end': end, 'gpa': gpa,
            'gpa_hours': credits, 'attempted': credits, 'earned': credits, 'points': gpa * credits, 'tags': [],
            'courses': [['X 101', 'Synthetic', credits, 'A']]}


def config():
    return {'school': 'S', 'degree': 'D', 'conferred': '2016-05-10', 'degree_gpa': 3.0, 'honors': [], 'thesis': 'T',
            'hours_per_credit': 3, 'outside_credits': [{'kind': 'AP', 'label': 'AP', 'credits': 3}],
            'terms': [term('f', 'fall', '2015-09-01', '2015-12-15', 2.0, 12),
                      term('s', 'spring', '2016-01-20', '2016-05-10', 4.0, 16),
                      term('f2', 'fall', '2016-09-01', '2016-12-15', 3.0, 15, 'sophomore')],
            'roles': [{'id': 'job', 'org': 'O', 'title': 'T', 'kind': 'job', 'start': '2016-01', 'end': '2016-02', 'hours_per_week': 10},
                      {'id': 'brief', 'org': 'O', 'title': 'T', 'kind': 'member', 'start': '2015-12', 'end': '2015-12', 'hours_per_week': 5}],
            'events': []}


def daily():
    # steps every day from 2015-09-01 for 500 days: 1000 in fall 2015, 3000 after
    t0 = '2015-01-01'
    off = 243                                                   # 2015-09-01
    v = [1000 if i < 106 else 3000 for i in range(500)]
    return {'start': t0, 'datasets': [{'id': 'move', 'offset': off, 'metrics': [{'id': 'steps', 'v': v}, {'id': 'flights', 'v': [None] * 500}]}]}


def test_load_overlap_and_cumulative_gpa():
    out = bc.build(config(), daily())
    f, s, f2 = out['terms']
    assert f['roles'] == []                                     # 15 days of December overlap: under the 30-day rule
    assert s['roles'] == ['job'] and s['load_h'] == 16 * 3 + 10
    assert f['class_h'] == 36 and f['load_h'] == 36
    assert s['cum_gpa'] == round((24 + 64) / 28, 3)
    assert out['total_credits'] == 12 + 16 + 15 + 3


def test_tracker_means_and_missing_stay_missing():
    out = bc.build(config(), daily())
    f, s, _ = out['terms']
    assert f['data']['steps']['v'] == 1000 and s['data']['steps']['v'] == 3000
    assert f['data']['flights']['v'] is None                    # no data is not zero
    assert out['breaks'] and out['breaks'][0]['after'] == 'f'


def test_fit_line_passes_through_two_points():
    a, b = bc.fit_line([(0, 1.0), (10, 2.0)])
    assert round(a, 6) == 1.0 and round(b, 6) == 0.1


def test_real_config_has_no_personal_details():
    cfg = json.load(open(os.path.join(REPO, 'scripts', 'config', 'college.json')))
    raw = json.dumps({k: v for k, v in cfg.items() if k != 'how'})   # the 'how' note names what is left out
    assert not re.search(r'\b\d{7}\b', raw), 'a 7-digit number (student ID?)'
    assert 'birth' not in raw.lower() and '@' not in raw
    assert not re.search(r'\(\d{3}\)\s*\d{3}-\d{4}', raw)
    assert all(set(r) <= {'id', 'org', 'title', 'kind', 'start', 'end', 'hours_per_week'} for r in cfg['roles'])
