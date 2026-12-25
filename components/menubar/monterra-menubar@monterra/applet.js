// Monterra Menu Bar – classic menu bar for the Cinnamon panel:
// Monterra logo (system menu) followed by one drop-down menu per app category.
// GPL-3.0 – part of Monterra (https://github.com/planetblogger/Monterra)

const Applet = imports.ui.applet;
const PopupMenu = imports.ui.popupMenu;
const Settings = imports.ui.settings;
const Main = imports.ui.main;
const Util = imports.misc.util;
const GnomeSession = imports.misc.gnomeSession;
const ScreenSaver = imports.misc.screenSaver;
const { St, Clutter, Gio, GLib, GObject, Cinnamon, CMenu, Meta, Pango } = imports.gi;
const Gettext = imports.gettext;
const AppFavorites = imports.ui.appFavorites;

const UUID = "monterra-menubar@monterra";
Gettext.bindtextdomain(UUID, GLib.get_home_dir() + "/.local/share/locale");
function _(str) {
    const t = Gettext.dgettext(UUID, str);
    return t !== str ? t : Gettext.gettext(str);
}

const SYSTEM_CATEGORIES = ["administration", "preferences"];

const SEARCH_LIMIT = 10;
const CENTER_LIMIT = 8;

// ---------------------------------------------------------------- helpers

function decomp(s) {
    return (s || "").normalize("NFKD").replace(/\p{Grapheme_Extend}/gu, "").toLowerCase();
}

function haveCommand(cmd) {
    return GLib.find_program_in_path(cmd) !== null;
}

