#!/bin/bash
# =====================================================================
#  Monterra – geführte Installation (alle Schritte mit Auswahl)
#  Monterra – guided setup · Monterra – instalación guiada
#
#     bash setup.sh            -> Monterra-Assistent (eigenes Fenster mit Vorschaubildern)
#     bash setup.sh --classic  -> Fragen in einzelnen Fenstern (Zenity)
#     bash setup.sh --text     -> Fragen im Terminal
#     bash setup.sh --lang=en  -> Sprache vorwählen (de | en | es)
#     bash setup.sh --answers=DATEI -> ohne Fragen, Antworten aus DATEI (benutzt der Assistent;
#                                      Passwort ggf. als erste Zeile auf der Standardeingabe)
#
#  Für Linux Mint 27 (Cinnamon 6.8) in der Wayland-Sitzung. Entfernen geht in jeder Sitzung.
#  Bitte im entpackten Monterra-Ordner aus einem Terminal starten
#  (für Boot-Splash, Anmeldebildschirm usw. wird einmal das Passwort abgefragt).
#  Protokoll / log: ~/monterra-installer.log
#  Texte: tools/languages/de.sh, en.sh, es.sh
# =====================================================================
HERE="$(cd "$(dirname "$0")" && pwd)"
LOG="$HOME/monterra-installer.log"
UI="zenity"
LANG_SEL=""
# Umlaute in Dialogen brauchen eine UTF-8-Umgebung
[ "$(locale charmap 2>/dev/null)" = "UTF-8" ] || export LC_ALL=C.UTF-8
ANSWERS=""
CLASSIC=0
for a in "$@"; do
  case "$a" in
    --text) UI="text" ;;
    --classic) CLASSIC=1 ;;
    --lang=*) LANG_SEL="${a#--lang=}" ;;
    --answers=*) ANSWERS="${a#--answers=}" ;;
  esac
done
if [ -n "$ANSWERS" ]; then
  # shellcheck disable=SC1090
  . "$ANSWERS" || { echo "@@DONE error"; exit 1; }
  UI="answers"
fi
# Mit grafischer Oberfläche: der Monterra-Assistent (fällt auf die Einzeldialoge zurück, wenn GTK fehlt)
if [ "$UI" = "zenity" ] && [ "$CLASSIC" = 0 ] && [ -n "$WAYLAND_DISPLAY$DISPLAY" ] && \
   python3 -c 'import gi; gi.require_version("Gtk", "3.0"); from gi.repository import Gtk' 2>/dev/null; then
  exec python3 "$HERE/tools/wizard.py" "$@"
fi
if [ "$UI" != "answers" ]; then
  [ -z "$WAYLAND_DISPLAY$DISPLAY" ] && UI="text"
  command -v zenity >/dev/null || UI="text"
fi

# Per Doppelklick gestartet? -> in einem Terminalfenster neu öffnen (für die Passwortabfrage)
if [ "$UI" != "answers" ] && [ ! -t 0 ] && [ -z "$MONTERRA_IN_TERM" ] && [ -n "$WAYLAND_DISPLAY$DISPLAY" ]; then
  export MONTERRA_IN_TERM=1
  if command -v gnome-terminal >/dev/null; then exec gnome-terminal --title="Monterra" -- bash "$0" "$@"
  elif command -v x-terminal-emulator >/dev/null; then exec x-terminal-emulator -e bash "$0" "$@"; fi
fi

# ------------------------------------------------------------------ Sprache / language / idioma
if [ ! -f "$HERE/tools/languages/de.sh" ]; then
  echo "Bitte im entpackten Monterra-Ordner starten. / Please start inside the unpacked Monterra folder."
  exit 1
fi
case "${LANG_SEL:-${LC_ALL:-${LC_MESSAGES:-$LANG}}}" in
  en*) LANG_DEF=en ;; es*) LANG_DEF=es ;; *) LANG_DEF=de ;;
esac
if [ -z "$LANG_SEL" ]; then
  LQ="Sprache · Language · Idioma"
  if [ "$UI" = "zenity" ]; then
    LANG_SEL=$(zenity --list --radiolist --title="Monterra" --text="$LQ" --width=420 --height=260 \
      --ok-label="OK" --cancel-label="Abbrechen · Cancel · Cancelar" --column="" --column="key" --column="" --hide-column=2 --print-column=2 \
      "$([ $LANG_DEF = de ] && echo TRUE || echo FALSE)" de "Deutsch" \
      "$([ $LANG_DEF = en ] && echo TRUE || echo FALSE)" en "English" \
      "$([ $LANG_DEF = es ] && echo TRUE || echo FALSE)" es "Español" 2>/dev/null) || exit 0
  else
    echo; echo "$LQ"
    echo "  1) Deutsch"; echo "  2) English"; echo "  3) Español"
    read -r -p "[1-3, Enter = $LANG_DEF]: " ans
    case "$ans" in 1) LANG_SEL=de ;; 2) LANG_SEL=en ;; 3) LANG_SEL=es ;; *) LANG_SEL=$LANG_DEF ;; esac
  fi
