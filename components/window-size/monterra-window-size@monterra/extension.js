// Monterra Fenstergröße – merkt sich Größe und Position der Programmfenster.
//
//  * Gespeichert wird je Programm (Fensterklasse) die letzte normale Größe und Position
//    sowie, ob das Fenster maximiert war. Beim nächsten Öffnen wird das wiederhergestellt.
//  * Nur normale Programmfenster – keine Dialoge, Menüs oder Hilfsfenster.
//  * Öffnet ein Programm ein zweites Fenster, bekommt es nur die Größe (keine Überlagerung).
//  * Liegt die gespeicherte Position nicht mehr auf einem Bildschirm (z. B. zweiter Monitor
//    abgesteckt), bleibt Cinnamons eigene Platzierung; die Größe wird an den Bildschirm angepasst.
//  * Nutzt nur offizielle Fensterfunktionen von Cinnamon (Muffin); Daten:
//    ~/.config/monterra/fenstergroessen.json
const Meta = imports.gi.Meta;
const GLib = imports.gi.GLib;

const DIR = GLib.build_filenamev([GLib.get_user_config_dir(), "monterra"]);
const FILE = GLib.build_filenamev([DIR, "fenstergroessen.json"]);

// so lange wird ein neues Fenster höchstens nachgeführt (Programme, die beim Start noch
// einmal ihre eigene Größe setzen, Cinnamons zweite Platzierung unter Wayland)
const SETTLE_MS = 1500;
// so lange bleibt ein neues Fenster höchstens unsichtbar, bis es an seinem Platz ist
const HIDE_MS = 700;

let store = {};
let displaySignals = [];
let tracked = new Map();     // MetaWindow -> [Signal-IDs]
let settling = new Set();    // neue Fenster, die gerade an ihren Platz gebracht werden
let saveTimer = 0;

function load() {
    try {
        let [ok, data] = GLib.file_get_contents(FILE);
        if (ok) store = JSON.parse(imports.byteArray.toString(data)) || {};
    } catch (e) {
        store = {};
    }
}

function save() {
    if (saveTimer) { GLib.source_remove(saveTimer); saveTimer = 0; }
    try {
        GLib.mkdir_with_parents(DIR, 0o755);
        GLib.file_set_contents(FILE, JSON.stringify(store));
    } catch (e) {
        global.logError("Monterra Fenstergröße: " + e);
    }
}

// beim Ziehen kommen viele Änderungen kurz hintereinander – gesammelt kurz danach schreiben;
// Ende des Ziehens und Schließen eines Fensters schreiben sofort (save)
function saveSoon() {
    if (saveTimer) GLib.source_remove(saveTimer);
    saveTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => { saveTimer = 0; save(); return GLib.SOURCE_REMOVE; });
}

function keyOf(win) {
    let c = win.get_wm_class();
    return c ? c.toLowerCase() : null;
}

// Größenänderung wird erst beim Merken geprüft: unter Wayland ist beim Anlegen des Fensters
// noch nicht bekannt, ob es veränderbar ist (sonst würden solche Fenster übergangen)
function eligible(win) {
    return win.get_window_type() === Meta.WindowType.NORMAL && !win.get_transient_for() &&
           !win.is_skip_taskbar() && keyOf(win) !== null;
}

function isTiled(win) {
    try { return win.tile_mode !== undefined && win.tile_mode !== Meta.TileMode.NONE; } catch (e) { return false; }
}

function remember(win) {
    if (settling.has(win)) return false;      // eigene Korrektur, nicht die des Nutzers
    let key = keyOf(win);
    if (!key || win.is_fullscreen() || isTiled(win)) return false;
    let entry = store[key] || {};
    let max = win.get_maximized();
    if (max === Meta.MaximizeFlags.BOTH) {
        if (entry.max === true) return false;
        entry.max = true;                     // normale Größe von vorher behalten
    } else if (max === 0) {
        let r = win.get_frame_rect();
        if (r.width < 50 || r.height < 50) return false;
        let resizable = win.allows_resize();
        let w = resizable ? r.width : entry.w, h = resizable ? r.height : entry.h;
        if (entry.x === r.x && entry.y === r.y && entry.w === w && entry.h === h && entry.max === false)
            return false;
        entry.x = r.x; entry.y = r.y; entry.w = w; entry.h = h; entry.max = false;
    } else {
        return false;                         // halb maximiert: nicht merken
    }
    store[key] = entry;
    saveSoon();
    return true;
}

