"""One synthetic world for the end-to-end test: raw exports for every builder, run in the order update.py uses, inside a
sandbox repo. Every value is invented. PLANTED collects what must never reach a public file.

    from world import build_world
    planted = build_world(sandbox)          # runs every builder; raises with the builder's output if one fails
"""
import datetime as dt
import json
import os

import synth
from synth import NAMES, PLACES, healthview, num, write_csv
from xlsx_writer import serial, write_xlsx

AT0 = dt.date(2019, 6, 15)
AT_DAYS = 146                                     # 2019-06-15 .. 2019-11-07 (the trip window build_step_song.py knows)
NOW0 = dt.date(2026, 9, 27)                       # a recent stretch: health export, Strava, logs
NOW_DAYS = 67                                     # .. 2026-12-02 (crosses the Nov 1 clock change)
SECRET = 'PLANTED-' + 'Z3R'


def at_log_rows():
    """A whole southbound AT in 146 days: Katahdin climb on day 0, zeros, one skip, the 26-hour finish folded."""
    rows, mile, cum = [], -5.0, 0.0
    for i in range(AT_DAYS):
        d = AT0 + dt.timedelta(days=i)
        if d == dt.date(2019, 9, 4):
            a, b, mode, hiked = 1166.7, 1257.8, 'Skipped', 0
        elif i % 9 == 8:
            a, b, mode, hiked = mile, mile, 'Zero', 0
        elif d == dt.date(2019, 11, 7):
            a, b, mode, hiked = mile, 2201.0, 'Hiked', 2201.0 - mile
        else:
            step = 5.0 if i == 0 else (8.0 if i % 9 == 7 else 17.5)
            a, b, mode, hiked = mile, min(2195.0, mile + step), 'Hiked', min(2195.0, mile + step) - mile
        if mode == 'Skipped':
            mile = 1257.8
        else:
            mile = b
        cum += hiked
        rows.append([i, f'{d.month}/{d.day}', None, round(a, 1), round(b, 1), mode, round(b - a, 1), round(hiked, 1), round(cum, 1),
                     f'Shelter {i}', None])
    return rows


def at_miles_by_date():
    return {AT0 + dt.timedelta(days=r[0]): r[7] for r in at_log_rows()}


def write_health_for_step_song(folder):
    """HealthView STEPS / FLIGHTS / DISTANCE for the trip (phone miles ~= log miles) and the recent stretch."""
    miles = at_miles_by_date()
    def cell(lab, d, h):
        if d in miles:
            m = miles[d]
            if not 8 <= h <= 17 or not m: return '120' if lab == 'STEPS' and 7 <= h <= 21 else ''
            per = m / 10
            return {'STEPS': str(int(per * 2100)), 'DISTANCE (R+W)': f'{per:.3f}', 'FLIGHTS CLIMBED': str(int(per * 4))}[lab]
        return synth.default_cell(lab, d, h) if lab in ('STEPS', 'DISTANCE (R+W)', 'FLIGHTS CLIMBED') else ''
    healthview(folder, AT0 - dt.timedelta(days=130), AT_DAYS + 160, cell, labels=['STEPS', 'DISTANCE (R+W)', 'FLIGHTS CLIMBED'], end_name='2019')
    # step_song globs *STEPS*.csv and takes the first file, so the recent days live in the same files
    later = os.path.join(folder, '_later')
    healthview(later, NOW0, NOW_DAYS, synth.default_cell, labels=['STEPS', 'DISTANCE (R+W)', 'FLIGHTS CLIMBED'], end_name='2026')
    for lab in ('STEPS', 'DISTANCE (R+W)', 'FLIGHTS CLIMBED'):
        extra = open(os.path.join(later, f'HealthView_{lab}_2026.csv')).read().splitlines()[2:]
        with open(os.path.join(folder, f'HealthView_{lab}_2019.csv'), 'a') as f:
            f.write('\n'.join(extra) + '\n')
        os.remove(os.path.join(later, f'HealthView_{lab}_2026.csv'))
    os.rmdir(later)


