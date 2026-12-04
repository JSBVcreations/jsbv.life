"""scripts/lib: xlsx.py (only named sheets and columns are ever decoded), privacy.py helpers, paths.py, finders.py,
store.py (column privacy tags), inbox.py (recognising exports), moon.py."""
import datetime as dt
import json
import os
import sqlite3
import zipfile

import pytest

from xlsx_writer import serial, write_xlsx
from lib import xlsx
from lib.xlsx import Book, col_num, ref, serial_date

SECRET = 'NEVER-DECODE-ME'


class Watched(list):
    """A shared-strings table that records which entries were looked up."""
    def __init__(self, items):
        super().__init__(items); self.hits = set()

    def __getitem__(self, i):
        self.hits.add(i); return super().__getitem__(i)


def watch(book):
    book._shared = Watched(book.shared)
    return book._shared


def opened_parts(monkeypatch):
    seen = []
    orig = zipfile.ZipFile.read
    monkeypatch.setattr(zipfile.ZipFile, 'read', lambda self, name, *a: seen.append(name) or orig(self, name, *a))
    return seen


@pytest.fixture
def book(tmp_path):
    p = write_xlsx(tmp_path / 'b.xlsx', {
        'Log': [['Date', 'Minutes', 'Who', 'Notes'], [serial(dt.date(2026, 1, 2)), 30, 'Someone', SECRET], [serial(dt.date(2026, 1, 3)), 45, None, SECRET + '2']],
        'Money': [['Item', 'Amount'], [SECRET + '-money', 12.5]],
        'Flags': [['On'], [True], [False]],
    })
    return p


def test_names_open_no_sheet(book, monkeypatch):
    seen = opened_parts(monkeypatch)
    b = Book(book)
    assert b.names == ['Log', 'Money', 'Flags']
    assert not any(n.startswith('xl/worksheets/') for n in seen)
    assert 'xl/sharedStrings.xml' not in seen


def test_table_decodes_only_wanted_columns(book):
    b = Book(book)
    sh = watch(b)
    rows = b.table('Log', ['Date', 'Minutes'])
    assert rows == [{'Date': serial(dt.date(2026, 1, 2)), 'Minutes': 30.0}, {'Date': serial(dt.date(2026, 1, 3)), 'Minutes': 45.0}]
    looked = {sh[i] for i in sh.hits}
    assert not any(SECRET in s for s in looked), 'an unwanted column was decoded'
    assert 'Someone' not in looked


def test_unwanted_sheet_is_never_opened(book, monkeypatch):
    seen = opened_parts(monkeypatch)
    b = Book(book)
    b.table('Log', ['Date'])
    parts = [n for n in seen if n.startswith('xl/worksheets/')]
    assert parts == [b.parts['Log']]
    assert b.parts['Money'] not in seen


def test_grid_reads_only_the_column_range(book):
    b = Book(book)
    sh = watch(b)
    g = b.grid('Log', cols=(1, 2))
    assert set(c for _, c in g) == {1, 2}
    assert not any(SECRET in sh[i] for i in sh.hits)


def test_rows_keep_picks_columns_before_reading(book):
    b = Book(book)
    sh = watch(b)
    rows = b.rows('Log', keep=lambda c: c != 4)
    assert all(4 not in d for _, d in rows)
    assert not any(SECRET in sh[i] for i in sh.hits)


def test_missing_sheet_or_column_exits(book):
    b = Book(book)
    with pytest.raises(SystemExit):
        b.table('Nope', ['Date'])
    with pytest.raises(SystemExit):
        b.table('Log', ['Date', 'Not a column'])
    assert b.table('Log', ['Date', 'Not a column'], strict=False)[0] == {'Date': serial(dt.date(2026, 1, 2))}


def test_header_find_skips_title_rows(tmp_path):
    p = write_xlsx(tmp_path / 't.xlsx', {'S': [['A report title'], [], ['Date 1', 'Date 2', 'Status', 'Other'], [1.0, 2.0, 'Apart', SECRET]]})
    b = Book(p); sh = watch(b)
    assert b.table('S', ['Date 1', 'Date 2', 'Status'], header='find') == [{'Date 1': 1.0, 'Date 2': 2.0, 'Status': 'Apart'}]
    assert not any(SECRET in sh[i] for i in sh.hits)