function onScreen(win, x, y, w, h) {
    let n = global.display.get_n_monitors();
    for (let i = 0; i < n; i++) {
        let a = win.get_work_area_for_monitor(i);
        // mindestens die Titelleiste muss gut erreichbar auf einem Bildschirm liegen
        if (x >= a.x - 20 && y >= a.y && x + Math.min(w, 200) <= a.x + a.width && y + 40 <= a.y + a.height)
            return a;
    }
    return null;
}

function otherWindowsOf(win, key) {
    return global.display.list_windows(0).some(w => w !== win && keyOf(w) === key && w.get_window_type() === Meta.WindowType.NORMAL);
}

// Ziel für ein neues Fenster: {x, y, w, h, move, max} oder null (nichts gemerkt)
function target(win) {
    let key = keyOf(win);
    let s = store[key];
    if (!s) return null;
    if (s.w === undefined) return s.max ? { max: true } : null;
    let cur = win.get_frame_rect();
    let x = s.x, y = s.y, w = s.w, h = s.h;
    let area = onScreen(win, x, y, w, h);
    let move = !!area && !otherWindowsOf(win, key);
    if (!move) {                              // Position nicht übernehmen
        x = cur.x; y = cur.y;
        area = win.get_work_area_for_monitor(win.get_monitor());
    }
    w = Math.min(w, area.width); h = Math.min(h, area.height);
    x = Math.max(area.x, Math.min(x, area.x + area.width - w));
    y = Math.max(area.y, Math.min(y, area.y + area.height - h));
    return { x, y, w, h, move, max: !!s.max };
}

// weicht das Fenster vom Ziel ab? (Position nur, wenn sie übernommen wird)
function differs(win) {
    let t = target(win);
    if (!t || t.max || t.w === undefined) return false;
    let r = win.get_frame_rect();
    let sizeOff = win.allows_resize() && (Math.abs(r.width - t.w) > 2 || Math.abs(r.height - t.h) > 2);
    return sizeOff || (t.move && (Math.abs(r.x - t.x) > 2 || Math.abs(r.y - t.y) > 2));
}

function restore(win) {
    let t = target(win);
    if (!t) return;
    if (t.w !== undefined) {
        let cur = win.get_frame_rect();
        let w = win.allows_resize() ? t.w : cur.width, h = win.allows_resize() ? t.h : cur.height;
        if (cur.x !== t.x || cur.y !== t.y || cur.width !== w || cur.height !== h)
            win.move_resize_frame(true, t.x, t.y, w, h);
    }
    if (t.max && win.get_maximized() !== Meta.MaximizeFlags.BOTH) win.maximize(Meta.MaximizeFlags.BOTH);
}

// Cinnamons Öffnen-Effekt („traditional“) animiert die Bildschirmposition des Fensters ab der
// Stelle, an der es beim Anzeigen stand. Wird das Fenster danach an die gemerkte Stelle gesetzt,
// läuft die Animation trotzdem an der alten Stelle weiter und das Fenster springt erst an ihrem
// Ende. Deshalb die Positions-Animation an die neue Stelle holen.
function followAnimation(win) {
    let actor = win.get_compositor_private();
    if (!actor) return;
    let b = win.get_buffer_rect();
    let moved = false;
    for (let prop of ["x", "y"]) {
        if (actor.get_transition(prop)) { actor.remove_transition(prop); moved = true; }
    }
    if (moved || actor.x !== b.x || actor.y !== b.y) actor.set_position(b.x, b.y);
}

function restoreNow(win) {
    try {
        if (!differs(win)) return false;
        restore(win);
        followAnimation(win);
        return true;
    } catch (e) { global.logError("Monterra Fenstergröße: " + e); return false; }
}

function track(win) {
    if (tracked.has(win)) return;
    let ids = [
        win.connect("size-changed", () => remember(win)),
        win.connect("position-changed", () => remember(win)),
        win.connect("unmanaging", () => { remember(win); if (saveTimer) save(); }),
        win.connect("unmanaged", () => { untrack(win); }),
    ];
    tracked.set(win, ids);
}

function untrack(win) {
    let ids = tracked.get(win);
    if (!ids) return;
    for (let id of ids) { try { win.disconnect(id); } catch (e) {} }
    tracked.delete(win);
}

