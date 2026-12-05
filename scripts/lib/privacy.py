"""The one privacy check for everything the public repo would publish. Stdlib only.

    from lib.privacy import check_public
    problems = check_public()      # [] when clean

It looks at every file git would commit (tracked, plus new files that .gitignore doesn't hide) and flags:
  - text that looks like a phone number (dashed, dotted, spaced or a bare 10/11-digit NANP number), an email address
    or an IP address (IPv4 or IPv6), in JSON strings and in page/doc text
  - JSON keys that only raw exports carry (Spotify's ip_addr, Strava's polyline/description, "with", "number"...)
  - a private dataset (meta-log/data/privacy.json) showing up in plain form anywhere: in daily.json, its shards,
    summary.json, or a JSON file of its own (top-level "id", or named <id>.json)
  - API keys and tokens in the well-known formats (GitHub, AWS, Anthropic/OpenAI, Google, Slack, Stripe/Clerk, private keys, JWTs)
  - GPS-precision coordinates (a lat,lon pair with 5+ decimals each, in JSON data); city-level places use 4 or fewer
  - a path that must never be committed (never_paths in public-check.json: the natal-chart folder, private/ copies,
    phone keys, raw Spotify history...), checked on its own because .gitignore only hides files that aren't tracked yet
  - a phone number, email or IP address in a file's name
  - any phone number or call-log name from jsbv data/ATT/phone-people.json, when that file is on this machine
  - a workbook, CSV, PDF, zip or database file that git would commit
Rules and the known false positives (with why) live in scripts/config/public-check.json.
A problem names the file, where in it, and what kind of thing it is. It never prints the matched value itself.
"""
import fnmatch
import hashlib
import ipaddress
import json
import os
import re
import subprocess

from .paths import ROOT, DATA, repo

PHONE = re.compile(r'(?<![\d.])(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]\d{3}[\s.\-]\d{4}(?![\d.])')
EMAIL = re.compile(r'[\w.+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}')
IPV4 = re.compile(r'(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])')
# IPv6 candidates (full, '::'-compressed, or IPv4-mapped); ipaddress then decides. Times like 12:30:45 are not valid IPv6.
_IPV6_CAND = re.compile(r'(?<![\w:.])(?=[0-9A-Fa-f:.]*:[0-9A-Fa-f.]*:)[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?:\.\d{1,3}){0,3}(?![\w:])')
# A bare US number with no separators: area code and exchange start 2-9 (NANP), optional leading 1 or +1.
# Epoch seconds (1xxxxxxxxx) and 13-digit epoch ms don't fit; numbers inside words, ids or decimals are skipped.
_PHONE_BARE = re.compile(r'(?<![\w.+\-])(?:\+?1)?[2-9]\d{2}[2-9]\d{6}(?![\w]|\.\d)')
# Ten-digit constants that page scripts use for hashing and random numbers: 2^31 - 1, 2^31, 2^32 - 1, 2^32, FNV-1a offset.
CODE_CONSTANTS = {'2147483647', '2147483648', '4294967295', '4294967296', '2166136261'}


class _PhoneBare:
    @staticmethod
    def finditer(s):
        for m in _PHONE_BARE.finditer(s):
            if m.group(0) not in CODE_CONSTANTS:
                yield m


class _IPv6:
    """Same finditer() shape as a regex, but only yields strings that are real IPv6 addresses.
    Loopback (::1) and unspecified (::) say nothing about anyone and are skipped, and so is anything with fewer than
    three groups (x[1::2], a::b), which in this repo is code, not an address."""
    @staticmethod
    def finditer(s):
        if ':' not in s: return
        for m in _IPV6_CAND.finditer(s):
            v = m.group(0)
            if len([g for g in re.split(r'[:.]', v) if g]) < 3: continue      # slices like x[1::2], a::b in code
            if '::' not in v and v.count(':') != 7 and '.' not in v: continue
            try:
                ip = ipaddress.IPv6Address(v)
            except ValueError:
                continue
            if ip.is_loopback or ip.is_unspecified: continue
            yield m


IPV6 = _IPv6()
PHONE_BARE = _PhoneBare()
PATTERNS = (('phone number', PHONE), ('phone number', PHONE_BARE), ('email address', EMAIL),
            ('IP address', IPV4), ('IP address', IPV6))