fi
case "$LANG_SEL" in de|en|es) ;; *) LANG_SEL=$LANG_DEF ;; esac
# shellcheck source=tools/languages/de.sh
. "$HERE/tools/languages/$LANG_SEL.sh"
TITLE="$S_TITLE"
# gewählte Sprache merken (z. B. für die Symbolwerkstatt)
mkdir -p "$HOME/.config" && echo "$LANG_SEL" > "$HOME/.config/monterra-sprache.conf"

[ -n "$MONTERRA_IN_TERM" ] && trap 'echo; read -r -p "$S_ENTER_CLOSE" _' EXIT

if [ "$(id -u)" -eq 0 ]; then
  echo -e "$S_NO_SUDO"; exit 1
fi
if [ ! -f "$HERE/tools/setup.sh" ] || [ ! -d "$HERE/themes/Monterra" ]; then
  echo "$S_WRONG_DIR"; exit 1
fi

# ------------------------------------------------------------------ UI helpers
# radio KEY-DEFAULT "Frage" key1 "Text 1" key2 "Text 2" …   -> gewählter key
radio() {
  local def="$1" question="$2"; shift 2
  if [ "$UI" = "zenity" ]; then
    local args=() k t
    while [ $# -gt 0 ]; do
      k="$1"; t="$2"; shift 2
      [ "$k" = "$def" ] && args+=(TRUE "$k" "$t") || args+=(FALSE "$k" "$t")
    done
    zenity --list --radiolist --title="$TITLE" --text="$question" --width=660 --height=440 --ok-label="$S_NEXT" --cancel-label="$S_CANCEL" \
      --column="" --column="key" --column="$S_COL_CHOICE" --hide-column=2 --print-column=2 "${args[@]}" 2>/dev/null
    return $?
  fi
  echo >&2; echo -e "$question" >&2
  local keys=() i=1 k t
  while [ $# -gt 0 ]; do
    k="$1"; t="$2"; shift 2
    keys+=("$k")
    [ "$k" = "$def" ] && echo "  $i) $t   [$S_DEFAULT]" >&2 || echo "  $i) $t" >&2
    i=$((i + 1))
  done
  local ans; read -r -p "$S_PROMPT_CHOICE" ans
  if [[ "$ans" =~ ^[0-9]+$ ]] && [ "$ans" -ge 1 ] && [ "$ans" -le "${#keys[@]}" ]; then
    echo "${keys[$((ans - 1))]}"
  else
    echo "$def"
  fi
}

# slider "Frage" MIN MAX STEP DEFAULT   -> Zahl
slider() {
  local question="$1" min="$2" max="$3" stp="$4" def="$5"
  if [ "$UI" = "zenity" ]; then
    zenity --scale --title="$TITLE" --text="$question" --width=560 --ok-label="$S_NEXT" --cancel-label="$S_CANCEL" \
      --min-value="$min" --max-value="$max" --step="$stp" --value="$def" 2>/dev/null
    return $?
  fi
  echo >&2; echo -e "$question" >&2
  local ans
  # shellcheck disable=SC2059
  read -r -p "$(printf "$S_PROMPT_SIZE" "$def")" ans
  if [[ "$ans" =~ ^[0-9]+$ ]] && [ "$ans" -ge "$min" ] && [ "$ans" -le "$max" ]; then
    echo $(( (ans - min) / stp * stp + min ))       # auf den nächsten gültigen Schritt abrunden
  else
    echo "$def"
  fi
}

# Auswahl mit Vorschaubildern (eigenes kleines GTK-Fenster), sonst Liste
HAS_PICK=0
if [ "$UI" = "zenity" ] && python3 -c 'import gi; gi.require_version("Gtk", "3.0"); from gi.repository import Gtk' 2>/dev/null; then
  HAS_PICK=1
fi
# pick KEY-DEFAULT "Frage" SPALTEN key1 bild1 "Text 1" …   -> gewählter key
pick() {
  local def="$1" question="$2" cols="$3"; shift 3
  python3 "$HERE/tools/image_picker.py" --title "$TITLE" --text "$question" --ok "$S_NEXT" --cancel "$S_CANCEL" \
    --default "$def" --columns "$cols" "$@" 2>/dev/null
}

# check "Frage" key1 on|off "Text 1" …   -> gewählte keys, durch ":" getrennt
check() {
  local question="$1"; shift
  if [ "$UI" = "zenity" ]; then
    local args=() k s t
    while [ $# -gt 0 ]; do
      k="$1"; s="$2"; t="$3"; shift 3
      [ "$s" = "on" ] && args+=(TRUE "$k" "$t") || args+=(FALSE "$k" "$t")
    done
    zenity --list --checklist --title="$TITLE" --text="$question" --width=760 --height=520 --ok-label="$S_NEXT" --cancel-label="$S_CANCEL" --separator=":" \
      --column="" --column="key" --column="$S_COL_PART" --hide-column=2 --print-column=2 "${args[@]}" 2>/dev/null
    return $?
  fi
  echo >&2; echo -e "$question" >&2
  local out="" k s t ans yes
  case "$LANG_SEL" in es) yes='^[SsYy]' ;; de) yes='^[JjYy]' ;; *) yes='^[Yy]' ;; esac
  while [ $# -gt 0 ]; do
    k="$1"; s="$2"; t="$3"; shift 3
    local y="${S_YES:0:1}" n="${S_NO:0:1}" d
    if [ "$s" = "on" ]; then d="${y^^}/${n,,}"; else d="${y,,}/${n^^}"; fi
    read -r -p "  $t? [$d] " ans
    if [ -z "$ans" ]; then [ "$s" = "on" ] && out="$out:$k"
    elif [[ "$ans" =~ $yes ]]; then out="$out:$k"; fi
  done
  echo "${out#:}"
}

yesno() {
  [ "$UI" = "answers" ] && return 0
  if [ "$UI" = "zenity" ]; then
    zenity --question --title="$TITLE" --width=560 --ok-label="$S_YES" --cancel-label="$S_NO" --text="$1" 2>/dev/null
    return $?
  fi
  echo; echo -e "$1"; local a yes
  case "$LANG_SEL" in es) yes='^[SsYy]' ;; de) yes='^[JjYy]' ;; *) yes='^[Yy]' ;; esac
  local y="${S_YES:0:1}" n="${S_NO:0:1}"
  read -r -p "[${y^^}/${n,,}] " a
  [ -z "$a" ] || [[ "$a" =~ $yes ]]
}

