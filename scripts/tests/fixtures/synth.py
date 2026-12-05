"""Synthetic exports shaped like the real ones, for builder tests. Every value is invented. Never add real data here:
this repo is public. Names come from NAMES below (made up), places from PLACES (fictional towns), numbers are 555-01xx.

Each writer takes a folder (or path) and returns what it wrote.
"""
import csv
import datetime as dt
import json
import os

from xlsx_writer import serial, write_xlsx

NAMES = ['Quintessa Marlowe', 'Bram Okonkwo-Vale', 'Ilse Tavernier', 'Dov Penhallow']
PLACES = ['Fernhollow, ZZ', 'Quillmouth, ZZ']


def num(i):
    """A fictional 10-digit number (555-01xx block), as bare digits."""
    return '555' + '0100' + f'{100 + i:03d}'


def dashed(n):
    return '-'.join([n[:3], n[3:6], n[6:]])


# ------------------------------------------------------------------ AT&T usage export + the hand-kept call log
def att_usage(path, calls=(), texts=(), data=()):
    """calls: (date, 'H:MM AM', number, minutes, direction 'INCOMING'|'OUTGOING', location)
       texts: (date, 'H:MM PM', number, type 'SMS'|'MMS', direction)      data: (date, time, MB)"""
    fmt = lambda d: d.strftime('%b %d, %Y')
    talk = [['Usage details: Talk'], ['Incoming/Outgoing', 'Date', 'Time', 'Contact', 'Location', 'Minutes', 'Type']]
    talk += [[dr, fmt(d), t, dashed(n) if n.isdigit() and len(n) == 10 else n, loc, m, 'VOICE'] for d, t, n, m, dr, loc in calls]
    text = [['Usage details: Text'], ['Incoming/Outgoing', 'Date', 'Time', 'Contact', 'Type']]
    text += [[dr, fmt(d), t, dashed(n) if n.isdigit() and len(n) == 10 else n, ty] for d, t, n, ty, dr in texts]
    dat = [['Usage details: Data'], ['Date', 'Time', 'Usage (MB)']]
    dat += [[fmt(d), t, mb] for d, t, mb in data]
    hot = [['Usage details: Hotspot'], ['Date', 'Time', 'Usage (MB)'], [fmt(dt.date(2026, 1, 2)), '1:00 PM', 99999]]
    return write_xlsx(path, {'Talk': talk, 'Text': text, 'Data': dat, 'Hotspot': hot})


def call_log(path, rows):
    """rows: (date, start minute of day, length minutes, person). Stored the way the workbook does: serial day, day fractions."""
    out = [['Date', 'When', 'How Long', 'Person', 'Notes']]
    out += [[serial(d), st / 1440, ln / 1440, who, 'private note about ' + who] for d, st, ln, who in rows]
    return write_xlsx(path, {'Call-List': out, 'Contacts': [['Person', 'Number'], [NAMES[0], dashed(num(1))]]})


# ------------------------------------------------------------------ Apple Health (HealthView hourly CSVs)
HV_LABELS = ['STEPS', 'DISTANCE (R+W)', 'FLIGHTS CLIMBED', 'EXERCISE MINUTES', 'RESTING HEART RATE', 'WALKING HEART RATE',
             'HEART RATE VARIABILITY', 'HEART RATE', 'SLEEP']
NEVER_READ = ['BLOOD OXYGEN', 'BODY TEMPERATURE', 'ACTIVE ENERGY', 'STAND HOURS', 'RESPIRATORY RATE']


def healthview(folder, start, days, cell, labels=HV_LABELS + NEVER_READ, end_name=None):
    """One CSV per label: title row, header row, then 'm/d/yy' + 24 hourly cells from cell(label, date, hour) -> str."""
    os.makedirs(folder, exist_ok=True)
    end = start + dt.timedelta(days=days - 1)
    tag = end_name or end.strftime('%m-%d-%Y')
    for lab in labels:
        p = os.path.join(folder, f'HealthView_{lab}_{tag}.csv')
        with open(p, 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f)
            w.writerow([f'{lab} export'])
            w.writerow(['Date'] + [f'{h}:00' for h in range(24)])
            for i in range(days):
                d = start + dt.timedelta(days=i)
                w.writerow([f'{d.month}/{d.day}/{d.year % 100:02d}'] + [cell(lab, d, h) for h in range(24)])
    return folder


def default_cell(lab, d, h):
    """A plausible day: steps in daytime hours, sleep 0-6 and 23, heart rate as ranges."""
    k = d.toordinal()
    if lab == 'STEPS': return str(300 + (k * 37 + h * 11) % 900) if 7 <= h <= 21 else ''
    if lab == 'DISTANCE (R+W)': return f'{0.15 + ((k + h) % 5) * 0.05:.2f}' if 7 <= h <= 21 else ''
    if lab == 'FLIGHTS CLIMBED': return str((k + h) % 3) if 8 <= h <= 20 else ''
    if lab == 'EXERCISE MINUTES': return '1h 5m' if h == 17 and k % 2 else ('25m' if h == 7 else '')
    if lab == 'RESTING HEART RATE': return str(50 + k % 6) if h == 0 else ''
    if lab == 'WALKING HEART RATE': return str(95 + k % 9) if h == 12 else ''
    if lab == 'HEART RATE VARIABILITY': return f'{40 + k % 20} - {60 + k % 20}' if h in (3, 4) else ''
    if lab == 'HEART RATE': return f'{48 + h % 7} - {100 + h}' if 1 <= h <= 22 else ''
    if lab == 'SLEEP': return '55m' if h < 6 else ('40m' if h == 23 else '')
    return '999'                       # the never-read files hold a value that would stand out


# ------------------------------------------------------------------ Spotify Extended Streaming History
def spotify(folder, plays, year_tag='2016-2026'):
    """plays: (utc datetime of END, seconds played, track, artist, album, uri, extras dict)."""
    os.makedirs(folder, exist_ok=True)
    rows = []
    for end, secs, tr, ar, al, uri, extra in plays:
        r = {'ts': end.strftime('%Y-%m-%dT%H:%M:%SZ'), 'platform': 'ios', 'ms_played': int(secs * 1000), 'conn_country': 'US',
             'master_metadata_track_name': tr, 'master_metadata_album_artist_name': ar, 'master_metadata_album_album_name': al,
             'spotify_track_uri': uri, 'reason_start': 'trackdone', 'reason_end': 'trackdone' if secs >= 120 else 'fwdbtn',
             'shuffle': False, 'skipped': secs < 30, 'offline': False, 'offline_timestamp': None, 'incognito_mode': False}
        r.update(extra or {})
        rows.append(r)
    p = os.path.join(folder, f'Streaming_History_Audio_{year_tag}_0.json')
    with open(p, 'w', encoding='utf-8') as f: json.dump(rows, f)
    return p


# ------------------------------------------------------------------ small hand-kept logs
def write_csv(path, rows):
    with open(path, 'w', newline='', encoding='utf-8') as f: csv.writer(f).writerows(rows)
    return path