// all visible top-level categories with their apps, sorted like the Cinnamon menu
// (own menu tree, so changes from the menu editor show up right away)
function loadCategories(tree) {
    const appsys = Cinnamon.AppSystem.get_default();
    const root = tree.get_root_directory();
    if (!root) return [];
    const result = [];
    const iter = root.iter();
    let type;
    while ((type = iter.next()) !== CMenu.TreeItemType.INVALID) {
        if (type !== CMenu.TreeItemType.DIRECTORY) continue;
        const dir = iter.get_directory();
        if (dir.get_is_nodisplay()) continue;
        const apps = [];
        collect(dir, apps, appsys);
        if (dir.get_menu_id() === "wine-wine" && apps.length === 0) continue;
        const seen = new Set();
        const unique = apps.filter(a => !seen.has(a.get_id()) && seen.add(a.get_id()));
        unique.sort((a, b) => a.get_name().localeCompare(b.get_name(), undefined, { sensitivity: "base", ignorePunctuation: true }));
        result.push({ id: dir.get_menu_id().toLowerCase(), menuId: dir.get_menu_id(), name: dir.get_name(), apps: unique });
    }
    const bottom = ["development", "other", "preferences", "administration"];
    result.sort((a, b) => {
        const ia = bottom.indexOf(a.id), ib = bottom.indexOf(b.id);
        if (ia !== ib) return ia - ib;
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    return result;
}

function collect(dir, apps, appsys) {
    const iter = dir.iter();
    let type;
    while ((type = iter.next()) !== CMenu.TreeItemType.INVALID) {
        if (type === CMenu.TreeItemType.ENTRY) {
            const app = appsys.lookup_app(iter.get_entry().get_desktop_file_id());
            if (app && !app.get_nodisplay()) apps.push(app);
        } else if (type === CMenu.TreeItemType.DIRECTORY) {
            collect(iter.get_directory(), apps, appsys);
        }
    }
}

// ---------------------------------------------------------------- menu items

class AppMenuItem extends PopupMenu.PopupBaseMenuItem {
    constructor(app, iconSize, applet, container) {
        super();
        this.app = app;
        this._applet = applet;
        this.container = container;     // section / submenu the item lives in
        this.actor.add_style_class_name("monterra-menubar-app");
        if (iconSize) {
            this._icon = app.create_icon_texture(iconSize);
            this.addActor(this._icon, { span: 0 });
        }
        this.label = new St.Label({ text: app.get_name(), y_align: Clutter.ActorAlign.CENTER });
        this.addActor(this.label);
    }

    // right mouse button: small menu with “Properties” and “Add to Dock”
    _onButtonReleaseEvent(actor, event) {
        if (event.get_button() === 3) {
            this._applet._openAppContext(this);
            return Clutter.EVENT_STOP;
        }
        return super._onButtonReleaseEvent(actor, event);
    }

    _onKeyPressEvent(actor, event) {
        const sym = event.get_key_symbol();
        if (sym === Clutter.KEY_Menu) { this._applet._openAppContext(this); return Clutter.EVENT_STOP; }
        return super._onKeyPressEvent(actor, event);
    }

    activate(event) {
        this.app.open_new_window(-1);
        super.activate(event);
    }
}

// menu entry that reacts to the left mouse button only
class LeftClickItem extends PopupMenu.PopupMenuItem {
    _onButtonReleaseEvent(actor, event) {
        if (event.get_button() !== 1) return Clutter.EVENT_STOP;
        return super._onButtonReleaseEvent(actor, event);
    }
}

// inset, rounded highlight like the rest of Monterra (instead of edge-to-edge)
function roundItem(item) {
    if (!item || !item.actor || item instanceof PopupMenu.PopupSeparatorMenuItem) return;
    item.actor.set_style("border-radius: 6px;");
}

class BarMenu extends PopupMenu.PopupMenu {
    constructor(sourceActor, orientation, applet) {
        super(sourceActor, orientation);
        this.actor.add_style_class_name("monterra-menubar-menu");
        this.box.set_style("padding-left: 6px; padding-right: 6px;");
        Main.uiGroup.add_actor(this.actor);
        this.actor.hide();
        this._glass = null;
        this.connect("open-state-changed", (m, open) => {
            if (open) this._glassOn(applet.menuGlass);
            else this._glassOff();
        });
    }

    // see-through background: the menu's own colour with the chosen transparency,
    // a blurred copy of what lies behind it underneath
    _glassOn(percent) {
        this._glassOff();
        if (!(percent > 0)) return;
        this.actor.set_style(null);                     // the theme's colour, not our last one
        const node = this.actor.get_theme_node();
        const c = node.get_background_color();
        const radius = Math.max(...[St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT]
            .map(k => node.get_border_radius(k)));
        const alpha = Math.max(0, Math.min(1, (c.alpha / 255) * (1 - percent / 100)));
        this.actor.set_style(`background-color: rgba(${c.red},${c.green},${c.blue},${alpha.toFixed(3)});`);
        try {
            this._glass = new MenuGlass(this.actor, radius);
        } catch (e) {
            global.logError("Monterra Menu Bar: menu blur not available: " + e);
            this._glass = null;
        }
    }

    _glassOff() {
        if (this._glass) { this._glass.close(); this._glass = null; }
        this.actor.set_style(null);
    }

    destroy() {
        this._glassOff();
        super.destroy();
    }
}

// ---------------------------------------------------------------- blur behind the drop-down menus
// (same technique as the Monterra Files blur: a blurred copy of everything below the menu,
// live while the menu is open, drawn again only when something down there changes)

// An effect without effect. Cinnamon leaves out the parts of a window that are covered –
// the copies would get holes there. It does not do so for windows with an effect.
let WholeEffect = null;
function wholeEffect() {
    if (!WholeEffect)
        WholeEffect = GObject.registerClass({ GTypeName: "MonterraMenuWhole" + GLib.get_monotonic_time() },
            class extends Clutter.Effect {});
    return new WholeEffect();
}

// one direction of a gaussian blur, 25 samples; the last pass also rounds the corners
function glassShader(corners) {
    const sigma = 6.5, taps = 12, w = [];
    let total = 1;
    for (let i = 1; i <= taps; i++) {
        w.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
        total += 2 * w[i - 1];
    }
    const f = v => v.toFixed(7);
    let src = "uniform sampler2D tex;\nuniform float dx;\nuniform float dy;\n" +
              "uniform float aw;\nuniform float ah;\nuniform float r;\nvoid main() {\n" +
              "  vec2 uv = cogl_tex_coord_in[0].xy;\n  vec2 st = vec2(dx, dy);\n" +
              // the outermost pixels of an effect's picture are transparent: stay away from them
              "  vec2 a = 3.0 / vec2(aw, ah);\n  vec2 b = 1.0 - a;\n" +
              `  vec4 sum = texture2D(tex, clamp(uv, a, b)) * ${f(1 / total)};\n`;
    for (let i = 1; i <= taps; i++) {
        const o = (i * 2).toFixed(1);
        src += `  sum += (texture2D(tex, clamp(uv + st * ${o}, a, b)) + ` +
               `texture2D(tex, clamp(uv - st * ${o}, a, b))) * ${f(w[i - 1] / total)};\n`;
    }
    if (corners)
        // last round: everything behind a menu is opaque desktop, so the copy is opaque too.
        // (Wayland windows may carry no usable alpha – their copy would let the real window
        // shine through.) Then the rounded corners.
        src += "  sum = vec4(sum.rgb, 1.0);\n" +
               "  vec2 q = abs(uv - 0.5) * vec2(aw, ah) - vec2(aw, ah) * 0.5 + r;\n" +
               "  sum *= clamp(0.5 + r - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0), 0.0, 1.0);\n";
    return src + "  cogl_color_out = sum * cogl_color_in;\n}\n";
}

function glassPass(corners) {
    const e = new Clutter.ShaderEffect({ shader_type: Clutter.ShaderType.FRAGMENT_SHADER });
    e.set_shader_source(glassShader(corners));
    e.set_uniform_value("tex", 0);
    return e;
}

function realUniform(effect, name, v) {     // a whole number would arrive as an integer
    const g = new GObject.Value();
    g.init(GObject.TYPE_FLOAT);
    g.set_float(v);
    effect.set_uniform_value(name, g);
}

const GLASS_STEPS = [1.0, 2.8];             // a fine and a coarse round, each across and down

class MenuGlass {
    constructor(menuActor, radius) {
        this.menu = menuActor;
        this.radius = radius;
        this.copies = [];
        this.copySigs = [];
        this.whole = [];
        this.sigs = [];
        this.layers = [];
        for (let n = 0; n < GLASS_STEPS.length * 2; n++) {
            const l = { actor: new Clutter.Actor({ clip_to_allocation: true }), effect: glassPass(n === GLASS_STEPS.length * 2 - 1) };
            l.actor.add_effect(l.effect);
            if (n) l.actor.add_child(this.layers[n - 1].actor);
            this.layers.push(l);
        }
        this.inner = this.layers[0].actor;
        this.area = this.layers[this.layers.length - 1].actor;
        this.area.reactive = false;
        // a change at one spot changes the blur all around it: draw the whole area again
        this.area.connect("queue-redraw", (a, origin) => {
            if (origin !== a) a.queue_redraw();
            return false;
        });
        Main.uiGroup.insert_child_below(this.area, this.menu);
        this.collect();
        const on = (o, sig, fn) => this.sigs.push([o, o.connect(sig, fn)]);
        on(this.menu, "notify::allocation", () => this.place());
        on(this.menu, "notify::opacity", () => { this.area.opacity = this.menu.opacity; });
        on(this.menu, "notify::visible", () => { this.area.visible = this.menu.visible; });
        on(global.display, "restacked", () => this.collect());
        this.area.opacity = this.menu.opacity;
        this.place();
        // Under Wayland a change inside a window does not always reach the blurred copy –
        // while the menu is open the copy is renewed a few times per second (a small area)
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this.layers.forEach(l => l.actor.queue_redraw());
            return GLib.SOURCE_CONTINUE;
        });
    }

    // since Cinnamon 6.8 the desktop pictures lie in a group of their own inside the window group
    walls() {
        const pics = global.get_background_actors ? global.get_background_actors() : [];
        return [...new Set(pics.map(p => p.get_parent()))].filter(g => g && g !== global.window_group);
    }

    // everything below the menu, from bottom to top. Window groups are never copied as a
    // whole (a copy of one paints nothing, or paints the real windows on top under Wayland) –
    // their windows are copied one by one, and so are the desktop pictures (Cinnamon 6.8).
    below() {
        const out = [], walls = this.walls();
        const add = (a) => {
            if (!a || !a.visible) return;
            if (a instanceof Meta.WindowGroup || walls.includes(a)) a.get_children().forEach(add);
            else if (a.get_width() > 0 && a.get_height() > 0) out.push(a);
        };
        for (const g of [global.bottom_window_group, global.desklet_container])
            if (g && !Main.uiGroup.contains(g)) add(g);          // only if not reached below anyway
        for (const c of Main.uiGroup.get_children()) {
            if (c === this.area || c === this.menu) break;
            add(c);
        }
        return out;
    }

    collect() {
        this.copies.forEach(c => c.destroy());
        this.whole.forEach(([a, e]) => { try { a.remove_effect(e); } catch (err) { /* gone */ } });
        this.copies = [];
        this.whole = [];
        this.copySigs.forEach(([o, id]) => { try { o.disconnect(id); } catch (err) { /* gone */ } });
        this.copySigs = [];
        for (const src of this.below()) {
            const clone = new Clutter.Clone({ source: src });
            this.inner.add_child(clone);
            this.copies.push(clone);
            this.copySigs.push([src, src.connect("notify::allocation", () => this.placeCopy(clone))]);
            // windows must be painted whole for their copies
            if (src.meta_window || src.get_parent() instanceof Meta.WindowGroup) {
                const e = wholeEffect();
                src.add_effect(e);
                this.whole.push([src, e]);
            }
        }
        this.place();
    }

    place() {
        if (this.menu.is_finalized && this.menu.is_finalized()) return;
        const [x, y] = this.menu.get_position();
        const [w, h] = this.menu.get_size();
        if (w < 2 || h < 2) return;
        this.area.set_position(Math.round(x), Math.round(y));
        if (this.w !== w || this.h !== h) {
            [this.w, this.h] = [w, h];
            this.layers.forEach(l => l.actor.set_size(w, h));
        }
        const s = global.ui_scale || 1;
        this.layers.forEach((l, n) => {
            const step = GLASS_STEPS[n >> 1] * s;
            realUniform(l.effect, "dx", n % 2 ? 0 : step / w);
            realUniform(l.effect, "dy", n % 2 ? step / h : 0);
            realUniform(l.effect, "aw", w);
            realUniform(l.effect, "ah", h);
        });
        realUniform(this.layers[this.layers.length - 1].effect, "r", this.radius);
        this.x = Math.round(x); this.y = Math.round(y);
        this.copies.forEach(c => this.placeCopy(c));
        this.refresh();
    }

    // Each blur round keeps its last picture until its own actor is redrawn – so every round
    // is redrawn before the next frame.
    refresh() {
        if (this.laterId) return;
        this.laterId = Meta.later_add(Meta.LaterType.BEFORE_REDRAW, () => {
            this.laterId = 0;
            this.layers.forEach(l => l.actor.queue_redraw());
            return false;
        });
    }

    // the copies show the screen at the menu's place; positions are added up along the
    // parents (the transformed position can still be the old one right after a move)
    placeCopy(c) {
        if (this.x === undefined) return;
        let sx = 0, sy = 0;
        for (let a = c.source; a && a !== Main.uiGroup && a !== global.stage; a = a.get_parent()) {
            sx += a.x + a.translation_x;
            sy += a.y + a.translation_y;
        }
        c.set_position(Math.round(sx - this.x), Math.round(sy - this.y));
    }

    close() {
        this.sigs.concat(this.copySigs).forEach(([o, id]) => { try { o.disconnect(id); } catch (e) { /* gone */ } });
        this.sigs = [];
        this.copySigs = [];
        if (this.timer) { GLib.source_remove(this.timer); this.timer = 0; }
        if (this.laterId) { Meta.later_remove(this.laterId); this.laterId = 0; }
        this.whole.forEach(([a, e]) => { try { a.remove_effect(e); } catch (err) { /* gone */ } });
        this.whole = [];
        this.area.destroy();
        this.copies = [];
    }
}