info() {
  if [ "$UI" = "answers" ]; then echo "@@INFO $1"; return; fi
  if [ "$UI" = "zenity" ]; then
    zenity --info --title="$TITLE" --width=580 --text="$1" 2>/dev/null
  else
    echo; echo -e "$1"
  fi
}

abort() { echo "$S_ABORT"; exit 0; }

# ------------------------------------------------------------------ run helpers
FAILED=()
step() {   # step "Beschreibung" befehl …
  local desc="$1"; shift
  echo
  [ "$UI" = "answers" ] && echo "@@STEP $desc"
  echo "▶ $desc"
  echo "==== $(date '+%F %T') $desc" >> "$LOG"
  if "$@" 2>&1 | tee -a "$LOG" | sed 's/^/   /'; then
    [ "${PIPESTATUS[0]}" -eq 0 ] && return 0
  fi
  FAILED+=("$desc")
  [ "$UI" = "answers" ] && echo "@@FAIL $desc"
  # shellcheck disable=SC2059
  echo "   $(printf "$S_STEP_FAILED" "$LOG")"
  return 1
}

sudo_keepalive() {
  if [ "$UI" = "answers" ]; then
    # Passwort kommt vom Assistenten als erste Zeile der Standardeingabe (nur im Speicher)
    IFS= read -r MONTERRA_PW || MONTERRA_PW=""
    [ -n "$MONTERRA_PW" ] || return 1
    printf '%s\n' "$MONTERRA_PW" | command sudo -S -p '' -v 2>/dev/null || return 1
    sudo() { printf '%s\n' "$MONTERRA_PW" | command sudo -S -p '' "$@"; }
    return 0
  fi
  echo
  echo "$S_SUDO_ASK"
  sudo -v || { echo "$S_SUDO_SKIP"; return 1; }
  ( while kill -0 $$ 2>/dev/null; do sudo -n true 2>/dev/null; sleep 50; done ) &
  return 0
}

# Installieren nur unter Linux Mint 27 (Cinnamon 6.8 oder neuer) in der Wayland-Sitzung.
# Gibt den Schlüssel der Meldung aus, wenn es hier nicht geht (leer = in Ordnung).
# MONTERRA_SKIP_CHECK=1 überspringt die Prüfung (nur für Tests).
env_problem() {
  [ "$MONTERRA_SKIP_CHECK" = 1 ] && return 0
  [ "$XDG_SESSION_TYPE" = wayland ] || { echo S_E_NEED_WAYLAND; return 0; }
  local v; v="$(cinnamon --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -1)"
  [ -n "$v" ] && ! printf '6.8\n%s\n' "$v" | sort -V -C && echo S_E_NEED_MINT27
  return 0
}

# Erweiterungen früherer Versionen, die es nicht mehr gibt: Fensterschatten (bis 1.7, wirkten
# unter Wayland nur auf X11-Programme) und Fenstergröße/-position merken (bis 1.7)
RETIRED_EXT=(monterra-window-shadows@monterra monterra-fenster@monterra
             monterra-window-size@monterra monterra-fenstergroesse@monterra)

has_retired() {
  local uuid
  for uuid in "${RETIRED_EXT[@]}"; do
    [ -d "$HOME/.local/share/cinnamon/extensions/$uuid" ] && return 0
  done
  return 1
}

