"""Run a builder while recording what it reads, so tests can prove what it never opened.

    python3 spy.py LOG.json path/to/build_x.py [args...]

LOG.json gets {"opened": [file paths opened for reading], "zip_parts": [[workbook, part], ...],
"decoded": [every text value lib/xlsx.py decoded from a cell, headers included], "exit": code}.
"""
import builtins
import io
import json
import os
import runpy
import sys
import zipfile

log_path, builder, args = sys.argv[1], os.path.abspath(sys.argv[2]), sys.argv[3:]
LOG = {'opened': [], 'zip_parts': [], 'decoded': [], 'exit': 0}

_open = builtins.open
def spy_open(file, mode='r', *a, **k):
    if isinstance(file, (str, bytes, os.PathLike)) and 'r' in mode and not any(c in mode for c in 'wa+'):
        LOG['opened'].append(os.path.abspath(os.fsdecode(file)))
    return _open(file, mode, *a, **k)
builtins.open = spy_open
io.open = spy_open

_read = zipfile.ZipFile.read
def spy_read(self, name, *a, **k):
    LOG['zip_parts'].append([os.path.basename(str(self.filename)), name if isinstance(name, str) else name.filename])
    return _read(self, name, *a, **k)
zipfile.ZipFile.read = spy_read

sys.path.insert(0, os.path.dirname(builder))
try:
    from lib import xlsx  # noqa: E402  (the builder's own copy, so the patch is the one it uses)
    _value = xlsx.Book.value
    def spy_value(self, c):
        v = _value(self, c)
        if isinstance(v, str): LOG['decoded'].append(v)
        return v
    xlsx.Book.value = spy_value
except ImportError:
    pass

sys.argv = [builder] + args
code = 0
try:
    runpy.run_path(builder, run_name='__main__')
except SystemExit as e:
    code = e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
    if e.code not in (None, 0) and not isinstance(e.code, int): print(e.code, file=sys.stderr)
finally:
    LOG['exit'] = code
    with _open(log_path, 'w', encoding='utf-8') as f: json.dump(LOG, f)
sys.exit(code)