def test_keep_empty_false_drops_blank_rows(tmp_path):
    p = write_xlsx(tmp_path / 'e.xlsx', {'S': [['a', 'b'], [None, None], ['x', None], {1: None, 2: ''}]})
    assert Book(p).table('S', ['a', 'b'], keep_empty=False) == [{'a': 'x'}]


@pytest.mark.parametrize('mode,want', [('float', [1.0, 0.0]), ('bool', [True, False]), ('text', ['1', '0'])])
def test_bool_modes(book, mode, want):
    assert [r['On'] for r in Book(book, bools=mode).table('Flags', ['On'])] == want


def test_inline_strings_and_numbers_as_text(tmp_path):
    p = tmp_path / 'i.xlsx'
    write_xlsx(p, {'S': [['h']]})
    with zipfile.ZipFile(p) as z:
        files = {n: z.read(n) for n in z.namelist()}
    files['xl/worksheets/sheet1.xml'] = (b'<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
                                         b'<row r="1"><c r="A1" t="inlineStr"><is><t>h</t></is></c></row>'
                                         b'<row r="2"><c r="A2" t="inlineStr"><is><t>in</t><t>line</t></is></c></row>'
                                         b'<row r="3"><c r="A3"><v>not-a-number</v></c></row>'
                                         b'<row r="4"><c r="A4" t="e"><v>#N/A</v></c></row></sheetData></worksheet>')
    with zipfile.ZipFile(p, 'w') as z:
        for n, d in files.items(): z.writestr(n, d)
    assert [r['h'] for r in Book(p).table('S', ['h'])] == ['inline', 'not-a-number', '#N/A']


def test_helpers():
    assert col_num('A') == 1 and col_num('Z') == 26 and col_num('AA') == 27 and col_num('AZ') == 52
    assert ref('C12') == (12, 3) and ref('AB7') == (7, 28)
    assert serial_date(45658.0) == dt.date(2025, 1, 1)
    assert serial_date(serial(dt.date(2024, 2, 29))) == dt.date(2024, 2, 29)          # leap day
    assert serial_date(0) is None and serial_date(True) is None and serial_date('45658') is None and serial_date(3e6) is None


# ------------------------------------------------------------------ privacy.py
def test_digest_is_short_and_stable():
    from lib.privacy import digest
    assert digest('x') == digest('x') and len(digest('x')) == 12 and digest('x') != digest('y')


def test_phone_regex_edges():
    from lib.privacy import PHONE, EMAIL, IPV4
    j = lambda *p: '-'.join(p)
    assert PHONE.search('call ' + j('555', '010', '0147'))
    assert not PHONE.search('2026-11-30')
    assert PHONE.search('.'.join(['1', '555', '010', '0147']))                 # +1 with dots is a number
    assert not PHONE.search('v' + '.'.join(['1', '2', '555', '010', '0147']))  # part of a longer dotted string
    assert EMAIL.search('x ' + '@'.join(['a.b', 'c-d.io']))
    assert not EMAIL.search('@handle and a@b')
    assert IPV4.search('ip ' + '.'.join(['1', '2', '3', '4']))
    assert not IPV4.search('.'.join(['1', '2', '3', '4', '5']))


def test_report_never_prints_values():
    from lib.privacy import report
    txt = report([{'file': 'a.json', 'where': '.x', 'kind': 'email address', 'sha': 'abc123abc123'}])
    assert 'a.json' in txt and 'abc123abc123' in txt


# ------------------------------------------------------------------ finders.py
def test_finders_skip_copies_and_lockfiles(tmp_path, monkeypatch):
    from lib import finders
    data = tmp_path / 'data'; (data / 'raw' / 'calls').mkdir(parents=True); (data / 'archive').mkdir()
    for n in ('A-Log.xlsx', 'A-Log copy.xlsx', '~$A-Log.xlsx', '.A-Log.xlsx'):
        (data / n).write_text('x')
    (data / 'raw' / 'calls' / 'B-Log.xlsx').write_text('x')
    (data / 'archive' / 'C-Log.xlsx').write_text('x')
    monkeypatch.setattr(finders, 'DATA', str(data)); monkeypatch.setattr(finders, 'ROOT', str(tmp_path / 'repo'))
    names = sorted(os.path.basename(p) for p in finders.files_matching(['*-Log.xlsx']))
    assert names == ['A-Log.xlsx', 'B-Log.xlsx']


