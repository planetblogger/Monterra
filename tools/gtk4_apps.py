#!/usr/bin/env python3
"""
Monterra – window buttons and look for GTK 4 / libadwaita programs and Flatpak programs

    python3 tools/gtk4_apps.py apply [SIZE]   traffic-light buttons in ~/.config/gtk-4.0/gtk.css,
                                              Flatpak programs may read Monterra (themes, icons)
    python3 tools/gtk4_apps.py remove         undo both

Why: libadwaita programs (e.g. Celluloid, Dialect) do not use the GTK theme's window buttons –
Linux Mint's patched libadwaita takes Mint-Y's, Flatpak programs bring their own libadwaita with
the GNOME look. The only stylesheet every GTK 4 program reads is ~/.config/gtk-4.0/gtk.css, so
the Monterra window buttons go there (in a marked block; anything else in the file stays).
Flatpak programs only see this file and ~/.themes / ~/.icons when they are allowed to – that is
what the Flatpak override does (read-only). GTK 3 and Electron programs in a Flatpak (e.g.
Vacuum Tube) then also find the Monterra theme.
"""
import re
import shutil
import subprocess
import sys
from pathlib import Path

HOME = Path.home()
CSS = HOME / ".config/gtk-4.0/gtk.css"
CONF = HOME / ".config/monterra-buttons.conf"
START = "/* monterra-gtk4 – Anfang (von Monterra verwaltet) */"
END = "/* monterra-gtk4 – Ende */"
FLATPAK_PATHS = ["~/.themes:ro", "~/.icons:ro", "xdg-config/gtk-4.0:ro", "xdg-config/gtk-3.0:ro"]

COLORS = {"close": ("#FF5F57", "#E0443E"), "minimize": ("#FEBC2E", "#DEA123"), "maximize": ("#28C840", "#1AAB29")}


def dot(c):
    return f"radial-gradient(circle closest-side, {c} 82%, alpha({c}, 0) 100%)"


def block(size):
    n = max(12, size - 2)                       # same as buttons.py: circle 2 px smaller than the setting
    glyph = round(n * 0.62)
    sel = lambda suffix="": ",\n".join(f"windowcontrols > button.{k}{suffix}" for k in COLORS)  # noqa: E731
    out = [START,
           "/* Fensterknöpfe in GTK-4- und libadwaita-Programmen: Schließen, Minimieren, Maximieren als Ampel */",
           "windowcontrols { border-spacing: 0; }",
           sel() + ",\n" + sel(":hover") + ",\n" + sel(":active") + ",\n" + sel(":backdrop") + " {",
           "  margin: 0; border: none; border-radius: 0; box-shadow: none; outline: none;",
           "  background-color: transparent; background-repeat: no-repeat; background-position: center;",
           f"  background-size: {n}px {n}px; min-width: {n}px; min-height: {n}px; padding: 0 {max(3, n // 4)}px;",
           "  color: transparent; transition: none; filter: none;",
           "}",
           ",\n".join(f"windowcontrols > button.{k} > image" for k in COLORS) + ",\n" +
           ",\n".join(f"windowcontrols > button.{k}:hover > image" for k in COLORS) + ",\n" +
           ",\n".join(f"windowcontrols > button.{k}:backdrop > image" for k in COLORS) + " {",
           "  background: none; box-shadow: none; padding: 0; margin: 0; filter: none;",
           f"  color: transparent; -gtk-icon-size: {glyph}px;",
           "}",
           ",\n".join(f"windowcontrols > button.{k}:hover > image" for k in COLORS) + " { color: rgba(0, 0, 0, 0.55); }"]
    for k, (c, pressed) in COLORS.items():
        out += [f"windowcontrols > button.{k}, windowcontrols > button.{k}:hover,",
                f"windowcontrols > button.{k}:backdrop:hover {{ background-image: {dot(c)}; }}",
                f"windowcontrols > button.{k}:active {{ background-image: {dot(pressed)}; }}",
                f"windowcontrols > button.{k}:backdrop {{ background-image: {dot('alpha(currentColor, 0.28)')}; }}"]
    out.append(END)
    return "\n".join(out) + "\n"


def size_from_conf():
    try:
        return int(CONF.read_text().strip())
    except (OSError, ValueError):
        return 16


def write_css(size):
    CSS.parent.mkdir(parents=True, exist_ok=True)
    text = CSS.read_text() if CSS.exists() else ""
    if CSS.is_symlink():                         # someone linked a whole theme here – keep it, add our block
        target = CSS.resolve()
        CSS.unlink()
        text = target.read_text() if target.exists() else ""
    pat = re.compile(re.escape(START) + r".*?" + re.escape(END) + r"\n?", re.S)
    text = pat.sub("", text).rstrip("\n")
    CSS.write_text((text + "\n\n" if text else "") + block(size))


def remove_css():
    if not CSS.exists() or CSS.is_symlink():
        return
    pat = re.compile(r"\n*" + re.escape(START) + r".*?" + re.escape(END) + r"\n?", re.S)
    text = pat.sub("", CSS.read_text()).strip("\n")
    if text:
        CSS.write_text(text + "\n")
    else:
        CSS.unlink()


def flatpak(on):
    if not shutil.which("flatpak"):
        return False
    opt = "--filesystem=" if on else "--nofilesystem="
    args = ["flatpak", "override", "--user"] + [opt + p for p in FLATPAK_PATHS]
    return subprocess.run(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def main(argv):
    cmd = argv[0] if argv else "apply"
    if cmd == "apply":
        size = int(argv[1]) if len(argv) > 1 and argv[1].isdigit() else size_from_conf()
        write_css(size)
        fp = flatpak(True)
        print(f"GTK-4-Programme: Monterra-Fensterknöpfe ({size} px) in {CSS}"
              + ("; Flatpak-Programme dürfen Monterra lesen." if fp else "."))
    elif cmd == "remove":
        remove_css()
        flatpak(False)
        print("Monterra-Einstellungen für GTK-4- und Flatpak-Programme entfernt.")
    else:
        print(__doc__)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