RAW_EXT = ('.sqlite', '.db', '.xlsx', '.xlsm', '.numbers', '.csv', '.pdf', '.zip')   # never committed, whatever .gitignore says
SECRETS = [
    ('GitHub token', re.compile(r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}')),
    ('AWS access key', re.compile(r'\b(?:AKIA|ASIA)[0-9A-Z]{16}\b')),
    ('Anthropic/OpenAI key', re.compile(r'\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{32,}')),
    ('Google API key', re.compile(r'\bAIza[0-9A-Za-z_\-]{35}\b')),
    ('Slack token', re.compile(r'\bxox[abposr]-[A-Za-z0-9\-]{10,}')),
    ('Stripe/Clerk key', re.compile(r'\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}')),
    ('private key', re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY')),
    ('JWT', re.compile(r'\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}')),
]
GPS = re.compile(r'(?<![\d.])(-?\d{1,2}\.\d{5,})\s*,\s*(-?\d{1,3}\.\d{5,})(?![\d.])')
TEXT_EXT = ('.json', '.html', '.js', '.css', '.md', '.txt', '.py', '.command', '.svg', '.xml', '.webmanifest')


def digest(s):
    """How an allow rule names a value without spelling it out (first 12 hex of sha256)."""
    return hashlib.sha256(s.encode('utf-8')).hexdigest()[:12]


def committable():
    r = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard'], cwd=ROOT, stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, universal_newlines=True)
    if r.returncode != 0:      # no git = no way to know what would be committed: never report "clean" for that
        raise SystemExit(f'privacy check: git could not list the files ({r.stderr.strip()[:120]}); run it inside the repo')
    return [f for f in r.stdout.split('\n') if f and os.path.isfile(repo(f))]


def public_files():
    return sorted(f for f in committable() if f.endswith(TEXT_EXT))


def local_terms():
    """Numbers and names from the private phone key, if this machine has it. Kept in memory only."""
    p = os.path.join(DATA, 'ATT', 'phone-people.json')
    if not os.path.isfile(p):
        return []
    try:
        key = json.load(open(p, encoding='utf-8'))
    except (OSError, ValueError):
        return []
    terms = set()
    for num, rec in key.items():
        n = num[6:].split('@')[0] if num.startswith('email:') else num
        if len(n) >= 7: terms.add(('call-log number', n))
        for nm in [rec.get('name')] + list((rec.get('name_votes') or {}).keys()):
            if nm and len(nm.strip()) >= 4: terms.add(('call-log name', nm.strip()))
    return sorted(terms)


class Checker:
    def __init__(self, rules, terms):
        self.keys = {k.lower() for k in rules['keys']}
        self.allow = rules['allow']
        self.private = set(rules.get('private_ids', []))
        self.terms = [(kind, t, re.compile(r'(?<![\w])' + re.escape(t) + r'(?![\w])')) for kind, t in terms]
        self.out = []

    def allowed(self, f, kind, where, value):
        for a in self.allow:
            if not fnmatch.fnmatch(f, a['file']): continue
            if a.get('kind') and a['kind'] != kind: continue
            if 'key' in a and not where.endswith('.' + a['key']): continue
            if 'text' in a and a['text'] != value: continue
            if 'sha' in a and a['sha'] != digest(value): continue
            return True
        return False

    def flag(self, f, kind, where, value):
        if not self.allowed(f, kind, where, value):
            self.out.append({'file': f, 'where': where, 'kind': kind, 'sha': digest(value)})

    def text(self, f, where, s):
        for kind, rx in PATTERNS:
            for m in rx.finditer(s):
                self.flag(f, kind, where, m.group(0))
        for kind, t, rx in self.terms:
            if t in s and rx.search(s):
                self.flag(f, kind, where, t)
        for kind, rx in SECRETS:
            for m in rx.finditer(s):
                self.flag(f, 'secret: ' + kind, where, m.group(0))

    def gps(self, f, raw):
        """Coordinates precise enough to find a house (5+ decimals, about a metre). City-level places use 4 or fewer."""
        for m in GPS.finditer(raw):
            la, lo = float(m.group(1)), float(m.group(2))
            if 1 <= abs(la) <= 90 and 1 <= abs(lo) <= 180:
                self.flag(f, 'precise coordinates', f'offset {m.start()}', m.group(0))

    def path(self, f, never):
        """The file's own name: a path that must never be committed, or a number/address spelled out in the name."""
        for g in never:
            if fnmatch.fnmatch(f, g['glob']):
                self.out.append({'file': f, 'where': g['glob'], 'kind': 'never-commit path', 'sha': ''})
                break
        name = os.path.splitext(f)[0]      # "555 0100.txt": the extension's dot would hide the number from PHONE
        for kind, rx in PATTERNS:
            for m in rx.finditer(name):
                self.flag(f, kind + ' in file name', 'path', m.group(0))

    def walk(self, f, o, where):
        if isinstance(o, dict):
            for k, v in o.items():
                w = where + '.' + k
                if k.lower() in self.keys: self.flag(f, 'raw-export key', w, k)
                self.text(f, w + ' (key)', k)
                self.walk(f, v, w)
        elif isinstance(o, list):
            for v in o:
                self.walk(f, v, where + '[]')
        elif isinstance(o, str):
            self.text(f, where, o)

    def file(self, f):
        try:
            raw = open(repo(f), encoding='utf-8').read()
        except (OSError, UnicodeDecodeError):
            return
        if f.endswith('.json'):
            try:
                o = json.loads(raw)
            except ValueError:
                self.out.append({'file': f, 'where': '', 'kind': 'not valid JSON', 'sha': ''}); return
            self.walk(f, o, '')
            self.plain_private(f, o)
            self.gps(f, raw)
        else:
            for i, line in enumerate(raw.split('\n'), 1):
                self.text(f, f'line {i}', line)

    def plain_private(self, f, o):
        """Sealed datasets may only leave as private.enc.json."""
        if not isinstance(o, dict): return
        ids = []
        if isinstance(o.get('datasets'), list):
            ids = [d.get('id') for d in o['datasets'] if isinstance(d, dict)]
        elif isinstance(o.get('id'), str):      # a shard in days/, or a dataset written as its own file
            ids = [o['id']]
        stem = os.path.splitext(os.path.basename(f))[0]
        if stem in self.private and stem not in ids:
            ids.append(stem)
        for i in ids:
            if i in self.private: self.out.append({'file': f, 'where': '.datasets', 'kind': 'private dataset in plain form', 'sha': digest(i)})


def check_public(files=None):
    rules = json.load(open(repo('scripts', 'config', 'public-check.json'), encoding='utf-8'))
    try:
        rules['private_ids'] = json.load(open(repo('meta-log', 'data', 'privacy.json'), encoding='utf-8'))['private']
    except (OSError, ValueError, KeyError):
        rules['private_ids'] = []
    skip = rules.get('skip', [])
    c = Checker(rules, local_terms())
    never = rules.get('never_paths', [])
    if not files:
        for f in committable():
            if f.lower().endswith(RAW_EXT):
                c.out.append({'file': f, 'where': '', 'kind': 'raw export or database file', 'sha': ''})
            c.path(f, never)
    else:
        for f in files:
            c.path(f, never)
    for f in files or public_files():
        if not any(fnmatch.fnmatch(f, s) for s in skip):
            c.file(f)
        if f == STATUS_FILE:
            c.out.extend(status_private(f))
    return c.out


STATUS_FILE = 'status/data/projects.json'


def status_private(f):
    """STATUS//BOARD rows marked "private": true must never be committed (the page hides them, but the repo is public)."""
    try:
        items = json.load(open(repo(*f.split('/')), encoding='utf-8')).get('items', [])
    except (OSError, ValueError, AttributeError):
        return []
    return [{'file': f, 'where': f"items[{i}] {p.get('id', '')}", 'kind': 'private status row', 'sha': ''}
            for i, p in enumerate(items) if isinstance(p, dict) and p.get('private')]


def report(problems, limit=40):
    lines = [f"  {p['kind']:30} {p['file']}  {p['where'][:80]}" + (f"  (sha {p['sha']})" if p['sha'] else '') for p in problems[:limit]]
    if len(problems) > limit: lines.append(f'  ... and {len(problems) - limit} more')
    return '\n'.join(lines)