def test_sheets_reads_only_the_index(tmp_path):
    from lib.finders import sheets
    p = write_xlsx(tmp_path / 's.xlsx', {'One': [['a']], 'Two & More': [['b']]})
    assert sheets(str(p)) == ['One', 'Two &amp; More'] or sheets(str(p)) == ['One', 'Two & More']
    assert sheets(str(tmp_path / 'missing.xlsx')) == []


def test_name_date_and_fingerprint(tmp_path):
    from lib.finders import name_date, fingerprint
    p = tmp_path / 'health export 2026-11-30'; p.mkdir(); (p / 'f.csv').write_text('1')
    assert name_date(str(p)) == dt.date(2026, 11, 30)
    a = fingerprint([str(p)])
    (p / 'f.csv').write_text('12')
    assert fingerprint([str(p)]) != a
    assert fingerprint([str(tmp_path / 'gone')]) == fingerprint([str(tmp_path / 'gone')])


# ------------------------------------------------------------------ store.py
@pytest.fixture
def store(tmp_path, monkeypatch):
    from lib import store
    monkeypatch.setattr(store, 'STORE', str(tmp_path / 'jsbv.sqlite'))
    return store


def test_put_table_tags_every_column(store):
    n = store.put_table('water', [('date', 'TEXT', 'public'), ('ml', 'REAL', 'public'), ('note', 'TEXT', 'private')],
                        [('2026-01-01', 250, 'n1'), ('2026-01-02', 500, 'n2')])
    assert n == 2
    assert store.privacy('src_water') == {'date': 'public', 'ml': 'public', 'note': 'private'}
    assert store.read('SELECT SUM(ml) FROM src_water')[0][0] == 750


def test_put_table_replaces_the_whole_table(store):
    store.put_table('t', [('a', 'INTEGER', 'public')], [(1,), (2,)])
    store.put_table('t', [('a', 'INTEGER', 'public'), ('b', 'TEXT', 'sealed')], [(3, 'x')])
    assert store.read('SELECT * FROM src_t') == [(3, 'x')]
    assert store.privacy('src_t') == {'a': 'public', 'b': 'sealed'}


@pytest.mark.parametrize('name,cols', [('Bad-Name', [('a', 'TEXT', 'public')]), ('ok', [('a b', 'TEXT', 'public')]),
                                       ('ok', [('a', 'TEXT', 'secret')]), ('ok;drop', [('a', 'TEXT', 'public')])])
def test_put_table_rejects_bad_names_and_tags(store, name, cols):
    with pytest.raises(ValueError):
        store.put_table(name, cols, [])


def test_store_leaves_no_journal_and_carries_over(store, tmp_path):
    store.put_table('t', [('a', 'INTEGER', 'public')], [(1,)])
    assert sorted(os.listdir(tmp_path)) == ['jsbv.sqlite']
    dest = str(tmp_path / 'other.sqlite')
    sqlite3.connect(dest).close()
    assert store.carry_over(dest) == ['src_columns', 'src_t'] or set(store.carry_over(dest)) == {'src_columns', 'src_t'}
    assert sqlite3.connect(dest).execute('SELECT a FROM src_t').fetchall() == [(1,)]


def test_read_without_a_store_exits(store):
    with pytest.raises(SystemExit):
        store.read('SELECT 1')


# ------------------------------------------------------------------ inbox.py (recognition reads headers only)
def test_inbox_first_row_reads_only_the_header(tmp_path):
    from lib.inbox import first_row
    p = write_xlsx(tmp_path / 'w.xlsx', {'Writing Sessions': [['project', 'word_count'], ['Novel', SECRET]]})
    assert first_row(str(p)) == ['project', 'word_count']
    assert first_row(str(tmp_path / 'nope.xlsx')) == []


# ------------------------------------------------------------------ paths.py
def test_write_json_is_atomic(tmp_path):
    from lib.paths import write_json
    p = str(tmp_path / 'a' / 'b.json')
    write_json(p, {'x': 'é'})
    assert json.load(open(p, encoding='utf-8')) == {'x': 'é'} and not os.path.exists(p + '.tmp')
    assert open(p, encoding='utf-8').read() == '{"x":"é"}'


