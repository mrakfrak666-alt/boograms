"""Build Boogram as a set of plain files that needs no server at all: python3 tools/build_offline.py [folder]

The result (dist/ by default) is the offline mode of the app: games, the town, gifts, the market with characters.
Put the folder on any static hosting, GitHub Pages for example. After the first visit it opens without a network
and can be added to the home screen.
"""
import json
import pathlib
import re
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from jinja2 import Environment, FileSystemLoader  # noqa: E402  (comes with Flask)

import gifts  # noqa: E402
import market  # noqa: E402
import offline  # noqa: E402

CONFIG = {"BOO_DAILY": (25, 35, 45, 60, 80, 100, 150), "BOO_WELCOME": 300, "BOO_GAMES_DAILY": 100}


def build(target):
    target = pathlib.Path(target)
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(ROOT / "static", target / "static")
    names, trade = market.public_rules()
    rules = json.dumps(offline.rules({**gifts.public_catalog(), "names": names, "market": trade}, CONFIG), ensure_ascii=False, separators=(",", ":"))
    (target / "offline.json").write_text(rules, encoding="utf-8")
    prints = {**offline.prints(target / "static"), "offline.json": offline.print_of(rules.encode())}
    version = offline.print_of(json.dumps(prints).encode())

    pages = Environment(loader=FileSystemLoader(ROOT / "templates"))
    page = pages.get_template("index.html").render(interface_language="ru", version=version, socket="")
    page = page.replace('<script src=""></script>', "").replace("/static/manifest.webmanifest", "./manifest.webmanifest").replace('"/static/', '"./static/')
    page, found = re.subn(r"window\.BOOGRAM = \{.*?\};", lambda _: "window.BOOGRAM = " + json.dumps({
        "assets": "./static/", "version": version, "local": True, "serverless": True, "worker": "./sw.js", "rules": "./offline.json",
    }) + ";", page)
    assert found == 1 and '"/static' not in page, "the page has changed: adapt tools/build_offline.py"
    (target / "index.html").write_text(page, encoding="utf-8")
    (target / "sw.js").write_text(pages.get_template("sw.js").render(version=version, files=prints, socket=""), encoding="utf-8")
    manifest = json.loads((target / "static/manifest.webmanifest").read_text(encoding="utf-8"))
    manifest.update(start_url="./", scope="./", icons=[{**icon, "src": "." + icon["src"]} for icon in manifest["icons"]])
    (target / "manifest.webmanifest").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (target / ".nojekyll").touch()
    files = [path for path in target.rglob("*") if path.is_file()]
    return len(files), sum(path.stat().st_size for path in files)


if __name__ == "__main__":
    count, size = build(sys.argv[1] if len(sys.argv) > 1 else ROOT / "dist")
    print(f"{count} files, {size // 1024} KB")