// ---------------------------------------------------------------- app search in the middle of the screen

// apps whose name, keywords or description match the query, best matches first
function findApps(apps, query) {
    const q = decomp(query.trim());
    if (!q || !apps) return [];
    const hits = [];
    for (const app of apps) {
        const name = decomp(app.get_name());
        let score = -1;
        if (name.startsWith(q)) score = 0;
        else if (name.split(/[\s\-_.]+/).some(w => w.startsWith(q))) score = 1;
        else if (name.includes(q)) score = 2;
        else if (q.length < 3) score = -1;     // short input: names only
        else if (decomp(app.get_keywords ? app.get_keywords() : "").includes(q)) score = 3;
        else if (decomp(app.get_description()).includes(q)) score = 4;
        if (score >= 0) hits.push([score, app]);
    }
    hits.sort((a, b) => a[0] - b[0] || a[1].get_name().localeCompare(b[1].get_name()));
    return hits.map(h => h[1]);
}

// one direction of a gaussian blur; dx/dy = one pixel in texture coordinates,
// sigma and stride in pixels, gain darkens the result. A wide blur samples only every few pixels, so it runs
// after a narrow one that samples every pixel – otherwise fine detail (window shadows,
// edges) turns into stripes.
function blurEffect(dx, dy, sigma, stride, gain = 1) {
    const taps = Math.max(1, Math.ceil(3 * sigma / stride));
    const w = [];
    let total = 1;
    for (let i = 1; i <= taps; i++) {
        const d = i * stride;
        w.push(Math.exp(-(d * d) / (2 * sigma * sigma)));
        total += 2 * w[i - 1];
    }
    const f = v => v.toFixed(7);
    let src = "uniform sampler2D tex;\nvoid main() {\n" +
              "  vec2 uv = cogl_tex_coord_in[0].xy;\n" +
              `  vec2 st = vec2(${f(dx)}, ${f(dy)});\n` +
              "  vec2 lo = abs(st) * 0.5, hi = vec2(1.0) - abs(st) * 0.5;\n" +
              `  vec4 sum = texture2D(tex, uv) * ${f(1 / total)};\n`;
    for (let i = 1; i <= taps; i++) {
        const o = (i * stride).toFixed(3);
        // clamped at the screen edges, so the border does not fade to dark
        src += `  sum += (texture2D(tex, clamp(uv + st * ${o}, lo, hi)) + texture2D(tex, clamp(uv - st * ${o}, lo, hi))) * ${f(w[i - 1] / total)};\n`;
    }
    // gain < 1 also shades the picture (a separate shading layer on top would be
    // picked up again by the blur whenever the screen behind it is redrawn)
    src += `  cogl_color_out = vec4(sum.rgb * ${f(gain)}, sum.a) * cogl_color_in;\n}\n`;
    const effect = new Clutter.ShaderEffect({ shader_type: Clutter.ShaderType.FRAGMENT_SHADER });
    effect.set_shader_source(src);
    effect.set_uniform_value("tex", 0);
    return effect;
}