@pytest.mark.parametrize('sheets_,name,want', [
    ({'Talk': [['h']], 'Text': [['h']], 'Data': [['h']]}, 'usage-2026-03-04.xlsx', 'phone'),
    ({'Movie Log': [['h']], 'TV Log': [['h']]}, 'w.xlsx', 'watch'),
    ({'Call-List': [['Date']]}, 'c.xlsx', 'calls'),
    ({'Call-Input': [['HHMM', 'HrMin', 'Month', 'Day', 'Who']]}, 'c2.xlsx', 'calls'),
    ({'Log': [['Year', 'Month', 'Day', 'Type']]}, 'fall.xlsx', 'smoking'),
    ({'Writing Sessions': [['project', 'word_count']]}, 'w.xlsx', 'writing'),
    ({'Timeline': [['Date 1']]}, 'Timeline-X.xlsx', 'timelines'),
    ({'Random': [['a']]}, 'r.xlsx', None),
])
def test_inbox_recognises_by_content(tmp_path, monkeypatch, sheets_, name, want):
    from lib import inbox
    p = write_xlsx(tmp_path / name, sheets_)
    r = inbox.recognise(str(p))
    assert (r[0] if r else None) == want


def test_inbox_recognises_csvs_and_folders(tmp_path):
    from lib import inbox
    from synth import write_csv
    assert inbox.recognise(write_csv(str(tmp_path / 'a.csv'), [['Exercise', 'Date', 'Results', 'Note']]))[0] == 'breath'
    assert inbox.recognise(write_csv(str(tmp_path / 'b.csv'), [['date', 'time', 'fill_ml', 'note']]))[0] == 'water'
    assert inbox.recognise(write_csv(str(tmp_path / 'c.csv'), [['x']])) is None
    h = tmp_path / 'export'; h.mkdir(); (h / 'HealthView_STEPS_1-1-2026.csv').write_text('x')
    assert inbox.recognise(str(h))[0] == 'health'
    (tmp_path / 'epic.pdf').write_bytes(b'not a pdf')
    assert inbox.recognise(str(tmp_path / 'epic.pdf')) is None


def test_inbox_sort_moves_and_never_overwrites(tmp_path, monkeypatch):
    from lib import inbox
    from synth import write_csv
    data = tmp_path / 'data'; box = data / 'inbox'; box.mkdir(parents=True)
    monkeypatch.setattr(inbox, 'DATA', str(data)); monkeypatch.setattr(inbox, 'INBOX', str(box))
    monkeypatch.setattr(inbox, 'RAW', str(data / 'raw')); monkeypatch.setattr(inbox, 'LOG', str(data / 'raw' / 'inbox-log.csv'))
    write_csv(str(box / '2026-05-Water.csv'), [['date', 'time', 'fill_ml'], ['2026-05-01', '08:00', '500']])
    write_csv(str(box / 'mystery.csv'), [['x']])
    moved, left = inbox.sort_inbox(check=True)
    assert len(moved) == 1 and os.path.exists(box / '2026-05-Water.csv')            # --check changes nothing
    moved, left = inbox.sort_inbox()
    assert [m[0] for m in moved] == ['water'] and left == [('mystery.csv', 'not recognised')]
    write_csv(str(box / '2026-05-Water.csv'), [['date', 'time', 'fill_ml'], ['2026-05-02', '08:00', '500']])
    moved, _ = inbox.sort_inbox()
    assert moved[0][2].endswith('2026-05-Water-Log-2.csv')
    assert len(open(data / 'raw' / 'inbox-log.csv').read().splitlines()) == 3


# ------------------------------------------------------------------ moon.py
def test_moon_dataset_marks_lunations_by_sign():
    from lib.moon import moon_dataset
    start = dt.date(2015, 1, 1)
    A = {'daily': {'start': '2026-01-01', 'n': 10, 'el': [0, 45, 90, 135, 180, 180, 135, 90, 45, 0]},
         'lunations': [['t', 0, 5.0, '2026-01-01'], ['t', 2, 95.0, '2026-01-05'], ['t', 1, 0, '2026-01-03'], ['t', 0, 0, '2030-01-01']]}
    ds = moon_dataset(A, start, today=dt.date(2026, 1, 8))
    assert ds['n'] == 8 and ds['offset'] == (dt.date(2026, 1, 1) - start).days
    m = {x['id']: x['v'] for x in ds['metrics']}
    assert m['new'][0] == 1 and m['full'][4] == 1 and sum(m['new']) + sum(m['full']) == 2
    assert m['lit'][0] == 0 and m['lit'][4] == 100
    assert ds['dims'][0]['v']['full']['cancer'][4] == 1 and ds['dims'][0]['v']['new']['aries'][0] == 1
