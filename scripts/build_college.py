#!/usr/bin/env python3
"""Build college/data/college.json: UMaine 2015-2019 by semester, for COLLEGE//LOAD (college/).

    python3 scripts/build_college.py

Joins three things on the same semester calendar:
  1. the transcript (term GPA, credits, courses, honors) and the CV's roles, typed into scripts/config/college.json;
  2. an estimated weekly load per term: credits x hours_per_credit, plus each role's hours_per_week when the role
     overlaps the term by MIN_OVERLAP days or more (estimates; the weights live in the config);
  3. what the day trackers recorded in each term and each break: steps, flights, music, lifting, photos, Fortnite
     (meta-log/data/daily.json, already public).
A fall/spring term's "relative to load" score is its GPA minus the straight line fitted through all fall/spring terms
(GPA against load): above 0 = did better than the load predicts.

Inputs:  scripts/config/college.json, meta-log/data/daily.json (repo files)
Outputs: college/data/college.json
Privacy: public inputs only. The config holds grades, credits, course titles and roles; never a student ID,
         birthdate, address, phone, email or advisor name. The transcript and CV themselves stay in 'jsbv data'.
"""
import datetime as dt
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from lib.stats import mean  # noqa: E402

CONFIG = os.path.join(ROOT, 'scripts', 'config', 'college.json')
DAILY = os.path.join(ROOT, 'meta-log', 'data', 'daily.json')
OUT = os.path.join(ROOT, 'college', 'data', 'college.json')
MIN_OVERLAP = 30          # days a role must overlap a term to count toward its load
MIN_COVER = 0.5           # a tracker needs data on half the days of a span to report a value
MIN_COVER_LOG = 0.3       # the gym notebooks have gaps; a third of the days is enough (the page shows the days logged)

# (id, label, unit, dataset, metric, how): how = 'day' (mean per day), 'week' (sum per 7 days), 'sum'
METRICS = [
    ('steps', 'Steps', 'a day', 'move', 'steps', 'day'),
    ('flights', 'Flights climbed', 'a day', 'move', 'flights', 'day'),
    ('music', 'Listening', 'min a day', 'music', 'minutes', 'day'),
    ('plays', 'Plays', 'a day', 'music', 'plays', 'day'),
    ('lift', 'Training days', 'a week (days logged)', 'lifting', 'sessions', 'week'),
    ('sets', 'Sets lifted', 'a week (days logged)', 'lifting', 'sets', 'week'),
    ('photos', 'Photos taken', 'a day', 'photos', 'items', 'day'),
    ('fortnite', 'Fortnite levels', 'in span', 'fortnite', 'levels', 'sum'),
]
YEARS = [('freshman', 'Freshman', '2015-16'), ('sophomore', 'Sophomore', '2016-17'),
         ('junior', 'Junior', '2017-18'), ('senior', 'Senior', '2018-19')]
D = dt.date.fromisoformat


def month_span(a, b):
    """'YYYY-MM' .. 'YYYY-MM' -> first day of a, last day of b."""
    y, m = map(int, b.split('-'))
    last = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1))
    return D(a + '-01'), last


def overlap(a1, b1, a2, b2):
    return max(0, (min(b1, b2) - max(a1, a2)).days + 1)


def series_getter(daily):
    t0 = D(daily['start'])
    by = {(ds['id'], m['id']): (ds['offset'], m['v']) for ds in daily['datasets'] for m in ds['metrics']}

    def values(ds, metric, a, b):
        if (ds, metric) not in by:
            return []
        off, v = by[(ds, metric)]
        out = []
        for i in range((a - t0).days, (b - t0).days + 1):
            j = i - off
            out.append(v[j] if 0 <= j < len(v) else None)
        return out
    return values


def span_stats(values, a, b):
    n = (b - a).days + 1
    out = {}
    for mid, _label, _unit, ds, metric, how in METRICS:
        xs = [x for x in values(ds, metric, a, b) if x is not None]
        cover = len(xs) / n
        if not xs or cover < (MIN_COVER_LOG if ds == 'lifting' else MIN_COVER):
            out[mid] = {'v': None, 'days': len(xs)}
            continue
        if how == 'day':
            val = mean(xs)
        elif how == 'week':
            val = sum(xs) / len(xs) * 7
        else:
            val = sum(xs)
        out[mid] = {'v': round(val, 2), 'days': len(xs)}
    return out


def fit_line(pts):
    """Least squares y = a + b x."""
    n = len(pts)
    mx = sum(p[0] for p in pts) / n
    my = sum(p[1] for p in pts) / n
    sxx = sum((p[0] - mx) ** 2 for p in pts)
    b = sum((p[0] - mx) * (p[1] - my) for p in pts) / sxx if sxx else 0.0
    return my - b * mx, b


