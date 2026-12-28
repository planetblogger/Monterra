#!/usr/bin/env python3
"""
Anmeldebildschirm für Monterra: zu jedem Desktop-Hintergrund ein ruhiges Bild
in Milchglas-Optik – stark weichgezeichnet, etwas farbiger, zur Mitte hin ein
etwas Licht hinter dem Anmeldefeld, zum Rand hin sanft dunkler. Dazu das
Monterra-Zeichen mit Schriftzug für die linke untere Ecke.

usage: login_backgrounds.py SRC_DIR OUT_DIR      (SRC: Monterra-*.jpg, 3840x2160)
       -> OUT_DIR/Monterra-Login-<Motiv>-<Variante>.jpg   (2560x1440)
          OUT_DIR/colors.txt                               (Ersatzfarbe je Bild)
          OUT_DIR/monterra-login-logo.png                  (Zeichen + Schriftzug)

Die Bilder sind weich – 2560x1440 reicht auch für 4K-Bildschirme und hält das Paket klein.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H = 2560, 1440
ROOT = Path(__file__).resolve().parents[2]
# helle Motive etwas stärker abdunkeln, damit weiße Schrift gut lesbar bleibt
DIM = {"Light": 0.76, "Dark": 0.94}
SATURATION = 1.12


def login(src):
    im = cv2.imread(str(src), cv2.IMREAD_COLOR)                 # BGR, uint8
    small = cv2.resize(im, (W // 8, H // 8), interpolation=cv2.INTER_AREA)
    small = cv2.GaussianBlur(small, (0, 0), 7.5)                # ≈ 60 px at full size
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 1] = np.clip(hsv[..., 1] * SATURATION, 0, 255)
    small = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR).astype(np.float32)

    variant = Path(src).stem.split("-")[-1]
    h, w = small.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    nx, ny = (x / w - 0.5) * 2, (y / h - 0.5) * 2
    vignette = 1.0 - 0.16 * np.clip(nx * nx * 0.6 + ny * ny * 0.9, 0, 1.5)
    glow = 1.0 + 0.07 * np.exp(-((nx / 0.6) ** 2 + (ny / 0.5) ** 2))   # a little light behind the login box
    shade = DIM.get(variant, 0.85) * vignette * glow
    small = np.clip(small * shade[..., None], 0, 255)
    mean = small.reshape(-1, 3).mean(0)

    big = cv2.resize(small, (W, H), interpolation=cv2.INTER_CUBIC)
    big += np.random.default_rng(1).uniform(-1.2, 1.2, big.shape).astype(np.float32)  # no banding in JPEG
    out = np.clip(big + 0.5, 0, 255).astype(np.uint8)
    b, g, r = (int(v) for v in mean)
    return out, "#%02X%02X%02X" % (r, g, b)


def logo(path):
    """white Monterra sign and name, with room on the left (the greeter puts it at the very edge)"""
    scale = 2                                                      # drawn large, then reduced: smooth edges
    mark = ROOT / "components/menubar/monterra-menubar@monterra/icons/monterra-logo-symbolic.svg"
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "mark.png"
        subprocess.run(["rsvg-convert", "-w", str(34 * scale), "-h", str(34 * scale), str(mark), "-o", str(png)], check=True)
        sign = Image.open(png).convert("RGBA")
    alpha = sign.getchannel("A")
    sign = Image.new("RGBA", sign.size, (255, 255, 255, 255))
    sign.putalpha(alpha)
    font = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", 23 * scale)
    canvas = Image.new("RGBA", (300 * scale, 56 * scale), (0, 0, 0, 0))
    canvas.alpha_composite(sign, (40 * scale, 11 * scale))
    d = ImageDraw.Draw(canvas)
    d.text((86 * scale, 28 * scale), "Monterra", font=font, fill=(255, 255, 255, 255), anchor="lm")
    canvas = canvas.resize((300, 56), Image.LANCZOS)
    a = np.asarray(canvas.getchannel("A"), dtype=np.float32) * 0.86   # a little quieter than pure white
    canvas.putalpha(Image.fromarray(a.astype(np.uint8)))
    canvas.save(path)


if __name__ == "__main__":
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    dst.mkdir(parents=True, exist_ok=True)
    lines = []
    for f in sorted(src.glob("Monterra-*.jpg")):
        name = "Monterra-Login-" + f.stem[len("Monterra-"):] + ".jpg"
        im, col = login(f)
        cv2.imwrite(str(dst / name), im, [cv2.IMWRITE_JPEG_QUALITY, 88])
        lines.append(f"{name} {col}")
        print("written", name, col)
    (dst / "colors.txt").write_text("\n".join(lines) + "\n")
    logo(dst / "monterra-login-logo.png")
    print("written monterra-login-logo.png")