function onCreated(display, win) {
    // Wayland: das Programm meldet seine Kennung (app_id = wm-class) oft erst nach
    // „window-created“ – dann darauf warten, statt das Fenster zu übergehen
    if (keyOf(win) === null && win.get_window_type() === Meta.WindowType.NORMAL) {
        let id = win.connect("notify::wm-class", () => {
            if (keyOf(win) === null) return;
            win.disconnect(id);
            setup(win);
        });
        return;
    }
    setup(win);
}

// Ein neues Fenster wird an die gemerkte Stelle in der gemerkten Größe gebracht. Cinnamon
// platziert es beim Anzeigen selbst noch einmal, unter Wayland auch nach dem ersten Bild, und
// manche Programme setzen beim Start ihre eigene Größe – jede dieser Änderungen wird bis zu
// SETTLE_MS lang zurückgeholt. Damit davon nichts zu sehen ist, bleibt das Fenster unsichtbar,
// bis es an seinem Platz ist (höchstens HIDE_MS).
function setup(win) {
    if (!eligible(win)) return;
    let t = target(win);
    if (!t) { track(win); return; }

    settling.add(win);
    try { restore(win); } catch (e) { global.logError("Monterra Fenstergröße: " + e); }

    let actor = win.get_compositor_private();
    // unsichtbar nur, bis das Fenster zum ersten Mal richtig steht – ein schon sichtbares
    // Fenster wird nie wieder ausgeblendet (das würde flackern)
    let hidden = false, shown = false, firstFrame = !actor, ids = [], laterPending = false, fixes = 0;
    let hide = () => {
        if (!actor || hidden || shown) return;
        try { actor.set_clip(0, 0, 0, 0); hidden = true; } catch (e) {}
    };
    let reveal = () => {
        shown = true;
        if (!hidden) return;
        hidden = false;
        try { actor.remove_clip(); } catch (e) {}
    };
    let changed = () => {
        if (differs(win)) { hide(); fix(); }
        else if (firstFrame) reveal();
    };
    let fix = () => {
        if (laterPending || fixes >= 8) return;
        laterPending = true;
        // nicht mitten in Cinnamons eigener Verschiebung, sondern direkt vor dem nächsten Bild
        Meta.later_add(Meta.LaterType.BEFORE_REDRAW, () => {
            laterPending = false;
            if (!settling.has(win)) return false;
            if (restoreNow(win)) fixes++;
            if (firstFrame && !differs(win)) reveal();
            return false;
        });
    };
    if (actor && t.w !== undefined) {
        hide();
        ids.push([actor, actor.connect("first-frame", () => {
            firstFrame = true;
            if (differs(win)) fix(); else reveal();
        })]);
    }
    ids.push([win, win.connect("position-changed", changed)]);
    ids.push([win, win.connect("size-changed", changed)]);

    let finished = false;
    let finish = () => {
        if (finished) return;
        finished = true;
        for (let [obj, id] of ids) { try { obj.disconnect(id); } catch (e) {} }
        restoreNow(win);
        settling.delete(win);
        reveal();
        track(win);
    };
    ids.push([win, win.connect("unmanaged", () => { settling.delete(win); finished = true;
        for (let [obj, id] of ids) { try { obj.disconnect(id); } catch (e) {} } })]);
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, HIDE_MS, () => { if (!finished) reveal(); return GLib.SOURCE_REMOVE; });
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_MS, () => { finish(); return GLib.SOURCE_REMOVE; });
}

// Ende eines Zieh- oder Größenänderungsvorgangs: sofort speichern
function onGrabEnd(display, win) {
    if (win instanceof Meta.Window && tracked.has(win)) remember(win);
    if (saveTimer) save();
}

function init() {}

function enable() {
    load();
    displaySignals = [
        global.display.connect("window-created", onCreated),
        global.display.connect("grab-op-end", (d, w) => onGrabEnd(d, w)),
    ];
    // bereits offene Fenster beobachten (nichts verschieben)
    for (let win of global.display.list_windows(0))
        if (eligible(win)) track(win);
}

function disable() {
    for (let id of displaySignals) { try { global.display.disconnect(id); } catch (e) {} }
    displaySignals = [];
    for (let win of Array.from(tracked.keys())) untrack(win);
    settling.clear();
    save();
}