# abschalten und löschen, samt Übersetzungen, Einstellungen und gemerkten Fenstergrößen
drop_retired() {
  python3 - "${RETIRED_EXT[@]}" <<'PY'
import ast, subprocess, sys
raw = subprocess.run(["gsettings", "get", "org.cinnamon", "enabled-extensions"], capture_output=True, text=True).stdout.strip().replace("@as ", "")
items = [i for i in (ast.literal_eval(raw) if raw else []) if i not in sys.argv[1:]]
subprocess.run(["gsettings", "set", "org.cinnamon", "enabled-extensions", str(items)], check=True)
PY
  local uuid
  for uuid in "${RETIRED_EXT[@]}"; do
    rm -rf "$HOME/.local/share/cinnamon/extensions/$uuid" "$HOME/.config/cinnamon/spices/$uuid"
    rm -f "$HOME"/.local/share/locale/*/LC_MESSAGES/"$uuid".mo
  done
  rm -f "$HOME/.config/monterra/fenstergroessen.json"
}

failed_report() {
  local list; list="• $(printf '%s\n• ' "${FAILED[@]}" | sed '$d')"
  # shellcheck disable=SC2059
  info "$(printf "$S_DONE_FAILED" "$list" "$LOG")"
}

. "$HERE/tools/motifs.sh"
MOTIF_KEYS=(sky desert mars jungle silk blossom)
motif_name() {   # key -> Anzeigename
  local i
  for i in "${!MOTIF_KEYS[@]}"; do
    [ "${MOTIF_KEYS[$i]}" = "$1" ] && { echo "${S_MOTIFS[$i]}"; return; }
  done
  echo "$1"
}
# Farbschlüssel (wie in den Dateinamen) und Anzeigenamen der gewählten Sprache
COLOR_KEYS=(blue indigo purple pink red orange yellow green teal cyan brown grey graphite)
color_name() {   # key -> Anzeigename
  local i
  for i in "${!COLOR_KEYS[@]}"; do
    [ "${COLOR_KEYS[$i]}" = "$1" ] && { echo "${S_COLORS[$i]}"; return; }
  done
  echo "$1"
}
color_args() {   # key "Name" key "Name" …  (Gelb mit Hinweis auf dunkle Schrift, falls $1 = accent)
  local i n
  for i in "${!COLOR_KEYS[@]}"; do
    n="${S_COLORS[$i]}"
    [ "$1" = accent ] && [ "${COLOR_KEYS[$i]}" = yellow ] && n="$n $S_YELLOW_NOTE"
    printf '%s\n%s\n' "${COLOR_KEYS[$i]}" "$n"
  done
}

# ================================================================== START
echo "==== Monterra $(date '+%F %T') ($LANG_SEL)" >> "$LOG"
[ -n "$S_TOOL_NOTE" ] && echo "$S_TOOL_NOTE"
if [ "$UI" != "answers" ]; then
  MODE=$(radio install "$S_Q_MODE" \
    install   "$S_MODE_INSTALL" \
    uninstall "$S_MODE_UNINSTALL") || abort
fi
[ -z "$MODE" ] && abort
if [ "$MODE" = "install" ]; then
  PROBLEM="$(env_problem)"
  if [ -n "$PROBLEM" ]; then
    # shellcheck disable=SC2059
    msg="$(printf "${!PROBLEM}" "$(cinnamon --version 2>/dev/null | grep -oE '[0-9.]+' | head -1)")"
    if [ "$UI" = "answers" ]; then echo "@@INFO $msg"; echo "@@DONE error"; else info "$msg"; fi
    exit 1
  fi
fi

# ================================================================== UNINSTALL
if [ "$MODE" = "uninstall" ]; then
  yesno "$S_UN_CONFIRM" || abort
  SUDO_OK=0; sudo_keepalive && SUDO_OK=1
  [ -d "$HOME/.local/share/cinnamon/applets/monterra-menubar@monterra" ] && \
    step "$S_UN_MENUBAR" bash "$HERE/tools/menubar.sh" --remove
  [ -f "$HOME/.local/share/cinnamon/extensions/monterra-dock@monterra/extension.js" ] && \
    step "$S_UN_DOCK" bash "$HERE/tools/dock.sh" --remove
  has_retired && step "$S_UN_RETIRED" drop_retired
  step "$S_UN_SETGRID" bash "$HERE/tools/settings-grid.sh" --remove
  [ -d "$HOME/.local/share/cinnamon/extensions/monterra-lock-screen@monterra" ] && \
    step "$S_UN_LOCK" bash "$HERE/tools/lock-screen.sh" --remove
  [ -f "$HOME/.config/autostart/monterra-automatik.desktop" ] && \
    step "$S_UN_AUTO" bash "$HERE/tools/auto-icons.sh" --remove
  # selbst gestaltete Symbole gehen mit ~/.icons/Monterra-Local verloren – vorher als Datei sichern
  # (lässt sich später in der Symbolwerkstatt wieder importieren)
  [ -s "$HOME/.icons/Monterra-Local/eigene-symbole.txt" ] && \
    step "$S_UN_ICONS_BACKUP" python3 "$HERE/tools/icon_workshop.py" --export "$HOME/Monterra-eigene-Symbole.monterra-symbole.zip"
  [ -f "$HOME/.local/share/applications/monterra-symbolwerkstatt.desktop" ] && \
    step "$S_UN_WERKST" python3 "$HERE/tools/icon_workshop.py" --remove
  step "$S_UN_APPICONS" python3 "$HERE/tools/app_icons.py" restore
  [ -d "$HOME/.local/share/monterra-webapps" ] && \
    step "$S_UN_WEBAPPS" python3 "$HERE/tools/webapps.py" restore
  FF_DONE=0
  for f in "$HOME"/.mozilla/firefox/*/chrome/monterra-prefs.txt "$HOME"/.config/mozilla/firefox/*/chrome/monterra-prefs.txt \
           "$HOME"/.var/app/org.mozilla.firefox/.mozilla/firefox/*/chrome/monterra-prefs.txt \
           "$HOME"/.var/app/org.mozilla.firefox/config/mozilla/firefox/*/chrome/monterra-prefs.txt \
           "$HOME"/snap/firefox/common/.mozilla/firefox/*/chrome/monterra-prefs.txt; do
    [ -e "$f" ] && FF_DONE=1
  done
  [ "$FF_DONE" = 1 ] && step "$S_UN_FIREFOX" bash "$HERE/tools/firefox.sh" --remove
  [ -f "$HOME/.config/monterra-thunderbird.conf" ] && \
    step "$S_UN_THUNDERBIRD" bash "$HERE/tools/thunderbird.sh" --remove
  if [ "$SUDO_OK" = 1 ]; then
    [ -f /usr/share/folder-color-switcher/colors.d/Monterra.json ] && \
      step "$S_UN_FOLDERS" bash "$HERE/tools/folder-colors.sh" --remove
    [ -d /usr/share/plymouth/themes/monterra ] && \
      step "$S_UN_SPLASH" sudo bash "$HERE/tools/bootsplash.sh" --remove
    { [ -f /etc/lightdm/slick-greeter.conf.monterra-backup ] || [ -f /etc/lightdm/.monterra-had-no-conf ]; } && \
      step "$S_UN_LOGIN" sudo bash "$HERE/tools/login-screen.sh" --remove
  fi
  step "$S_UN_RESTORE" bash "$HERE/tools/setup.sh" --restore
  step "$S_UN_GTK4" python3 "$HERE/tools/gtk4_apps.py" remove
  [ "$SUDO_OK" = 1 ] && [ -f /usr/share/cinnamon-background-properties/monterra.xml ] && \
    step "$S_UN_WALLPAPERS" sudo bash "$HERE/tools/wallpapers.sh" --remove
  pkill -f "monterra/(accent|akzent)-sync[.]sh" 2>/dev/null   # Abgleich beenden (eigener Aufruf, damit pkill den Schritt nicht selbst trifft)
  step "$S_UN_FILES" bash -c 'rm -rf ~/.themes/Monterra ~/.themes/Monterra-* ~/.config/autostart/monterra-accent-sync.desktop ~/.config/autostart/monterra-akzent-sync.desktop ~/.local/share/monterra ~/.config/monterra ~/.config/cinnamon/spices/monterra-*@monterra ~/.config/monterra-paket.conf ~/.icons/Monterra ~/.icons/Monterra-* ~/.config/monterra-buttons.conf ~/.config/monterra-buttons-side.conf ~/.config/monterra-akzent.conf ~/.config/monterra-sprache.conf ~/.config/monterra-firefox.conf'
  if [ ${#FAILED[@]} -eq 0 ]; then info "$S_UN_DONE"; else failed_report; fi
  [ "$UI" = "answers" ] && { [ ${#FAILED[@]} -eq 0 ] && echo "@@DONE ok" || echo "@@DONE failed"; }
  exit 0
fi

# Akzentfarbe „passend“: Farbe zum gewählten (bzw. eingestellten) Motiv
match_accent() {   # $1 = Motiv-Schlüssel oder keep
  local cur curmot m
  if [ "$1" = keep ]; then
    cur="$(gsettings get org.cinnamon.desktop.background picture-uri 2>/dev/null)"
    curmot="$(motif_from_file "$cur")"
    m="$(python3 "$HERE/tools/accent.py" "$(cat "$HOME/.config/monterra-akzent.conf" 2>/dev/null)" 2>/dev/null | sed -n "s/^AKZENT_NAME='\(.*\)'/\1/p" | tr A-Z a-z)"
    [ -n "$m" ] || m="$(accent_for_motif "${curmot:-sky}")"
  else
    m="$(accent_for_motif "$1")"
  fi
  echo "$m"
}

# Sperrbildschirm (neu in 1.8): vorgewählt, außer er wurde früher bewusst abgewählt
HAS_LOCK=on
[ -f "$HOME/.config/monterra/lock-screen.off" ] && HAS_LOCK=off

# Vorbelegung: bei einer Aktualisierung die bisherige Wahl
CUR_VAR=light
case "$(gsettings get org.cinnamon.desktop.interface gtk-theme 2>/dev/null)" in *[Dd]ark*) CUR_VAR=dark ;; esac
CUR_WALL=sky
cur_motif="$(gsettings get org.cinnamon.desktop.background picture-uri 2>/dev/null | sed -n 's/.*Monterra-\([A-Za-z]*\)-\(Light\|Dark\)\.jpg.*/\1/p' | tr A-Z a-z)"
for m in "${MOTIF_KEYS[@]}"; do [ "$m" = "$cur_motif" ] && CUR_WALL="$m"; done

# ================================================================== QUESTIONS
if [ "$UI" != "answers" ]; then
VARIANT=$(radio "$CUR_VAR" "$S_Q_VARIANT" \
  light "$S_VARIANT_LIGHT" \
  dark  "$S_VARIANT_DARK") || abort

LAYOUT=$(radio menubar-dock "$S_Q_LAYOUT" \
  menubar-dock  "$S_LAYOUT_MENUBAR_DOCK" \
  menubar-panel "$S_LAYOUT_MENUBAR_PANEL" \
  dock-only     "$S_LAYOUT_DOCK_ONLY" \
  keep          "$S_LAYOUT_KEEP") || abort

# Hintergrund: sechs Motive (mit Vorschaubildern)
[ "$VARIANT" = dark ] && VS=Dark || VS=Light
PV="$HERE/previews/picker"
if [ "$HAS_PICK" = 1 ]; then
  args=()
  for i in "${!MOTIF_KEYS[@]}"; do
    m="$(motif_of "${MOTIF_KEYS[$i]}")"
    args+=("${MOTIF_KEYS[$i]}" "$PV/motif-$m-$VS.png" "${S_MOTIFS[$i]}")
  done
  args+=(keep "$PV/motif-keep-$VS.png" "$S_WALL_KEEP")
  WALL=$(pick "$CUR_WALL" "$S_Q_WALL" 4 "${args[@]}") || abort
else
  args=()
  for i in "${!MOTIF_KEYS[@]}"; do args+=("${MOTIF_KEYS[$i]}" "${S_MOTIFS[$i]}"); done
  WALL=$(radio "$CUR_WALL" "$S_Q_WALL" "${args[@]}" keep "$S_WALL_KEEP") || abort
fi
[ -n "$WALL" ] || abort

# Akzentfarbe: „passend“ = Farbe zum gewählten (bzw. eingestellten) Motiv
MATCH="$(match_accent "$WALL")"
[ "$VARIANT" = dark ] && vs=dark || vs=light
if [ "$HAS_PICK" = 1 ]; then
  args=(match "$PV/accent-$MATCH-$vs.png" "$S_ACCENT_MATCH – $(color_name "$MATCH")")
  for i in "${!COLOR_KEYS[@]}"; do
    n="${S_COLORS[$i]}"; [ "${COLOR_KEYS[$i]}" = yellow ] && n="$n $S_YELLOW_NOTE"
    args+=("${COLOR_KEYS[$i]}" "$PV/accent-${COLOR_KEYS[$i]}-$vs.png" "$n")
  done
  AKZ=$(pick match "$S_Q_ACCENT" 5 "${args[@]}") || abort
else
  mapfile -t ACC_ARGS < <(color_args accent)
  AKZ=$(radio match "$S_Q_ACCENT" match "$S_ACCENT_MATCH – $(color_name "$MATCH")" "${ACC_ARGS[@]}") || abort
fi
[ -n "$AKZ" ] || abort

# Fensterknöpfe: Schieberegler 14–32 px in 2er-Schritten (bisherige Wahl vorbelegt)
CUR_BTN="$(cat "$HOME/.config/monterra-buttons.conf" 2>/dev/null)"
[[ "$CUR_BTN" =~ ^[0-9]+$ ]] || CUR_BTN=16
BUTTONS=$(slider "$S_Q_BUTTONS" 14 32 2 "$CUR_BTN") || abort
[[ "$BUTTONS" =~ ^[0-9]+$ ]] || BUTTONS=$CUR_BTN
[ $((BUTTONS % 2)) -ne 0 ] && BUTTONS=$((BUTTONS - 1))
CUR_SIDE="$(cat "$HOME/.config/monterra-buttons-side.conf" 2>/dev/null || echo left)"
BTNSIDE=$(radio "$CUR_SIDE" "$S_Q_BUTTON_SIDE" \
  left  "$S_SIDE_LEFT" \
  right "$S_SIDE_RIGHT") || abort

HAS_FIREFOX=off
for d in "$HOME/.mozilla/firefox" "$HOME/.config/mozilla/firefox" "$HOME/.var/app/org.mozilla.firefox" "$HOME/snap/firefox/common/.mozilla/firefox"; do
  [ -e "$d" ] && HAS_FIREFOX=on
done
HAS_TB=off
for d in "$HOME/.thunderbird" "$HOME/.var/app/org.mozilla.Thunderbird" "$HOME/snap/thunderbird/common/.thunderbird"; do
  [ -e "$d" ] && HAS_TB=on
done
EXTRAS=$(check "$S_Q_EXTRAS" \
  font     on  "$S_X_FONT" \
  appicons on  "$S_X_APPICONS" \
  auto     on  "$S_X_AUTO" \
  werkst   on  "$S_X_WERKST" \
  lock     "$HAS_LOCK" "$S_X_LOCK" \
  setgrid  on  "$S_X_SETGRID" \
  firefox  "$HAS_FIREFOX" "$S_X_FIREFOX" \
  thunderb "$HAS_TB" "$S_X_THUNDERBIRD" \
  folders  on  "$S_X_FOLDERS" \
  splash   on  "$S_X_SPLASH" \
  login    on  "$S_X_LOGIN") || abort
fi   # Ende der Fragen
[ "$AKZ" = match ] && AKZ="$(match_accent "$WALL")"
AKZ="$(echo "$AKZ" | tr A-Z a-z)"
[[ "$BUTTONS" =~ ^[0-9]+$ ]] || BUTTONS=16
[ "$BTNSIDE" = right ] || BTNSIDE=left

has() { [[ ":$EXTRAS:" == *":$1:"* ]]; }

# ------------------------------------------------------------------ summary
txt_variant=$([ "$VARIANT" = dark ] && echo "$S_SUM_DARK" || echo "$S_SUM_LIGHT")
case "$LAYOUT" in
  menubar-dock)  txt_layout="$S_SUM_LAYOUT_MENUBAR_DOCK";;
  menubar-panel) txt_layout="$S_SUM_LAYOUT_MENUBAR_PANEL";;
  dock-only)     txt_layout="$S_SUM_LAYOUT_DOCK_ONLY";;
  *)             txt_layout="$S_SUM_LAYOUT_KEEP";;
esac
if [ "$WALL" = keep ]; then txt_wall="$S_SUM_WALL_KEEP"; else txt_wall="$(motif_name "$WALL")"; fi
txt_akz="$(color_name "$AKZ")"
[ "$BTNSIDE" = right ] && txt_side="$S_SIDE_RIGHT_SHORT" || txt_side="$S_SIDE_LEFT_SHORT"
list=""
has font     && list="$list\n   • $S_L_FONT"
has appicons && list="$list\n   • $S_L_APPICONS"
has auto     && list="$list\n   • $S_L_AUTO"
has werkst   && list="$list\n   • $S_L_WERKST"
has lock     && list="$list\n   • $S_L_LOCK"
has setgrid  && list="$list\n   • $S_L_SETGRID"
has firefox  && list="$list\n   • $S_L_FIREFOX"
has thunderb && list="$list\n   • $S_L_THUNDERBIRD"
has folders  && list="$list\n   • $S_L_FOLDERS"
has splash   && list="$list\n   • $S_L_SPLASH"
has login    && list="$list\n   • $S_L_LOGIN"
[ -z "$list" ] && list="\n   • $S_L_NONE"

yesno "$S_SUM_TITLE\n\n   $S_SUM_VARIANT: $txt_variant\n   $S_SUM_LAYOUT: $txt_layout\n   $S_SUM_WALL: $txt_wall\n   $S_SUM_ACCENT: $txt_akz\n   $S_SUM_BUTTONS: $BUTTONS px · $txt_side\n\n   $S_SUM_EXTRAS:$list\n\n$S_SUM_OUTRO" || abort

# ================================================================== INSTALL
SUDO_OK=0
sudo_keepalive && SUDO_OK=1      # Hintergründe nach /usr/share/backgrounds/Monterra (ohne Passwort: Bilder-Ordner)

# 1) Schrift
if has font && [ "$SUDO_OK" = 1 ]; then
  if fc-list | grep -qi "Inter"; then
    echo; echo "▶ $S_I_FONT_PRESENT"
  else
    step "$S_I_FONT" sudo apt-get install -y fonts-inter
  fi
fi

# 2) Themes, Symbole, Mauszeiger, Schrift, Fensterknöpfe, Hintergrund, Layout
[ "$SUDO_OK" = 1 ] && step "$S_I_WALLPAPERS" sudo bash "$HERE/tools/wallpapers.sh"
SETUP_ARGS=("--button-side=$BTNSIDE")
[ "$VARIANT" = dark ] && SETUP_ARGS+=(--dark)
[[ "$LAYOUT" == menubar-* ]] && SETUP_ARGS+=(--layout)
if [ "$WALL" = keep ]; then SETUP_ARGS+=(--keep-wallpaper); else SETUP_ARGS+=("--motif=$WALL"); fi
SETUP_ARGS+=("--accent=$AKZ")
step "$S_I_SETUP" bash "$HERE/tools/setup.sh" "${SETUP_ARGS[@]}"

# shellcheck disable=SC2059
step "$(printf "$S_I_BUTTONS" "$BUTTONS")" bash "$HERE/tools/window-buttons.sh" "$BUTTONS"

# 3) Menüleiste und Dock
[[ "$LAYOUT" == menubar-* ]] && step "$S_I_MENUBAR" bash "$HERE/tools/menubar.sh"
case "$LAYOUT" in
  menubar-dock) step "$S_I_DOCK_NOPANEL" bash "$HERE/tools/dock.sh" --no-panel ;;
  dock-only)    step "$S_I_DOCK" bash "$HERE/tools/dock.sh" ;;
