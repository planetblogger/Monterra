#!/bin/bash
# =====================================================================
#  Monterra – Hintergrundbilder systemweit bereitstellen
#
#     sudo bash tools/wallpapers.sh           -> Bilder nach /usr/share/backgrounds/Monterra
#     sudo bash tools/wallpapers.sh --remove  -> wieder entfernen
#
#  Wie die Hintergründe von Linux Mint: Die Bilder liegen in /usr/share/backgrounds,
#  und Systemeinstellungen → Hintergründe zeigt sie als eigene Sammlung „Monterra“
#  (Liste in /usr/share/cinnamon-background-properties/monterra.xml).
# =====================================================================
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
if [ "$(id -u)" -ne 0 ]; then
  exec sudo bash "$0" "$@"
fi

DEST=/usr/share/backgrounds/Monterra
LIST=/usr/share/cinnamon-background-properties/monterra.xml

if [ "${1:-}" = "--remove" ]; then
  rm -f "$LIST"
  for f in "$ROOT"/wallpapers/Monterra-*.jpg; do rm -f "$DEST/$(basename "$f")"; done
  rm -f "$DEST"/Monterra-*-Light.jpg "$DEST"/Monterra-*-Dark.jpg
  rmdir "$DEST" 2>/dev/null || true        # bleibt, solange z. B. noch das Anmeldebild darin liegt
  echo "Monterra-Hintergründe aus $DEST entfernt."
  exit 0
fi

ls "$ROOT"/wallpapers/Monterra-*.jpg >/dev/null 2>&1 || { echo "Ordner 'wallpapers' nicht gefunden."; exit 1; }
mkdir -p "$DEST" "$(dirname "$LIST")"
rm -f "$DEST"/Monterra-*-Light.jpg "$DEST"/Monterra-*-Dark.jpg     # Motive früherer Versionen
cp "$ROOT"/wallpapers/Monterra-*.jpg "$DEST/"
chmod 755 "$DEST"; chmod 644 "$DEST"/*.jpg

{
  echo '<?xml version="1.0" encoding="UTF-8"?>'
  echo '<!DOCTYPE wallpapers SYSTEM "gnome-wp-list.dtd">'
  echo '<wallpapers>'
  for f in "$DEST"/Monterra-*-Light.jpg "$DEST"/Monterra-*-Dark.jpg; do
    [ -f "$f" ] || continue
    name="$(basename "$f" .jpg | tr '-' ' ')"
    printf '  <wallpaper deleted="false">\n    <name>%s</name>\n    <filename>%s</filename>\n' "$name" "$f"
    printf '    <options>zoom</options>\n    <shade_type>solid</shade_type>\n    <pcolor>#000000</pcolor>\n    <scolor>#000000</scolor>\n  </wallpaper>\n'
  done
  echo '</wallpapers>'
} > "$LIST"
chmod 644 "$LIST"
echo "Hintergründe in $DEST abgelegt (Systemeinstellungen → Hintergründe → Monterra)."
