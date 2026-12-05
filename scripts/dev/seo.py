"""Share previews and search metadata for every page (dev tool, run by hand; stdlib only).

Inputs: the PAGES table below and each page's current description (`<meta name="description">`).
Outputs: the head block after `<title>` in every listed page (title, description, canonical, icons, Open Graph,
  Twitter card), sitemap.xml, robots.txt, and with --cards the 1200x630 share cards in og/ (headless Chrome renders
  scripts/dev/og_card.html; needs network for Google Fonts).
Privacy: writes only page titles and descriptions that are already public. Pages marked index=False (sign-in,
  redirect stubs, 404) get noindex and stay out of the sitemap; /api/ is disallowed in robots.txt (account/ is noindex instead, so crawlers can read that tag).

Run from the repo root: `python3 scripts/dev/seo.py` (head + sitemap + robots), add `--cards` to redraw og/*.png.
Re-running is safe: it replaces its own block. A new page: add a row here and run it.
"""
import html, re, subprocess, sys, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = "https://jsbv.life"

# path, display title, accent (theme.css --tab-accent), card chips, card line (short; None = page description)
PAGES = [
    ("",              "JSBV.LIFE",     "#3ff0ff", "steps,music,trail,photos", "A decade of logs from my phone, my headphones and my feet."),
    ("pct-training/", "PCT//PREP",     "#b6ff5c", "plan,calendar,pace", "Training for a northbound Pacific Crest Trail thru-hike starting March 1, 2027."),
    ("step-song/",    "STEP//SONG",    "#3ff0ff", "decade,day,cuts", "Ten years of Apple Health steps and Spotify plays on one clock."),
    ("trail/",        "AT//2019",      "#ff3fb4", "log,radio,replay", "The songs I walked the Appalachian Trail to in 2019, day by day."),
    ("timelines/",    "TIME//LINES",   "#ff6fd8", "overview,compare,after", "Stretches of life laid over the daily numbers."),
    ("phone/",        "PHONE//LINES",  "#3ff0ff", "people,rhythm,links", "17 months of calls, texts and data, with every person anonymized."),
    ("writing/",      "WORD//COUNT",   "#ffd84a", "habit,pace,links", "Every writing session: words, projects and pace."),
    ("games/",        "GAME//LOG",     "#9b7bff", "daily,records,fortnite", "Daily web game scores, all-time highs and lows, and every Fortnite season since 2017."),
    ("fitness/",      "IRON//LOG",     "#ffb347", "tally,PRs,big four", "Every lifting session, run and pushup log from 2015 to 2024."),
    ("body/",         "BODY//MAP",     "#ff4d6d", "load,recovery,last hit", "Training load by muscle group: what was hit, when, and what is still recovering."),
    ("photo-library/","PHOTO//SORT",   "#ffb347", "captured,worklog,space", "Tracking the cleanup of a 111,000-item photo library. Numbers only."),
    ("sky/",          "SKY//LOG",      "#ffb347", "houses,planets,moon", "The sky right now: houses, planets and the Moon around a turning Earth."),
    ("astro/",        "SKY//LOG",      "#c7a6ff", "transits,periods,lens", "Ten years of the sky against ten years of data."),
    ("months/",       "REPORT//CARDS", "#9b7bff", "months,seasons", "One report card per month: fitness and health graded A to F."),
    ("college/",      "COLLEGE//LOAD", "#9b7bff", "GPA,load,roles", "UMaine 2015–2019, semester by semester."),
    ("status/",       "STATUS//BOARD", "#b6ff5c", "board,table,heatmap", "Every project, its status, last activity and next steps."),
]
# Pages that stay out of search: (path, title). Redirect stubs keep their own minimal head.
NOINDEX = [("account/", "ACCOUNT")]

START, END = "<!-- seo:start (scripts/dev/seo.py) -->", "<!-- seo:end -->"
# Lines the old hand-written heads carried; the generated block replaces them.
OLD = re.compile(r'^\s*<(?:link rel="(?:icon|apple-touch-icon|canonical|manifest)"|meta (?:name="(?:description|theme-color|robots|twitter:[a-z:]+)"|property="og:[a-z:_]+"))[^>]*>\s*\n', re.M)


