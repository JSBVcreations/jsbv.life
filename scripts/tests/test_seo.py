"""Every page in scripts/dev/seo.py's table carries its share block, its card exists, and the sitemap matches."""
import importlib.util, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("seo", ROOT / "scripts/dev/seo.py")
seo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seo)


def test_every_page_has_block_and_card():
    for path, title, *_ in seo.PAGES:
        src = (ROOT / path / "index.html").read_text()
        assert src.count(seo.START) == 1, path
        assert re.search(r'<meta name="description" content="[^"]{20,}">', src), path
        assert f'<link rel="canonical" href="https://jsbv.life/{path}">' in src, path
        assert 'name="robots" content="noindex"' not in src, path
        if path:
            assert (ROOT / "og" / f"{seo.card_name(path)}.png").is_file(), path


def test_sitemap_lists_indexed_pages_only():
    xml = (ROOT / "sitemap.xml").read_text()
    locs = re.findall(r"<loc>https://jsbv.life/([^<]*)</loc>", xml)
    assert locs == [p for p, *_ in seo.PAGES]
    for path, _ in seo.NOINDEX:
        assert path not in locs
        assert 'name="robots" content="noindex"' in (ROOT / path / "index.html").read_text()


def test_block_is_current():
    """Re-running seo.py would change nothing (catches a hand edit inside the block)."""
    for path, title, *_ in seo.PAGES:
        src = (ROOT / path / "index.html").read_text()
        block = src[src.index(seo.START):src.index(seo.END) + len(seo.END) + 1]
        _, want = seo.head(path, title, seo.current_desc(src))
        assert block == want, path
