"""Flatten symbolic SVGs: no <g>, no transforms – one <path> per shape with absolute coordinates.
GTK 4.20+ renders symbolic icons with its own SVG parser; simple flat paths are safest."""
import sys, re
from pathlib import Path
from svgelements import SVG, Shape, Path as SPath, Color

def fmt(d):
    return re.sub(r"(\d+\.\d{3})\d+", r"\1", d)

def flatten(f):
    svg = SVG.parse(str(f), reify=True)
    out = []
    for e in svg.elements():
        if not isinstance(e, Shape):
            continue
        p = SPath(e)
        p.reify()
        d = p.d()
        if not d.strip():
            continue
        fill = e.fill
        col = "#bebebe" if fill is None or fill.value is None else Color(fill).hexrgb
        attrs = [f'fill="{col}"']
        op = e.values.get("opacity")
        if op is not None and float(op) == 0:
            continue                    # invisible - old renderers drew these anyway
        if op not in (None, "1", 1, 1.0):
            attrs.append(f'opacity="{float(op):g}"')
        fo = e.values.get("fill-opacity")
        if fo not in (None, "1", 1, 1.0):
            attrs.append(f'fill-opacity="{float(fo):g}"')
        fr = e.values.get("fill-rule")
        if fr and fr != "nonzero":
            attrs.append(f'fill-rule="{fr}"')
        out.append(f'<path d="{fmt(d)}" {" ".join(attrs)}/>')
    w, h = int(svg.width or 16), int(svg.height or 16)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            + "".join(out) + "</svg>\n")

if __name__ == "__main__":
    for a in sys.argv[1:]:
        f = Path(a)
        f.write_text(flatten(f))