def ranks(v):
    order = sorted(range(len(v)), key=lambda i: v[i])
    r = [0.0] * len(v)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and v[order[j + 1]] == v[order[i]]:
            j += 1
        for k in range(i, j + 1):
            r[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return r


def spearman(x, y):
    pairs = [(a, b) for a, b in zip(x, y) if a is not None and b is not None]
    if len(pairs) < 5:
        return None, len(pairs)
    rx, ry = ranks([p[0] for p in pairs]), ranks([p[1] for p in pairs])
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    sxy = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    sx = sum((a - mx) ** 2 for a in rx) ** 0.5
    sy = sum((b - my) ** 2 for b in ry) ** 0.5
    return (round(sxy / (sx * sy), 2) if sx and sy else None), len(pairs)


def build(cfg, daily):
    values = series_getter(daily)
    hpc = cfg['hours_per_credit']
    roles = []
    for r in cfg['roles']:
        a, b = month_span(r['start'], r['end'])
        roles.append({**r, 'a': a.isoformat(), 'b': b.isoformat()})

    terms, cum_pts, cum_h, cum_cr = [], 0.0, 0.0, 0
    for t in cfg['terms']:
        a, b = D(t['start']), D(t['end'])
        cum_pts += t['points']
        cum_h += t['gpa_hours']
        credits = sum(c[2] for c in t['courses'])          # includes transfer credit taken abroad (Summer 2018)
        cum_cr += t['earned'] + (credits if t['attempted'] == 0 else 0)
        on = [r for r in roles if overlap(a, b, D(r['a']), D(r['b'])) >= MIN_OVERLAP]
        role_h = sum(r['hours_per_week'] for r in on)
        class_h = credits * hpc
        terms.append({
            'id': t['id'], 'label': t['label'], 'year': t['year'], 'season': t['season'], 'start': t['start'], 'end': t['end'],
            'gpa': t['gpa'], 'cum_gpa': round(cum_pts / cum_h, 3) if cum_h else None,
            'credits': credits, 'gpa_hours': t['gpa_hours'], 'cum_credits': cum_cr, 'tags': t['tags'],
            'courses': [{'code': c[0], 'title': c[1], 'cr': c[2], 'grade': c[3], **({'note': c[4]} if len(c) > 4 else {})} for c in t['courses']],
            'roles': [r['id'] for r in on], 'n_roles': len(on),
            'class_h': class_h, 'role_h': role_h, 'load_h': class_h + role_h,
            'days': (b - a).days + 1, 'data': span_stats(values, a, b),
        })

    # breaks: the gaps between consecutive terms
    breaks = []
    for p, q in zip(terms, terms[1:]):
        a, b = D(p['end']) + dt.timedelta(days=1), D(q['start']) - dt.timedelta(days=1)
        if (b - a).days >= 6:
            breaks.append({'id': f"{p['id']}-break", 'after': p['id'], 'start': a.isoformat(), 'end': b.isoformat(),
                           'days': (b - a).days + 1, 'data': span_stats(values, a, b)})

    main = [t for t in terms if t['season'] in ('fall', 'spring')]
    fa, fb = fit_line([(t['load_h'], t['gpa']) for t in main])
    for t in main:
        t['expected_gpa'] = round(fa + fb * t['load_h'], 3)
        t['vs_load'] = round(t['gpa'] - t['expected_gpa'], 3)

    links = []
    for mid, label, unit, *_ in METRICS:
        xs = [t['data'][mid]['v'] for t in main]
        rho, n = spearman(xs, [t['gpa'] for t in main])
        rl, _ = spearman(xs, [t['load_h'] for t in main])
        links.append({'id': mid, 'gpa_rho': rho, 'load_rho': rl, 'n': n})

    years = []
    for yid, label, span in YEARS:
        ts = [t for t in terms if t['year'] == yid]
        if not ts:
            continue
        h = sum(t['gpa_hours'] for t in ts)
        pts = sum(next(c for c in cfg['terms'] if c['id'] == t['id'])['points'] for t in ts)
        years.append({'id': yid, 'label': label, 'span': span, 'terms': [t['id'] for t in ts],
                      'gpa': round(pts / h, 3) if h else None, 'credits': sum(t['credits'] for t in ts),
                      'peak_load_h': max(t['load_h'] for t in ts)})

    return {
        'generated': dt.date.today().isoformat(),
        'school': cfg['school'], 'degree': cfg['degree'], 'conferred': cfg['conferred'], 'degree_gpa': cfg['degree_gpa'],
        'honors': cfg['honors'], 'thesis': cfg['thesis'], 'hours_per_credit': hpc, 'min_overlap_days': MIN_OVERLAP,
        'outside_credits': cfg['outside_credits'],
        'total_credits': cum_cr + sum(x['credits'] for x in cfg['outside_credits'] if not x.get('term')),
        'metrics': [{'id': m[0], 'label': m[1], 'unit': m[2], 'ds': m[3], 'm': m[4]} for m in METRICS],
        'years': years, 'terms': terms, 'breaks': breaks,
        'roles': [{k: r[k] for k in ('id', 'org', 'title', 'kind', 'a', 'b', 'hours_per_week')} for r in roles],
        'events': cfg['events'],
        'fit': {'a': round(fa, 4), 'b': round(fb, 5)}, 'links': links,
    }


def main():
    cfg = json.load(open(CONFIG))
    daily = json.load(open(DAILY))
    out = build(cfg, daily)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
        f.write('\n')
    print(f"college.json: {len(out['terms'])} terms, {len(out['roles'])} roles, fit GPA = {out['fit']['a']} + {out['fit']['b']} x load")


if __name__ == '__main__':
    main()
