"""Render the still pictures of the gifts and the animated stickers from the same 3D models the site shows.

    pip install playwright pillow && playwright install chromium
    python tools/gift3d/build.py
    python tools/gift3d/render.py gifts            all gifts
    python tools/gift3d/render.py gifts donut ufo  only these gifts
    python tools/gift3d/render.py stickers         all stickers, or name them as above

Set CHROME to the path of a browser to use that one instead of Playwright's.

No graphics card is needed, but without one a full run takes several minutes.
"""
import base64
import io
import os
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

STATIC = Path(__file__).parents[2] / "static"
GIFT_SIZE, STICKER_SIZE, FRAMES, LOOP_MS = 384, 288, 24, 1500


def open_page(browser, size):
    page = browser.new_page()
    page.set_content("<canvas id=c></canvas>")
    page.add_script_tag(content=(STATIC / "js" / "gift3d.js").read_text(encoding="utf-8"))
    page.evaluate("s => { const c = document.getElementById('c'); c.width = c.height = s; window.R = new Gift3D.Renderer(c); }", size)
    return page


def shot(page, kind, model, options):
    data = page.evaluate("([t, m, o]) => { R.draw(t, m, o); return document.getElementById('c').toDataURL('image/png'); }", [kind, model, options])
    return Image.open(io.BytesIO(base64.b64decode(data.split(",")[1]))).convert("RGBA")


def gifts(page, only):
    models = page.evaluate("Object.fromEntries(Object.entries(Gift3D.MODELS).map(([k, v]) => [k, Object.keys(v.models)]))")
    for kind in only or [name for name in models if name not in ("sticker", "cauldron", "name")]:
        for model in models[kind]:
            shot(page, kind, model, {"aa": 3}).save(STATIC / "gifts" / f"{kind}-{model}.webp", quality=86, method=6, alpha_quality=90)
        print(kind, len(models[kind]))


def stickers(page, only):
    for name in only or page.evaluate("Object.keys(Gift3D.MODELS.sticker.models)"):
        frames = [shot(page, "sticker", name, {"aa": 2, "time": index / FRAMES}) for index in range(FRAMES)]
        frames[0].save(STATIC / "stickers" / f"{name}.webp", save_all=True, append_images=frames[1:],
                       duration=round(LOOP_MS / FRAMES), loop=0, quality=78, method=4, alpha_quality=80)
        print(name)


if __name__ == "__main__":
    what, only = (sys.argv[1:2] or [""])[0], sys.argv[2:]
    if what not in ("gifts", "stickers"):
        sys.exit(__doc__)
    with sync_playwright() as tools:
        chrome = tools.chromium.launch(executable_path=os.environ.get("CHROME"), args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        if what == "gifts":
            gifts(open_page(chrome, GIFT_SIZE), only)
        else:
            stickers(open_page(chrome, STICKER_SIZE), only)
        chrome.close()