def a(s):
    return html.escape(s, quote=False).replace('"', "&quot;")


def card_name(path):
    return (path.strip("/") or "home").replace("/", "-")


def head(path, title, desc, index=True):
    full = title if title == "JSBV.LIFE" else f"{title} · JSBV.LIFE"
    up = "../" * path.count("/")
    url = f"{SITE}/{path}"
    alt = full if title == "JSBV.LIFE" else f"{title} on JSBV.LIFE"
    img = f"{SITE}/og/{card_name(path)}.png" if index and path else f"{SITE}/og.png"  # home keeps og.png
    lines = [
        START,
        f'<meta name="description" content="{a(desc)}">' if desc else None,
        '<meta name="robots" content="noindex">' if not index else None,
        f'<link rel="canonical" href="{url}">',
        f'<link rel="icon" href="{up}favicon.svg" type="image/svg+xml">',
        f'<link rel="icon" href="{up}favicon-32.png" type="image/png" sizes="32x32">',
        f'<link rel="apple-touch-icon" href="{up}apple-touch-icon.png">',
        f'<link rel="manifest" href="{up}site.webmanifest">',
        '<meta name="theme-color" content="#07060f">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="JSBV.LIFE">',
        '<meta property="og:locale" content="en_US">',
        f'<meta property="og:title" content="{a(full)}">',
        f'<meta property="og:description" content="{a(desc)}">' if desc else None,
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{img}">',
        '<meta property="og:image:type" content="image/png">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{a(alt)}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{a(full)}">',
        f'<meta name="twitter:description" content="{a(desc)}">' if desc else None,
        f'<meta name="twitter:image" content="{img}">',
        f'<meta name="twitter:image:alt" content="{a(alt)}">',
        END,
    ]
    return full, "\n".join(l for l in lines if l) + "\n"


def current_desc(src):
    m = re.search(r'<meta name="description" content="([^"]*)"', src) or re.search(r'<meta property="og:description" content="([^"]*)"', src)
    return html.unescape(m.group(1)) if m else ""


def rewrite(path, title, index=True):
    f = ROOT / path / "index.html"
    src = f.read_text()
    desc = current_desc(src)  # before the old block goes: it holds the description on a re-run
    src = re.sub(re.escape(START) + r".*?" + re.escape(END) + r"\n", "", src, flags=re.S)
    src = OLD.sub("", src)
    full, block = head(path, title, desc, index)
    src, n = re.subn(r"<title>[^<]*</title>\n", lambda _: f"<title>{html.escape(full)}</title>\n{block}", src, count=1)
    if n != 1:
        sys.exit(f"{f}: no <title> line")
    f.write_text(src)
    return desc


def sitemap():
    urls = "".join(f"  <url><loc>{SITE}/{p}</loc></url>\n" for p, *_ in PAGES)
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + "</urlset>\n")
    (ROOT / "robots.txt").write_text(
        "User-agent: *\nDisallow: /api/\n\nSitemap: " + SITE + "/sitemap.xml\n")


def cards(descs):
    (ROOT / "og").mkdir(exist_ok=True)
    tpl = (ROOT / "scripts/dev/og_card.html").as_uri()
    for (path, title, accent, chips, line), desc in zip(PAGES, descs):
        if not path:
            continue  # the home page keeps the hand-made og.png
        q = urllib.parse.urlencode({"t": title, "a": accent, "c": chips, "d": line or desc})
        out = ROOT / "og" / f"{card_name(path)}.png"
        subprocess.run(["google-chrome", "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                        "--window-size=1200,630", "--virtual-time-budget=8000", f"--screenshot={out}", f"{tpl}?{q}"],
                       check=True, capture_output=True)
        print("card", out.relative_to(ROOT))


if __name__ == "__main__":
    descs = [rewrite(p, t) for p, t, *_ in PAGES]
    for p, t in NOINDEX:
        rewrite(p, t, index=False)
    sitemap()
    if "--cards" in sys.argv:
        cards(descs)
    print(f"{len(PAGES)} pages indexed, {len(NOINDEX)} noindex; sitemap.xml + robots.txt written")
