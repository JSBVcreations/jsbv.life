"""A tiny stdlib .xlsx writer for tests: enough of the format for scripts/lib/xlsx.py (and openpyxl) to read.

    write_xlsx(path, {'Sheet': [['Header A', 'Header B'], [1, 'text'], [None, 2.5]]})

Strings go to the shared-strings table (the way Excel saves them), numbers stay numbers, True/False are boolean cells,
None leaves the cell out. A row may be a dict {column number (1-based): value} to place cells in far-off columns.
Dates are Excel serial numbers: use serial(date).
"""
import datetime as dt
import zipfile
from xml.sax.saxutils import escape

EPOCH = dt.date(1899, 12, 30)
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'


def serial(d):
    """date -> Excel serial day number; a datetime keeps its time of day as the fraction."""
    if isinstance(d, dt.datetime):
        return (d.date() - EPOCH).days + (d.hour * 3600 + d.minute * 60 + d.second) / 86400
    return float((d - EPOCH).days)


def col_letters(n):
    s = ''
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def write_xlsx(path, sheets):
    shared, sidx = [], {}

    def sst(s):
        if s not in sidx:
            sidx[s] = len(shared); shared.append(s)
        return sidx[s]

    parts = []
    for name, rows in sheets.items():
        out = []
        for ri, row in enumerate(rows, 1):
            cells = row.items() if isinstance(row, dict) else enumerate(row, 1)
            xs = []
            for ci, v in sorted(cells):
                if v is None:
                    continue
                ref = f'{col_letters(ci)}{ri}'
                if isinstance(v, bool):
                    xs.append(f'<c r="{ref}" t="b"><v>{int(v)}</v></c>')
                elif isinstance(v, (int, float)):
                    xs.append(f'<c r="{ref}"><v>{v!r}</v></c>')
                else:
                    xs.append(f'<c r="{ref}" t="s"><v>{sst(str(v))}</v></c>')
            out.append(f'<row r="{ri}">{"".join(xs)}</row>')
        parts.append((name, f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="{NS}"><sheetData>{"".join(out)}</sheetData></worksheet>'))

    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',
                   '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                   + ''.join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                             for i in range(1, len(parts) + 1))
                   + '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
                   '</Types>')
        z.writestr('_rels/.rels',
                   '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                   '</Relationships>')
        z.writestr('xl/workbook.xml',
                   f'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="{NS}" xmlns:r="{RNS}"><sheets>'
                   + ''.join(f'<sheet name="{escape(n, {chr(34): "&quot;"})}" sheetId="{i}" r:id="rId{i}"/>' for i, (n, _) in enumerate(parts, 1))
                   + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels',
                   '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + ''.join(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
                             for i in range(1, len(parts) + 1))
                   + f'<Relationship Id="rId{len(parts) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
                   '</Relationships>')
        for i, (_, xml) in enumerate(parts, 1):
            z.writestr(f'xl/worksheets/sheet{i}.xml', xml)
        z.writestr('xl/sharedStrings.xml',
                   f'<?xml version="1.0" encoding="UTF-8"?><sst xmlns="{NS}" count="{len(shared)}" uniqueCount="{len(shared)}">'
                   + ''.join(f'<si><t xml:space="preserve">{escape(s)}</t></si>' for s in shared) + '</sst>')
    return path
