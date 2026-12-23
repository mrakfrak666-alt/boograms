"""Put the shader scenes, palettes and engine together into static/js/gift3d.js.

    python tools/gift3d/build.py          minified shaders, for the site
    python tools/gift3d/build.py --raw    readable shaders, for finding errors
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
TARGET = HERE.parents[1] / "static" / "js" / "gift3d.js"


def squeeze(text):
    """Drop comments and spare spaces. Lines that start with # must stay on their own line."""
    lines = []
    for line in re.sub(r"//[^\n]*", "", text).split("\n"):
        line = line.strip()
        if not line:
            continue
        if line.startswith("#"):
            lines.append(f"\n{line}\n")
        else:
            line = re.sub(r"\s+", " ", line)
            lines.append(re.sub(r"\s*([=+*/,;<>?:(){}|&\[\]-])\s*", r"\1", line) + "\n")
    return re.sub(r"\n+", "\n", "".join(lines)).strip() + "\n"


def build(raw=False):
    read = lambda path: path.read_text(encoding="utf-8") if raw else squeeze(path.read_text(encoding="utf-8"))
    shaders = {name: read(HERE / f"{name}.glsl") for name in ("common", "shade", "main")}
    shaders["scenes"] = {path.stem: read(path) for path in sorted((HERE / "scenes").glob("*.glsl"))}
    engine = (HERE / "engine.js").read_text(encoding="utf-8")
    engine = engine.replace("/*__GLSL__*/{}", json.dumps(shaders, ensure_ascii=False))
    return engine.replace("/*__MODELS__*/", (HERE / "models.js").read_text(encoding="utf-8").strip())


if __name__ == "__main__":
    TARGET.write_text(build("--raw" in sys.argv), encoding="utf-8")
    print(f"{TARGET.relative_to(HERE.parents[1])}: {TARGET.stat().st_size // 1024} KB")
