# Monterra

**A clean, elegant look for Linux Mint Cinnamon** – light and dark, with a dock, traffic-light window buttons, 13 accent colours, matching icons, cursors, wallpapers and more.

Made for **Linux Mint 27** (Cinnamon 6.8) in the **Wayland session**, at 100 % display scaling.
🇩🇪 Deutsche Anleitung: [README.de.md](README.de.md) · 🇪🇸 El instalador también habla español.

![Monterra – light and dark](previews/monterra.jpg)

> **Only for Linux Mint 27 Cinnamon (Wayland).** All apps of the Monterra series are developed and optimised exclusively for Linux Mint 27 Cinnamon (Wayland). There is no X11 support any more.

## Install

1. Download the latest **Monterra ZIP** from [Releases](../../releases) (or `git clone` this repository).
2. Unzip it, open a terminal in the folder and run – **without** `sudo`:

   ```bash
   bash setup.sh
   ```

The installer asks for your language first (Deutsch · English · Español), then lets you choose light or dark, panel and dock layout, wallpaper and accent colour (with previews), window-button size and side (left or right) and optional extras. With your password the wallpapers go to `/usr/share/backgrounds/Monterra` like Linux Mint's own (System Settings → Backgrounds → “Monterra”), without it to your Pictures folder. Your previous settings are backed up; **“Remove Monterra completely”** in the same installer restores everything.

The installer opens a Monterra-styled assistant with previews. Options: `bash setup.sh --classic` (separate dialogs as before) · `--text` (questions in the terminal) · `--lang=en`

## What you get

| | |
|---|---|
| **Themes** | `Monterra` and `Monterra-Dark` for GTK 2/3/4, libadwaita and the Cinnamon desktop – built on Linux Mint's own Mint-Y, so every app and dialog keeps working |
| **Accent colours** | 13 system colours, each as its own theme (`Monterra-Green`, `Monterra-Dark-Green` …), switchable any time in *System Settings → Themes* – desktop, folders, Firefox and Thunderbird follow automatically |
| **Windows** | traffic-light buttons (size adjustable, left or right – also in GTK 4/libadwaita and Flatpak apps), rounded corners |
| **Monterra Menu Bar** | top menu bar with logo menu (search, system settings, edit menu, sleep, restart, shut down, log out) and one drop-down per app category that opens on hover, see-through with the desktop blurred behind (transparency adjustable); the Super key shows an app search in the middle of the screen with the desktop blurred and shaded behind it; right-click an app to add it to the dock or open its properties |
| **Monterra Dock** | magnifying dock with running indicators, drag & drop, freely placeable separators, auto-hide |
| **Icons & cursor** | squircle app icons, blue folders in 12 colours, Monterra cursor; *Icon Workshop* to design your own icons, web apps included, with an overview to reassign or delete them |
| **Wallpapers** | 6 abstract 4K motifs (Sky, Desert, Mars, Jungle, Silk, Blossom), each light and dark |
| **Login & lock screen** | login screen with a frosted Monterra wallpaper and logo; lock screen with a large clock, round picture and the wallpaper as frosted glass behind it |
| **More** | notifications, Alt+Tab switcher, boot splash, Firefox and Thunderbird looks |

<p>
  <img src="previews/desktop-light.png" width="49%" alt="Monterra light">
  <img src="previews/desktop-dark.png" width="49%" alt="Monterra dark">
</p>

![13 accent colours and 12 wallpapers](previews/accent-colors-wallpapers.jpg)
![Monterra Menu Bar and Dock](previews/menu-bar-dock.jpg)
![App search in the middle of the screen](previews/app-search.jpg)
![Guided setup](previews/setup.jpg)
![Icon Workshop](previews/icon-workshop.jpg)
![Lock and login screen](previews/lock-and-login.jpg)

## Tips

- **Wayland session:** the installer only runs in “Cinnamon (Wayland)” – choose it from the session icon on the login screen. Removing Monterra works in any session.
- **Large screens:** Monterra is made for 100 % scaling. For bigger window buttons choose 22–28 px in the installer.
- **Update just the menu bar:** `bash tools/menubar.sh` · remove it: `bash tools/menubar.sh --remove`
- **Update just the dock:** `bash tools/dock.sh`
- **Change accent colour from the terminal:** `bash tools/accent-color.sh green`

## Building from source

Everything needed to rebuild the themes, icons, cursors and wallpapers is in [`source/`](source/README.txt). The themes are generated from [linuxmint/mint-themes](https://github.com/linuxmint/mint-themes) with a small Monterra layer on top.

## How Monterra was made

Monterra was developed with the help of an AI assistant (Claude by Anthropic). I decided what it should do and look like, tested every part on my own machines with Linux Mint 27 / Cinnamon 6.8 and fixed the bugs that came up. All code is open source under the GPL-3.0 – you can read, change and share every line. Bug reports and pull requests are welcome.

## The Monterra series

One look for the whole desktop. The other apps of the series:

| App | What it is |
|---|---|
| **[Monterra Files](https://github.com/planetblogger/Monterra-Files)** | File manager with five views, quick preview, two panes and tags |
| **[Monterra AVision Center](https://github.com/planetblogger/Monterra-AVision-Center)** | Media centre for pictures, videos, music, web radio, IPTV, YouTube and media libraries |
| **[Monterra Disc Player](https://github.com/planetblogger/Monterra-Disc-Player)** | DVD and Blu-ray player with disc menus |
| **[Monterra Analog Audio Recorder](https://github.com/planetblogger/Monterra-Analog-Audio-Recorder)** | Plays and records vinyl, cassettes and tapes, with VU meters |
| **[Monterra Extension Suite](https://github.com/planetblogger/Monterra-Extension-Suite)** | Five desktop widgets: Weather, To-Do, Notes, Clock, Media Reminder |
| **[Monterra Wallpaper Pack (4-Seasons)](https://github.com/planetblogger/Monterra-Wallpaper-Pack-4-Seasons)** | Eight 4K wallpapers with gentle motion, also for lock and login screen |
| **[Monterra Cleaner](https://github.com/planetblogger/Monterra-Cleaner)** | Safely removes what programs leave behind |

![The Monterra series](previews/monterra-series.jpg)

## Licence and credits

- Monterra is released under the **GNU GPL v3** (see [LICENSE](LICENSE)), as it is based on **Mint-Y** by the Linux Mint team (GPL-3.0).
- Some icons and the Icon Workshop symbols are based on **[Phosphor Icons](https://phosphoricons.com)** (MIT licence, see `source/third_party/`).

*Monterra is an independent community project and is not affiliated with or endorsed by Linux Mint.*
