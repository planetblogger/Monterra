#!/usr/bin/env python3
"""
Baut Monterra in allen 13 Akzentfarben und legt für jede Farbe nur die Dateien ab,
die sich von der blauen Grundfassung unterscheiden (spart rund 90 % Platz).

usage: make_accents.py PAKET_THEMES_DIR [MINT_THEMES_QUELLEN]   (z. B. …/Monterra/themes)
  -> THEMES/Monterra, THEMES/Monterra-Dark          (Blue, vollständig)
     THEMES/accents/<Colour>/Monterra[-Dark]/…       (nur Abweichungen)
"""
import filecmp
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
# accent colours and window buttons: the same modules the installed tools use (tools/)
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import accent as accents  # noqa: E402

TMP = Path("/tmp/monterra-accents")


def build(name):
    env = dict(os.environ, MONTERRA_ACCENT=name, MONTERRA_WORK=str(TMP / "work" / name),
               MONTERRA_DIST=str(TMP / "dist" / name))
    subprocess.run([sys.executable, str(HERE / "build.py")] + sys.argv[2:3], env=env, check=True,
                   stdout=subprocess.DEVNULL)
    return name


if __name__ == "__main__":
    out = Path(sys.argv[1])
    shutil.rmtree(TMP, ignore_errors=True)
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(build, accents.NAMES))
    base = TMP / "dist" / "Blue"
    for t in ("Monterra", "Monterra-Dark"):
        shutil.rmtree(out / t, ignore_errors=True)
        shutil.copytree(base / t, out / t, symlinks=True)
    shutil.rmtree(out / "accents", ignore_errors=True)
    for name in accents.NAMES:
        if name == "Blue":
            continue
        src = TMP / "dist" / name
        n = 0
        for f in src.rglob("*"):
            if not f.is_file():
                continue
            rel = f.relative_to(src)
            b = base / rel
            if b.is_file() and filecmp.cmp(f, b, shallow=False):
                continue
            dst = out / "accents" / name / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, dst)
            n += 1
        print(f"{name}: {n} Dateien")