class CenterSearch {
    constructor(applet) {
        this._applet = applet;
        this._actor = null;
        this._rows = [];
        this._sel = 0;
        this._blurred = [];
        this._closedAt = 0;
    }

    get isOpen() { return this._actor !== null; }

    toggle() {
        if (this.isOpen) { this.close(); return; }
        // Super closes the search on key press; its key release must not open it again
        if (GLib.get_monotonic_time() - this._closedAt < 400000) return;
        this.open();
    }

    open() {
        if (this.isOpen) return;
        const dark = this._applet._isDark();
        const scale = global.ui_scale || 1;
        const mon = Main.layoutManager.currentMonitor || Main.layoutManager.primaryMonitor;
        this._dark = dark;
        this._accentColor = null;

        const actor = new St.Widget({
            reactive: true, x: 0, y: 0,
            width: global.screen_width, height: global.screen_height,
            opacity: 0,
        });
        this._actor = actor;

        // blur the whole desktop in one piece – background, desktop icons, windows, panels,
        // dock and desklets – by blurring the actor that holds Cinnamon's complete interface;
        // the search itself sits on the stage above it and stays sharp
        this._blurred = [];
        const targets = [Main.uiGroup.get_parent() !== global.stage ? Main.uiGroup.get_parent() : Main.uiGroup];
        const bottom = global.bottom_window_group;
        if (bottom && !targets[0].contains(bottom)) targets.unshift(bottom);   // background under Wayland
        try {
            const ux = 1 / global.screen_width, uy = 1 / global.screen_height;
            const shade = dark ? 0.58 : 0.74;
            for (const t of targets) {
                // clipped to the screen: the blur then works on exactly the screen picture
                // (shadows reaching past the edge would enlarge it by an empty border)
                if (!t.has_clip) {
                    t.set_clip(0, 0, global.screen_width, global.screen_height);
                    this._blurred.push([t, null, 0, true]);
                }
                // narrow pass (every pixel) + wide pass, each horizontally and vertically
                for (const e of [blurEffect(ux, 0, 2.2 * scale, 1), blurEffect(0, uy, 2.2 * scale, 1),
                                 blurEffect(ux, 0, 20 * scale, 3 * scale), blurEffect(0, uy, 20 * scale, 3 * scale, shade)]) {
                    t.add_effect(e);
                    this._blurred.push([t, e]);
                }
                // Cinnamon redraws only the changed part of the screen (a moving window, its
                // shadow, a ticking clock). The blur needs the whole picture, otherwise stale
                // pieces with hard edges stay behind – so any change redraws the whole actor.
                let pending = false;
                const id = t.connect("queue-redraw", (actor, origin) => {
                    if (origin === t || pending) return;
                    pending = true;
                    Meta.later_add(Meta.LaterType.BEFORE_REDRAW, () => {
                        pending = false;
                        if (this._blurred.some(([x]) => x === t)) t.queue_redraw();
                        return false;
                    });
                });
                this._blurred.push([t, null, id]);
            }
        } catch (e) {
            global.logError("Monterra Menu Bar: blur not available: " + e);
        }
        // the search bar
        const width = Math.round(Math.min(680 * scale, mon.width * 0.8));
        const fg = dark ? "#f2f2f4" : "#1d1d22";
        const box = new St.BoxLayout({
            vertical: true,
            style_class: "popup-menu-content",
            style: `width: ${Math.round(width / scale)}px; padding: 10px; border-radius: 16px; ` +
                   `background-color: ${dark ? "rgba(38,38,42,0.94)" : "rgba(250,250,252,0.95)"}; ` +
                   `border: 1px solid ${dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.10)"}; ` +
                   `box-shadow: 0 12px 48px rgba(0,0,0,0.40);`,
        });
        this._box = box;
        const row = new St.BoxLayout({ style: "spacing: 12px; padding: 4px 8px;" });
        row.add_child(new St.Icon({
            icon_name: "edit-find-symbolic", icon_type: St.IconType.SYMBOLIC, icon_size: 22,
            y_align: Clutter.ActorAlign.CENTER, style: `color: ${dark ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.45)"};`,
        }));
        // own hint label: St only shows the hint text while the entry has no focus
        const field = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_expand: true });
        const hint = new St.Label({
            text: _("Search apps…"), x_expand: true, x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER,
            style: `font-size: 17pt; color: ${dark ? "rgba(255,255,255,0.38)" : "rgba(0,0,0,0.36)"};`,
        });
        this._entry = new St.Entry({
            can_focus: true, x_expand: true,
            style: `font-size: 17pt; color: ${fg}; caret-color: ${fg}; background: none; ` +
                   `border: none; box-shadow: none; padding: 4px 0; selected-color: ${fg};`,
        });
        field.add_child(hint);
        field.add_child(this._entry);
        row.add_child(field);
        this._hint = hint;
        box.add_child(row);
        this._list = new St.BoxLayout({ vertical: true, style: "spacing: 2px; padding-top: 6px;" });
        this._list.hide();
        box.add_child(this._list);
        actor.add_child(box);
        // centred horizontally; the bar stays in place while the results grow downwards
        box.set_position(Math.round(mon.x + (mon.width - width) / 2), Math.round(mon.y + mon.height * 0.34));

        global.stage.add_child(actor);
        global.stage.set_child_above_sibling(actor, null);
        if (!Main.pushModal(actor, undefined, undefined, Cinnamon.ActionMode.POPUP)) {
            this._unblur(this._blurred);
            actor.destroy();
            this._actor = null;
            return;
        }
        this._entry.grab_key_focus();
        this._entry.clutter_text.connect("text-changed", () => this._update());
        this._entry.clutter_text.connect("key-press-event", (a, ev) => this._onKey(ev));
        actor.connect("button-press-event", (a, ev) => {
            const [x, y] = ev.get_coords();
            if (!this._applet._contains(box, x, y)) { this.close(); return Clutter.EVENT_STOP; }
            return Clutter.EVENT_PROPAGATE;
        });
        actor.ease({ opacity: 255, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
    }

    close(then) {
        if (!this.isOpen) return;
        const actor = this._actor;
        const blurred = this._blurred;
        this._actor = null;
        this._blurred = [];
        this._rows = [];
        this._closedAt = GLib.get_monotonic_time();
        Main.popModal(actor);
        actor.ease({
            opacity: 0, duration: 120, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => { this._unblur(blurred); actor.destroy(); },
        });
        if (then) then();
    }

    // remove exactly the effects of one opening (a quick re-open has its own)
    _unblur(list) {
        for (const [target, effect, signal, clip] of list) {
            try {
                if (effect) target.remove_effect(effect);
                if (signal) target.disconnect(signal);
                if (clip) target.remove_clip();
            } catch (e) { /* already gone */ }
        }
    }

    _update() {
        const apps = findApps(this._applet._allApps, this._entry.get_text()).slice(0, CENTER_LIMIT);
        this._list.destroy_all_children();
        this._rows = [];
        this._sel = 0;
        const dark = this._dark;
        this._hint.visible = this._entry.get_text() === "";
        if (!this._entry.get_text().trim()) { this._list.hide(); return; }
        this._list.show();
        this._list.add_child(new St.Widget({
            style: `height: 1px; margin: 0 6px 4px 6px; background-color: ${dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.08)"};`,
        }));
        if (apps.length === 0) {
            this._list.add_child(new St.Label({
                text: _("No apps found"),
                style: `padding: 10px 14px; color: ${dark ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.5)"};`,
            }));
            return;
        }
        for (const app of apps) {
            const btn = new St.Button({ reactive: true, can_focus: false, x_expand: true, x_fill: true });
            const line = new St.BoxLayout({ style: "spacing: 12px;", x_expand: true });
            line.add_child(app.create_icon_texture(32));
            const text = new St.BoxLayout({ vertical: true, y_align: Clutter.ActorAlign.CENTER, x_expand: true });
            const name = new St.Label({ text: app.get_name() });
            const desc = app.get_description();
            text.add_child(name);
            let sub = null;
            if (desc) {
                sub = new St.Label({ text: desc });
                sub.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                text.add_child(sub);
            }
            line.add_child(text);
            btn.set_child(line);
            const r = { btn, name, sub, app };
            btn.connect("clicked", () => this._launch(app));
            btn.connect("enter-event", () => { this._select(this._rows.indexOf(r)); });
            this._rows.push(r);
            this._list.add_child(btn);
        }
        this._select(0);
    }

    _select(i) {
        if (i < 0 || i >= this._rows.length) return;
        this._sel = i;
        const dark = this._dark;
        this._rows.forEach((r, k) => {
            const on = k === i;
            r.btn.set_style(`padding: 6px 10px; border-radius: 9px; ` +
                            (on ? "background-color: " + this._accent() + ";" : "background-color: transparent;"));
            const fg = on ? "#ffffff" : (dark ? "#f2f2f4" : "#1d1d22");
            r.name.set_style(`font-weight: bold; color: ${fg};`);
            if (r.sub) r.sub.set_style(`font-size: 9pt; color: ${on ? "rgba(255,255,255,0.82)" : (dark ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.5)")};`);
        });
    }

    // accent colour of the active theme (colour of a selected menu entry)
    _accent() {
        if (this._accentColor) return this._accentColor;
        let color = "#3584e4";
        try {
            const probe = new St.Widget({ style_class: "popup-menu-item" });
            probe.add_style_pseudo_class("active");
            this._box.add_child(probe);
            const c = probe.get_theme_node().get_background_color();
            if (c.alpha > 200) color = `rgb(${c.red},${c.green},${c.blue})`;
            probe.destroy();
        } catch (e) { /* default colour */ }
        this._accentColor = color;
        return color;
    }

    _launch(app) {
        this.close(() => app.open_new_window(-1));
    }

    _onKey(ev) {
        const sym = ev.get_key_symbol();
        switch (sym) {
        case Clutter.KEY_Escape:
            if (this._entry.get_text()) this._entry.set_text(""); else this.close();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Super_L: case Clutter.KEY_Super_R:
            this.close();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Down: case Clutter.KEY_Tab:
            if (this._rows.length) this._select((this._sel + 1) % this._rows.length);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Up: case Clutter.KEY_ISO_Left_Tab:
            if (this._rows.length) this._select((this._sel - 1 + this._rows.length) % this._rows.length);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Return: case Clutter.KEY_KP_Enter:
            if (this._rows[this._sel]) this._launch(this._rows[this._sel].app);
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }
}

// ---------------------------------------------------------------- applet

class MonterraMenuBar extends Applet.Applet {
    constructor(metadata, orientation, panelHeight, instanceId) {
        super(orientation, panelHeight, instanceId);
        this.metadata = metadata;
        this._orient = orientation;

        this.actor.remove_style_class_name("applet-box");
        this.actor.add_style_class_name("monterra-menubar");
        this.actor.track_hover = false;
        this.actor.set_style("padding: 0; spacing: 0;");

        this.settings = new Settings.AppletSettings(this, UUID, instanceId);
        this.settings.bind("open-on-hover", "openOnHover");
        this.settings.bind("hover-delay", "hoverDelay");
        this.settings.bind("close-on-leave", "closeOnLeave");
        this.settings.bind("show-system-categories", "showSystemCategories", () => this._queueRebuild());
        this.settings.bind("show-icons", "showIcons", () => this._queueRebuild());
        this.settings.bind("show-search", "showSearch", () => this._queueRebuild());
        this.settings.bind("overlay-key", "overlayKey", () => this._updateKeybinding());
        this.settings.bind("center-search", "centerSearch");
        this.settings.bind("menu-glass", "menuGlass");
        this._center = new CenterSearch(this);

        this.menuManager = new PopupMenu.PopupMenuManager(this);
        this._session = new GnomeSession.SessionManager();
        this._screenSaver = new ScreenSaver.ScreenSaverProxy();

        this._items = [];          // { button, menu }
        this._hoverTimer = 0;
        this._leaveTimer = 0;
        this._watchTimer = 0;
        this._rebuildId = 0;
        this._openedByHover = false;

        this._appsysId = Cinnamon.AppSystem.get_default().connect("installed-changed", () => this._queueRebuild());
        this._tree = CMenu.Tree.new("cinnamon-applications.menu", CMenu.TreeFlags.SHOW_EMPTY);
        this._treeId = this._tree.connect("changed", () => this._queueRebuild());
        try { this._tree.load_sync(); } catch (e) { global.logError("Monterra Menu Bar: " + e); }
        this._ifaceSettings = new Gio.Settings({ schema_id: "org.cinnamon.theme" });
        this._themeId = this._ifaceSettings.connect("changed::name", () => this._queueRebuild());

        this._rebuild();
        this._updateKeybinding();
    }

    // ------------------------------------------------------------ style

    _isDark() {
        const name = (this._ifaceSettings.get_string("name") || "").toLowerCase();
        return name.includes("dark");
    }

    _buttonStyle(active) {
        const dark = this._isDark();
        const bg = active ? (dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.09)") : "transparent";
        const scale = global.ui_scale || 1;
        const h = Math.max(18, Math.round((this._panelHeight || 28) / scale) - 8);
        return `padding: 0 9px; margin: 0 1px; border-radius: 6px; height: ${h}px; background-color: ${bg};`;
    }

    _setActive(button, active) {
        button.set_style(this._buttonStyle(active));
    }

    // ------------------------------------------------------------ building

    _queueRebuild() {
        if (this._rebuildId) return;
        this._rebuildId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
            this._rebuildId = 0;
            this._rebuild();
            return GLib.SOURCE_REMOVE;
        });
    }

    _clear() {
        this._closeContext();
        for (const it of this._items) {
            if (it.menu.isOpen) it.menu.close(false);
            this.menuManager.removeMenu(it.menu);
            it.menu.destroy();
            it.button.destroy();
        }
        this._items = [];
        this._logoMenu = null;
    }

    _rebuild() {
        this._closeAll();
        this._clear();
        try { this._tree.load_sync(); } catch (e) { /* keep the last tree */ }
        const all = loadCategories(this._tree);
        const cats = all.filter(c => c.apps.length > 0);
        const systemCats = cats.filter(c => SYSTEM_CATEGORIES.includes(c.id));
        const barCats = this.showSystemCategories ? cats : cats.filter(c => !SYSTEM_CATEGORIES.includes(c.id));
        this._allApps = [];
        const seen = new Set();
        for (const c of cats) for (const a of c.apps) {
            if (!seen.has(a.get_id())) { seen.add(a.get_id()); this._allApps.push(a); }
        }

        // logo
        const logo = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(this.metadata.path + "/icons/monterra-logo-symbolic.svg")),
            icon_type: St.IconType.SYMBOLIC,
            icon_size: 16,
            style_class: "applet-icon",
        });
        const logoBtn = this._makeButton(logo, _("Monterra"));
        const logoMenu = this._addMenu(logoBtn);
        this._logoMenu = logoMenu;
        this._fillLogoMenu(logoMenu, this.showSystemCategories ? [] : systemCats);

        // categories
        for (const c of barCats) {
            const label = new St.Label({ text: c.name, y_align: Clutter.ActorAlign.CENTER });
            const btn = this._makeButton(label, c.name);
            const menu = this._addMenu(btn);
            this._fillAppMenu(menu, c.apps);
        }
    }

    _makeButton(child, accessibleName) {
        const button = new St.Bin({
            reactive: true, can_focus: true, track_hover: true,
            x_fill: false, y_fill: false,
            y_align: St.Align.MIDDLE,
            child: child,
            accessible_name: accessibleName,
            style_class: "monterra-menubar-item",
        });
        button.set_style(this._buttonStyle(false));
        this.actor.add(button, { y_align: St.Align.MIDDLE, y_fill: false });
        return button;
    }

    _addMenu(button) {
        const menu = new BarMenu(button, this._orient, this);
        this.menuManager.addMenu(menu);
        const item = { button, menu };
        this._items.push(item);

        // round every item that ends up in this menu (also search results and submenus)
        const origAdd = menu.addMenuItem.bind(menu);
        menu.addMenuItem = (it, pos) => { roundItem(it); return origAdd(it, pos); };
        menu.connect("open-state-changed", (m, open) => {
            this._setActive(button, open);
            if (!open) this._closeContext();
            if (open) this._startWatch(); else if (!this._anyOpen()) this._stopWatch();
            if (!open && menu === this._logoMenu && this._searchEntry) this._searchEntry.set_text("");
        });
        menu.actor.connect("key-press-event", (a, ev) => this._onMenuKey(item, ev));

        button.connect("button-press-event", (a, ev) => {
            if (ev.get_button() !== 1) return Clutter.EVENT_PROPAGATE;
            this._cancelHover();
            this._openedByHover = false;
            if (menu.isOpen) menu.close(true);
            else { this._closeAll(); menu.open(true); }
            return Clutter.EVENT_STOP;
        });
        button.connect("enter-event", () => {
            if (!this.openOnHover || this._anyOpen() || this._center.isOpen ||
                (Main.overview && Main.overview.visible) || (Main.expo && Main.expo.visible)) return Clutter.EVENT_PROPAGATE;
            this._cancelHover();
            this._hoverTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(0, this.hoverDelay), () => {
                this._hoverTimer = 0;
                if (!this._anyOpen() && button.hover) { this._openedByHover = true; menu.open(true); }
                return GLib.SOURCE_REMOVE;
            });
            return Clutter.EVENT_PROPAGATE;
        });
        button.connect("leave-event", () => { this._cancelHover(); return Clutter.EVENT_PROPAGATE; });
        return menu;
    }

    _section() {
        const s = new PopupMenu.PopupMenuSection();
        const origAdd = s.addMenuItem.bind(s);
        s.addMenuItem = (it, pos) => { roundItem(it); return origAdd(it, pos); };
        return s;
    }

    _fillAppMenu(menu, apps) {
        const section = this._section();
        const size = this.showIcons ? 20 : 0;
        for (const app of apps)
            section.addMenuItem(new AppMenuItem(app, size, this, section));
        this._addScrolling(menu, section);
    }

    // put a section into a scroll view so long categories fit on the screen
    _addScrolling(menu, section) {
        menu.addMenuItem(section);
        const monitor = Main.layoutManager.primaryMonitor;
        const scale = global.ui_scale || 1;
        const maxH = Math.round((monitor.height * 0.8) / scale);
        // only long lists need a scroll view (it costs a little room on the right)
        const rowH = this.showIcons ? 30 : 26;
        if (section._getMenuItems().length * rowH < maxH - 40) return null;
        const scroll = new St.ScrollView({
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            style: `max-height: ${maxH}px;`,
            style_class: "vfade",
        });
        menu.box.remove_actor(section.actor);
        scroll.add_actor(section.actor);
        menu.box.add_actor(scroll);
        return scroll;
    }

    _fillLogoMenu(menu, systemCats) {
        // search
        this._searchEntry = null;
        if (this.showSearch) {
            const searchItem = new PopupMenu.PopupBaseMenuItem({ reactive: false, activate: false });
            this._searchEntry = new St.Entry({
                hint_text: _("Search apps…"),
                can_focus: true, track_hover: true,
                x_expand: true,
                style: "min-width: 220px;",
            });
            searchItem.addActor(this._searchEntry, { expand: true, span: -1 });
            menu.addMenuItem(searchItem);
            this._results = this._section();
            menu.addMenuItem(this._results);
            this._searchEntry.clutter_text.connect("text-changed", () => this._onSearch());
            this._searchEntry.clutter_text.connect("key-press-event", (a, ev) => {
                const sym = ev.get_key_symbol();
                if (sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter) {
                    const first = this._results._getMenuItems()[0];
                    if (first) first.activate(ev);
                    return Clutter.EVENT_STOP;
                }
                if (sym === Clutter.KEY_Down) {
                    const first = this._results._getMenuItems()[0];
                    if (first) first.actor.grab_key_focus();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });
        }

        this._systemSection = this._section();
        menu.addMenuItem(this._systemSection);
        const s = this._systemSection;
        const add = (label, cb, iconName) => {
            let it;
            if (iconName) {
                // subtle monochrome icon (symbolic, takes the text colour)
                it = new PopupMenu.PopupIconMenuItem(label, iconName, St.IconType.SYMBOLIC);
                if (it._icon) it._icon.opacity = 190;
            } else {
                it = new PopupMenu.PopupMenuItem(label);
            }
            it.connect("activate", cb);
            s.addMenuItem(it);
            return it;
        };
        const sep = () => s.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        if (this._searchEntry) sep();
        // Linux Mint 22 shows system information in “System Reports” (mintreport);
        // older versions have it as a module of the System Settings
        add(_("About This Computer"), () => Util.spawnCommandLine(haveCommand("mintreport") ? "mintreport" : "cinnamon-settings info"));
        sep();
        add(_("System Settings…"), () => Util.spawnCommandLine("cinnamon-settings"));
        if (haveCommand("mintinstall")) add(_("Software Manager…"), () => Util.spawnCommandLine("mintinstall"));
        if (haveCommand("mintupdate")) add(_("Update Manager…"), () => Util.spawnCommandLine("mintupdate"));
        // own section: categories (move apps, create, rename, delete) are managed in Cinnamon's
        // menu editor; "Preferences" is left out – the System Settings window shows the same tools
        sep();
        if (haveCommand("cinnamon-menu-editor")) add(_("Edit Menu…"), () => Util.spawnCommandLine("cinnamon-menu-editor"));
        for (const c of systemCats.filter(c => c.id !== "preferences")) {
            const sub = new PopupMenu.PopupSubMenuMenuItem(c.name);
            for (const app of c.apps) {
                const it = new AppMenuItem(app, this.showIcons ? 16 : 0, this, sub.menu);
                roundItem(it);
                sub.menu.addMenuItem(it);
            }
            s.addMenuItem(sub);
        }
        if (haveCommand("gnome-system-monitor")) {
            sep();
            add(_("Force Quit…"), () => Util.spawnCommandLine("gnome-system-monitor -p"));
        }
        sep();
        add(_("Sleep"), () => Util.spawnCommandLine("systemctl suspend"), "system-suspend-symbolic");
        add(_("Restart…"), () => Util.spawnCommandLine("cinnamon-session-quit --reboot"), "system-reboot-symbolic");
        add(_("Shut Down…"), () => this._session.ShutdownRemote(), "system-shutdown-symbolic");
        sep();
        add(_("Lock Screen"), () => this._lock());
        const user = GLib.get_real_name() && GLib.get_real_name() !== "Unknown" ? GLib.get_real_name() : GLib.get_user_name();
        add(_("Log Out %s…").replace("%s", user), () => this._session.LogoutRemote(0));
    }

    // Right mouse button (or the menu key) on an app: a few actions appear directly below it,
    // inside the same menu. No separate pop-up menu – that is the most robust way on all
    // Cinnamon versions (a nested pop-up could take Cinnamon down on 6.6).
    _openAppContext(item) {
        const same = this._ctx && this._ctx.owner === item;
        this._closeContext();
        if (same || !item.container) return;
        const app = item.app;
        const ctx = this._section();
        ctx.owner = item;
        const indent = item._icon ? 46 : 22;     // first guess, corrected below once laid out
        const add = (label, cb) => {
            const it = new LeftClickItem(label);
            it.connect("activate", () => { this._closeContext(); cb(); });
            ctx.addMenuItem(it);
            it._indent = indent;
            it.actor.set_style(`border-radius: 6px; padding-left: ${indent}px; font-size: 0.92em;`);
            return it;
        };
        const id = app.get_id();
        const info = app.get_app_info();
        const file = info && info.get_filename ? info.get_filename() : null;
        const favs = AppFavorites.getAppFavorites();
        const dock = global.settings.get_strv("enabled-extensions").some(e => e.startsWith("monterra-dock@monterra"));
        if (favs.isFavorite(id))
            add(dock ? _("Remove from Dock") : _("Remove from Favorites"), () => favs.removeFavorite(id));
        else
            add(dock ? _("Add to Dock") : _("Add to Favorites"), () => favs.addFavorite(id));
        if (file && haveCommand("cinnamon-desktop-editor"))
            add(_("Properties…"), () => Util.spawnCommandLine("cinnamon-desktop-editor -mlauncher -o " + GLib.shell_quote(file)));
        item.container.addMenuItem(ctx);
        const box = ctx.actor.get_parent();
        if (box && box === item.actor.get_parent()) box.set_child_above_sibling(ctx.actor, item.actor);
        this._ctx = ctx;
        // line the entries up exactly with the app name above them (measured once both are laid out)
        ctx.actor.opacity = 0;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            if (this._ctx !== ctx) return GLib.SOURCE_REMOVE;
            try {
                const scale = global.ui_scale || 1;
                const x = a => a.get_transformed_position()[0] / scale;
                const want = x(item.label) - x(item.actor);              // name offset in the app row
                for (const it of ctx._getMenuItems()) {
                    if (!it.label) continue;
                    const extra = (x(it.label) - x(it.actor)) - it._indent; // what the theme adds before the text
                    const pad = Math.max(0, Math.round(want - extra));
                    it._indent = pad;
                    it.actor.set_style(`border-radius: 6px; padding-left: ${pad}px; font-size: 0.92em;`);
                }
            } catch (e) { /* keep the first guess */ }
            ctx.actor.opacity = 255;
            return GLib.SOURCE_REMOVE;
        });
        const first = ctx._getMenuItems()[0];
        if (first) first.actor.grab_key_focus();
    }

    _closeContext() {
        if (!this._ctx) return;
        const ctx = this._ctx;
        this._ctx = null;
        // keep the keyboard focus inside the menu – if the focused entry simply vanished,
        // Cinnamon would take that as “focus left the menu” and close it
        try {
            const focus = global.stage.key_focus;
            if (focus && ctx.actor.contains(focus) && ctx.owner && ctx.owner.actor.mapped)
                ctx.owner.actor.grab_key_focus();
        } catch (e) { /* nothing */ }
        try { ctx.destroy(); } catch (e) { /* already gone */ }
    }

    _lock() {
        // Cinnamon 6.8+ (Linux Mint 27): the screen lock is part of Cinnamon – X11 and Wayland
        if (Main.screensaverController && Main.screensaverController.lockScreen) {
            Main.screensaverController.lockScreen(true);
            return;
        }
        const ss = new Gio.Settings({ schema_id: "org.cinnamon.desktop.screensaver" });
        if (haveCommand("cinnamon-screensaver-command")) {
            if (ss.get_boolean("ask-for-away-message")) Util.spawnCommandLine("cinnamon-screensaver-lock-dialog");
            else Util.spawnCommandLine("cinnamon-screensaver-command --lock");
        } else {
            this._screenSaver.LockRemote("");
        }
    }

    _onSearch() {
        const q = this._searchEntry.get_text().trim();
        this._closeContext();
        this._results.removeAll();
        this._systemSection.actor.visible = q.length === 0;
        if (!q) return;
        const hits = findApps(this._allApps, q);
        if (hits.length === 0) {
            const none = new PopupMenu.PopupMenuItem(_("No apps found"), { reactive: false });
            this._results.addMenuItem(none);
            return;
        }
        for (const app of hits.slice(0, SEARCH_LIMIT))
            this._results.addMenuItem(new AppMenuItem(app, 20, this, this._results));
    }

    // ------------------------------------------------------------ open / close

    _anyOpen() {
        return this._items.some(it => it.menu.isOpen);
    }

    _closeAll() {
        for (const it of this._items) if (it.menu.isOpen) it.menu.close(false);
    }

    _cancelHover() {
        if (this._hoverTimer) { GLib.source_remove(this._hoverTimer); this._hoverTimer = 0; }
    }

    // Left/Right switch to the neighbouring menu, like a classic menu bar
    _onMenuKey(item, ev) {
        const sym = ev.get_key_symbol();
        if (sym !== Clutter.KEY_Left && sym !== Clutter.KEY_Right) return Clutter.EVENT_PROPAGATE;
        const focus = global.stage.key_focus;
        if (focus && focus instanceof Clutter.Text) return Clutter.EVENT_PROPAGATE;   // cursor in the search field
        const i = this._items.indexOf(item);
        const n = this._items.length;
        const next = this._items[(i + (sym === Clutter.KEY_Right ? 1 : n - 1)) % n];
        this.menuManager._changeMenu(next.menu);
        next.menu.actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        return Clutter.EVENT_STOP;
    }

    // When a menu was opened by hovering, close it once the pointer has left
    // the menu bar and the open menu for a short moment.
    _startWatch() {
        if (this._watchTimer) return;
        this._outside = 0;
        this._watchTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            if (!this._anyOpen()) { this._watchTimer = 0; return GLib.SOURCE_REMOVE; }
            if (!this.openOnHover || !this.closeOnLeave || !this._openedByHover) return GLib.SOURCE_CONTINUE;
            if (this._searchEntry && this._searchEntry.get_text()) return GLib.SOURCE_CONTINUE;
            const [x, y] = global.get_pointer();
            const inside = this._contains(this.actor, x, y) ||
                           this._items.some(it => it.menu.isOpen && this._contains(it.menu.actor, x, y, 6));
            this._outside = inside ? 0 : this._outside + 1;
            if (this._outside >= 5) { this._closeAll(); this._watchTimer = 0; return GLib.SOURCE_REMOVE; }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopWatch() {
        if (this._watchTimer) { GLib.source_remove(this._watchTimer); this._watchTimer = 0; }
    }

    _contains(actor, x, y, pad = 0) {
        if (!actor || !actor.visible) return false;
        const [ax, ay] = actor.get_transformed_position();
        const [w, h] = actor.get_transformed_size();
        return x >= ax - pad && x <= ax + w + pad && y >= ay - pad && y <= ay + h + pad;
    }

    // ------------------------------------------------------------ keyboard shortcut (Super)

    _updateKeybinding() {
        Main.keybindingManager.addHotKey("overlay-key-" + this.instance_id, this.overlayKey, () => {
            if (this.centerSearch) {
                this._closeAll();
                this._center.toggle();
                return;
            }
            if (!this._logoMenu) return;
            if (this._logoMenu.isOpen) { this._logoMenu.close(true); return; }
            this._closeAll();
            this._openedByHover = false;
            this._logoMenu.open(true);
            if (this._searchEntry) this._searchEntry.grab_key_focus();
        });
    }

    // ------------------------------------------------------------ applet API

    on_applet_clicked() {}

    on_panel_height_changed() {
        this._queueRebuild();
    }

    on_orientation_changed(orientation) {
        this._orient = orientation;
        this._queueRebuild();
    }

    on_applet_removed_from_panel() {
        Main.keybindingManager.removeHotKey("overlay-key-" + this.instance_id);
        if (this._center) this._center.close();
        this._cancelHover();
        this._stopWatch();
        if (this._rebuildId) { GLib.source_remove(this._rebuildId); this._rebuildId = 0; }
        Cinnamon.AppSystem.get_default().disconnect(this._appsysId);
        try { this._tree.disconnect(this._treeId); } catch (e) {}
        this._ifaceSettings.disconnect(this._themeId);
        this._clear();
        // On "Reload" the new instance registers with the same ID before the old one is removed –
        // then the old one must not unregister the settings (the dialog would reach nothing any more)
        try {
            const reg = Main.settingsManager.uuids[UUID];
            if (reg && reg[this.instance_id] === this.settings) this.settings.finalize();
            else if (this.settings.unbindAll) this.settings.unbindAll();
        } catch (e) { /* nothing to release */ }
    }
}

function main(metadata, orientation, panelHeight, instanceId) {
    return new MonterraMenuBar(metadata, orientation, panelHeight, instanceId);
}