def spotify_plays():
    """(end utc, seconds, track, artist, album, uri, extras). Raw-only fields carry planted values."""
    raw_only = {'ip_addr': '.'.join(['203', '0', '113', '41']), 'username': 'planted-user-' + SECRET,
                'user_agent_decrypted': 'Agent/' + SECRET, 'ip_addr_decrypted': '.'.join(['198', '51', '100', '23'])}
    tracks = [('Northbound', 'The Fictional Band', 'Lines', 'spotify:track:FAKE00000000000000001'),
              ('Ridge Song', 'The Fictional Band', 'Lines', 'spotify:track:FAKE00000000000000002'),
              ('Low Hum', 'Imaginary Ensemble', 'Hum', 'spotify:track:FAKE00000000000000003'),
              ('Deep Sleep Rain Sounds', 'Sleepy Sound Co', 'Rain Sounds for Sleep', 'spotify:track:FAKE00000000000000004')]
    out = []
    for i in range(AT_DAYS):
        d = AT0 + dt.timedelta(days=i)
        for k in range(6):                                         # morning plays on trail, UTC = local + 4h in summer
            tr = tracks[k % 2 if i % 3 else 2]
            out.append((dt.datetime(d.year, d.month, d.day, 13 + k, 4), 200 if k % 3 else 40, *tr, dict(raw_only)))
        out.append((dt.datetime(d.year, d.month, d.day, 5, 0), 1800, *tracks[3], dict(raw_only)))    # sleep audio, 1 am local
    for i in range(NOW_DAYS):
        d = NOW0 + dt.timedelta(days=i)
        for k in range(4):
            out.append((dt.datetime(d.year, d.month, d.day, 14 + k * 2, 30), 210, *tracks[k % 3], dict(raw_only)))
    out.append((dt.datetime(2026, 11, 1, 5, 40), 1500, *tracks[0], dict(raw_only)))                # across the fall-back hour
    late = dict(raw_only, offline=True, offline_timestamp=int(dt.datetime(2026, 10, 5, 16, 0, tzinfo=dt.timezone.utc).timestamp() * 1000))
    out.append((dt.datetime(2026, 10, 7, 12, 0), 200, *tracks[1], late))                           # synced two days late
    out.append((dt.datetime(2026, 10, 8, 12, 0), 1, *tracks[1], dict(raw_only)))                    # under 2 s: dropped
    out.append((dt.datetime(2026, 10, 8, 13, 0), 300, None, None, None, None, dict(raw_only)))      # a podcast: no track name
    return out


def natal_text():
    signs = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces']
    pts = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'North Node', 'Chiron', 'ASC', 'MC']
    ord_ = lambda n: f'{n}{"st" if n == 1 else "nd" if n == 2 else "rd" if n == 3 else "th"}'
    lines = ['Natal chart', f'Born 7 March 1991 at 04:56 in {PLACES[0]} ({SECRET})']
    for i, p in enumerate(pts):
        lines.append(f'{p} in {signs[(i * 5) % 12]} {(i * 7) % 30}°{(i * 11) % 60:02d}’ , in {ord_(i % 12 + 1)} House' + (', Retrograde' if i == 7 else ''))
    for h in range(1, 13):
        lines.append(f'{ord_(h)} House in {signs[h - 1]} {h + 2}°{h * 3:02d}’')
    return '\n'.join(lines) + '\n'