esac

# 4) Programm- und Web-App-Symbole
has appicons && step "$S_I_APPICONS" python3 "$HERE/tools/app_icons.py" apply
has appicons && ls "$HOME"/.local/share/applications/WebApp-*.desktop >/dev/null 2>&1 && \
  step "$S_I_WEBAPPS" python3 "$HERE/tools/webapps.py" apply
has auto     && step "$S_I_AUTO" bash "$HERE/tools/auto-icons.sh"
# mitgebrachte eigene Programmsymbole (Ordner my-icons) übernehmen
MY_ICONS=("$HERE"/my-icons/*.zip)
[ -e "${MY_ICONS[0]}" ] && step "$S_I_MYICONS" python3 "$HERE/tools/icon_workshop.py" --import "${MY_ICONS[@]}"
has werkst   && step "$S_I_WERKST" python3 "$HERE/tools/icon_workshop.py" --install
if has setgrid; then
  step "$S_I_SETGRID" bash "$HERE/tools/settings-grid.sh"
elif grep -qs "Monterra – Starter" "$HOME/.local/bin/cinnamon-settings"; then
  step "$S_UN_SETGRID" bash "$HERE/tools/settings-grid.sh" --remove
fi
if has lock; then
  rm -f "$HOME/.config/monterra/lock-screen.off"
  step "$S_I_LOCK" bash "$HERE/tools/lock-screen.sh"
else
  mkdir -p "$HOME/.config/monterra" && touch "$HOME/.config/monterra/lock-screen.off"
  [ -d "$HOME/.local/share/cinnamon/extensions/monterra-lock-screen@monterra" ] && \
    step "$S_UN_LOCK" bash "$HERE/tools/lock-screen.sh" --remove
fi
has_retired && step "$S_UN_RETIRED" drop_retired
has firefox  && step "$S_I_FIREFOX" bash "$HERE/tools/firefox.sh"
has thunderb && step "$S_I_THUNDERBIRD" bash "$HERE/tools/thunderbird.sh"

# 5) Schritte mit Administratorrechten
if [ "$SUDO_OK" = 1 ]; then
  has folders && step "$S_I_FOLDERS" bash "$HERE/tools/folder-colors.sh"
  if has splash; then
    if [ "$VARIANT" = dark ]; then
      step "$S_I_SPLASH_DARK" sudo bash "$HERE/tools/bootsplash.sh"
    else
      step "$S_I_SPLASH_LIGHT" sudo bash "$HERE/tools/bootsplash.sh" --light
    fi
  fi
  if has login; then
    # Anmelde-Hintergrund passend zum Desktop-Motiv (Milchglas)
    LMOT="$WALL"
    if [ "$LMOT" = keep ]; then             # Farbe des gerade eingestellten Monterra-Hintergrunds
      cur="$(gsettings get org.cinnamon.desktop.background picture-uri 2>/dev/null)"
      LMOT="$(motif_from_file "$cur" | tr A-Z a-z)"
      [ -n "$LMOT" ] || LMOT=sky
    fi
    if [ "$VARIANT" = dark ]; then
      step "$S_I_LOGIN_DARK" sudo bash "$HERE/tools/login-screen.sh" --accent "$AKZ" --motif "$LMOT"
    else
      step "$S_I_LOGIN_LIGHT" sudo bash "$HERE/tools/login-screen.sh" --accent "$AKZ" --motif "$LMOT" --day
    fi
  fi
elif has folders || has splash || has login; then
  FAILED+=("$S_I_NO_PASSWORD")
fi

DONE_MSG="$S_I_DONE_HEAD"
if has splash && has login; then DONE_MSG="$DONE_MSG\n\n$S_I_DONE_BOTH"
elif has splash; then DONE_MSG="$DONE_MSG\n\n$S_I_DONE_SPLASH"
elif has login; then DONE_MSG="$DONE_MSG\n\n$S_I_DONE_LOGIN"; fi
{ has firefox || has thunderb; } && DONE_MSG="$DONE_MSG\n$S_I_DONE_MOZ"
DONE_MSG="$DONE_MSG\n\n$S_I_DONE_TAIL"
if [ ${#FAILED[@]} -eq 0 ]; then info "$DONE_MSG"; else failed_report; fi
[ "$UI" = "answers" ] && { [ ${#FAILED[@]} -eq 0 ] && echo "@@DONE ok" || echo "@@DONE failed"; }
