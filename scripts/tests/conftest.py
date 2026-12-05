"""Shared test setup for scripts/tests (pytest, dev-only; the site itself never needs it).

    python3 -m pytest scripts/tests

Every builder computes ROOT from its own location and writes into the repo, so tests never run them in place: the
`sandbox` fixture copies scripts/ into a temporary repo (git-initialised, so check_public.py can list files) with its
own data folder ($JSBV_DATA) and $HOME. Nothing a test does touches the real repo, ~/Documents or the network.

All inputs are SYNTHETIC (scripts/tests/fixtures/synth.py): invented numbers, names and places. This repo is public.
Planted "private" values (phone numbers, emails, IPs) are assembled at run time by the helpers below, so no test file
holds one that check_public.py would flag.
"""
import json
import os
import shutil
import subprocess
import sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
SCRIPTS = os.path.join(REPO, 'scripts')
FIX = os.path.join(HERE, 'fixtures')
for p in (SCRIPTS, FIX):
    if p not in sys.path: sys.path.insert(0, p)

# directories the real repo always has (some builders write into them without creating them)
OUT_DIRS = ['meta-log/data', 'step-song/data', 'phone/data', 'fitness/data', 'games/data', 'trail/data', 'body/data',
            'pct-training/data', 'photo-library/data', 'writing/data']


# ------------------------------------------------------------------ planted values, built at run time
def fake_phone(a='555', b='010', c='0147', sep='-'):
    """A 555-01xx number (reserved for fiction) in a format the privacy regex matches."""
    return sep.join([a, b, c])


def fake_email(user='nobody', host='example.test'):
    return '@'.join([user, host])


def fake_ip(*parts):
    return '.'.join(parts or ('203', '0', '113', '77'))       # TEST-NET-3, never routed


class Sandbox:
    def __init__(self, root):
        self.root = str(root)
        self.data = os.path.join(os.path.dirname(self.root), 'jsbv data')
        self.home = os.path.join(os.path.dirname(self.root), 'home')
        os.makedirs(self.data, exist_ok=True); os.makedirs(self.home, exist_ok=True)
        shutil.copytree(SCRIPTS, os.path.join(self.root, 'scripts'),
                        ignore=shutil.ignore_patterns('tests', '__pycache__', '*.pyc', 'launchd'))
        for d in OUT_DIRS:
            os.makedirs(self.path(d), exist_ok=True)
        shutil.copyfile(os.path.join(REPO, 'meta-log', 'data', 'privacy.json'), self.path('meta-log/data/privacy.json'))
        shutil.copyfile(os.path.join(REPO, '.gitignore'), self.path('.gitignore'))
        self.env = {k: v for k, v in os.environ.items() if not k.startswith('JSBV_')}
        self.env.update({'JSBV_DATA': self.data, 'HOME': self.home, 'PYTHONDONTWRITEBYTECODE': '1', 'TZ': 'UTC',
                         'JSBV_KEY_FILE': os.path.join(self.data, 'jsbv-private-key.txt'),
                         'JSBV_STORE': os.path.join(self.data, 'jsbv.sqlite'),
                         'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1'})
        self.git('init', '-q')

    # paths and files
    def path(self, *p):
        return os.path.join(self.root, *[x for part in p for x in part.split('/')])

    def dpath(self, *p):
        return os.path.join(self.data, *p)

    def write(self, rel, text):
        p = self.path(rel); os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8') as f: f.write(text)
        return p

    def write_json(self, rel, obj):
        return self.write(rel, json.dumps(obj, ensure_ascii=False))

    def read_json(self, rel):
        with open(self.path(rel), encoding='utf-8') as f: return json.load(f)

    def read_text(self, rel):
        with open(self.path(rel), encoding='utf-8') as f: return f.read()

    def git(self, *args):
        return subprocess.run(['git', *args], cwd=self.root, env=self.env, check=True, capture_output=True, text=True)

    # running scripts
    def run(self, script, *args, check=True, spy=None, cwd=None):
        """Run scripts/<script> in the sandbox. spy=<log path> records what it opened (fixtures/spy.py)."""
        target = self.path('scripts', script)
        cmd = [sys.executable, os.path.join(FIX, 'spy.py'), spy, target] if spy else [sys.executable, target]
        r = subprocess.run(cmd + [str(a) for a in args], cwd=cwd or self.root, env=self.env, capture_output=True, text=True, timeout=600)
        if check and r.returncode != 0:
            raise AssertionError(f'{script} {args} exited {r.returncode}\n--- stdout\n{r.stdout[-4000:]}\n--- stderr\n{r.stderr[-4000:]}')
        return r

    def spy(self, script, *args, check=True):
        """Run with fixtures/spy.py; returns (result, log)."""
        log = os.path.join(os.path.dirname(self.root), f'spy-{script}.json')
        r = self.run(script, *args, check=check, spy=log)
        with open(log, encoding='utf-8') as f: return r, json.load(f)

    def check_public(self, *files):
        """Run scripts/check_public.py; returns (exit code, output)."""
        r = self.run('check_public.py', *files, check=False)
        return r.returncode, r.stdout + r.stderr

    def public_text(self):
        """Every file git would publish from the sandbox, concatenated (for 'never appears anywhere' checks)."""
        out = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard'], cwd=self.root, env=self.env,
                             capture_output=True, text=True, check=True).stdout.split()
        chunks = []
        for f in out:
            if f.startswith('scripts/'): continue
            try:
                with open(self.path(f), encoding='utf-8') as fh: chunks.append(fh.read())
            except (UnicodeDecodeError, OSError):
                pass
        return '\n'.join(chunks)


@pytest.fixture
def sandbox(tmp_path):
    return Sandbox(tmp_path / 'repo')


def has_module(name):
    try:
        __import__(name)
        return True
    except ImportError:
        return False