def build_world(sb):
    """Write every synthetic export into the sandbox, then run the builders in update.py's order."""
    D, run = sb.data, sb.run
    planted = {'secret': SECRET, 'names': list(NAMES), 'places': list(PLACES), 'numbers': [num(i) for i in range(1, 5)],
               'ips': ['.'.join(['203', '0', '113', '41']), '.'.join(['198', '51', '100', '23'])], 'weight': '181.25',
               'birth': ['7 March 1991', 'at 04:56 in']}

    # STEP//SONG from Spotify + phone health (the rare manual builder)
    sp = os.path.join(D, 'raw', 'spotify', 'JSBV-Spotify-Data-2026')
    plays = spotify_plays()
    synth.spotify(sp, [p for p in plays if p[0].year == 2019], year_tag='2019')
    synth.spotify(sp, [p for p in plays if p[0].year != 2019], year_tag='2026')
    hs = os.path.join(D, 'raw', 'stepsong-health')
    write_health_for_step_song(hs)
    run('build_step_song.py', sp, hs, sb.path('step-song/data'))
    run('build_eras.py')

    # AT 2019 trail log (openpyxl, the only builder that needs it)
    from openpyxl import Workbook
    wb = Workbook(); ws = wb.active
    for _ in range(4): ws.append(['2019 AT SOBO'])
    ws.append(['day', 'date', 'date_iso', 'start_mile', 'end_mile', 'mode', 'section_miles', 'hiked_miles', 'cumulative_hiked_miles', 'location', 'note'])
    for r in at_log_rows(): ws.append(r)
    at_x = os.path.join(D, '2019-AT-SOBO-for-json.xlsx'); wb.save(at_x)
    run('build_at_log.py', at_x)
    run('build_at_breakdown.py')
    run('build_at_trip.py')
    run('build_trail_radio.py', sp)

    # Apple Health export (recent)
    hx = healthview(os.path.join(D, 'health export 2026-12-02'), NOW0, NOW_DAYS, synth.default_cell)
    run('build_health_log.py', hx)

    # watch list, scorecard, call log, smoking, breath, water, writing, phone
    from test_small_builders import watch_book
    run('build_watch_log.py', watch_book(os.path.join(D, '2026-Watch-List.xlsx')))
    with open(os.path.join(D, 'scorecard.json'), 'w') as f:
        json.dump({'source': 'test', 'fields': 'title,type,scores,final,with', 'rows': [['The Glass Orchard', 'Movie', {'plot': 7}, 7, NAMES[0]]]}, f)
    run('build_scorecard.py')
    cl = write_xlsx(os.path.join(D, '2026-11-Call-Log-Backup.xlsx'), {'Call-Input': [['Month', 'Day', 'HHMM', 'HrMin', 'Who', 'Who Two']] +
                                                                     [[10, 1 + i, 1900, 25, NAMES[i % 2], None] for i in range(20)]})
    run('build_call_log.py', cl)
    sm = write_xlsx(os.path.join(D, '2026-fall-smoking.xlsx'), {'Log': [['Year', 'Month', 'Day', 'Time (hhmm)', 'Type', 'Note']] +
                                                                [[2026, 10, 9 + i % 20, 800 + i * 10, ['Cigarette', 'Spliff'][i % 2], SECRET] for i in range(30)]})
    run('build_smoking_log.py', sm)
    run('build_breath_log.py', write_csv(os.path.join(D, 'export_results.csv'), [['Exercise', 'Date', 'Results', 'Note']] +
                                         [['breathing_basics', f'2026-{10 + i:02d}-10', '01:30 | 02:00', SECRET] for i in range(15)]))
    run('build_water_log.py', write_csv(os.path.join(D, '2026-10-Water-Log.csv'), [['date', 'time', 'fill_ml', 'note']] +
                                        [[f'2026-10-{1 + i:02d}', '09:00', '750', SECRET] for i in range(25)]))
    from test_writing_export import ROWS, log_book
    log_book(os.path.join(D, 'Writing-Log.xlsx'), ROWS)
    run('build_writing_log.py', os.path.join(D, 'Writing-Log.xlsx'), D)
    run('export_public.py', 'writing')
    import test_phone
    test_phone.D = NOW0                                    # phone window inside the recent stretch, so the context views have data
    test_phone.scenario(sb, extra_calls=[(NOW0 + dt.timedelta(days=35), '1:00 PM', num(4), 3, 'OUTGOING', PLACES[1])])
    run('build_phone.py')

    # Fortnite needs pypdf + numbers-parser; a ready-made fortnite.json stands in for it (its parsing is unit-tested)
    sb.write_json('games/data/fortnite.json', {'generated': '2026-12-01', 'current_season': 43, 'seasons': [
        {'n': 39, 'chapter': 'Chapter 7', 'season': 'Season 1', 'name': 'S', 'start': '2025-11-30', 'end': '2026-03-05', 'level': 80, 'wins': 7},
        {'n': 40, 'chapter': 'Chapter 7', 'season': 'Season 2', 'name': 'T', 'start': '2026-03-06', 'end': '2026-06-05', 'level': 31, 'wins': 0}]})

    # PCT//PREP: plan + Strava rows (titles and numbers only) + the health export
    weeks = [{'week': w, 'start': (dt.date(2026, 9, 27) + dt.timedelta(weeks=w)).isoformat(), 'phase': 'Base' if w else 'Pre-plan',
              'target_units': None if w == 0 else 4 + w, 'pack_lb': 0 if w < 4 else 10, 'note': ''} for w in range(12)]
    sb.write_json('pct-training/data/plan.json', {'trail': 'Pacific Crest Trail, northbound', 'start': '2027-03-01', 'trail_miles': 2650,
                                                  'unit_miles': 3.7, 'peak_week_miles': 150, 'flat_mph': 3.2, 'weeks': weeks})
    acts = [{'date': (NOW0 + dt.timedelta(days=i)).isoformat(), 'name': f'Loop {i}', 'miles': 3.7 + (i % 3), 'moving_min': 70 + i,
             'gain_ft': 300 + i * 5, 'pack_lb': None if i < 30 else 15} for i in range(0, NOW_DAYS - 1, 2)]
    sb.write_json('pct-training/data/activities.json', {'source': 'Strava', 'through': (NOW0 + dt.timedelta(days=NOW_DAYS - 2)).isoformat(), 'activities': acts})
    run('build_pct_training.py', hx)

    # timelines, fitness, astro
    from test_small_builders import timeline_setup
    # Jack's own place per stretch is published by design (Nov 19); other people's places and notes are not
    timeline_setup(sb, [[serial(dt.date(2020, 1, 1)), serial(dt.date(2020, 2, 1)), 'Tidewell, ZZ', 'Together', SECRET, SECRET, SECRET],
                        [serial(dt.date(2020, 2, 1)), serial(dt.date(2020, 6, 1)), 'Ashgrove, ZZ', 'Apart', PLACES[0], None, None]])
    run('build_timelines.py')
    from test_fitness import workbooks
    workbooks(D)
    run('build_fitness.py')
    sb.write('JSBV meta/text.txt', natal_text())
    run('build_astro.py')

    # photo snapshot (made by the photo-library tracker outside this repo): a tiny stand-in
    cols = ['date', 'total', 'camera_photo', 'camera_video', 'screenshot', 'screen_rec', 'saved_photo', 'saved_video', 'import_photo',
            'import_video', 'other', 'unfiled', 'bucket', 'sorted', 'gb']
    daily = [[(dt.date(2014, 12, 30) + dt.timedelta(days=i)).isoformat(), 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0.012] for i in range(5)]
    sb.write_json('photo-library/data/photo-library.json', {'daily_columns': cols, 'daily': daily, 'snapshots': []})

    # the private key, then everything that joins datasets
    with open(os.path.join(D, 'jsbv-private-key.txt'), 'w') as f:
        f.write('# test key\ncorrect-horse-battery-' + 'staple\n' + 'c2FsdHNhbHRzYWx0c2FsdA==\n')
    run('build_meta_log.py')
    run('build_seasons.py')
    run('build_report_cards.py')
    run('build_body_map.py')
    run('build_store.py')
    run('export_for_claude.py')
    run('build_manifest.py')
    return planted
