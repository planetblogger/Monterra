// Monterra Lock Screen – Cinnamon 6.8
//
// Cinnamon draws the desktop picture behind the lock screen and darkens it by 70 %. This
// extension shows it as frosted glass instead: strongly blurred, a little more colourful and
// darkened just enough for the white clock and the password field to stand out. Everything
// else of the lock screen (clock, password field, buttons) is styled by the Monterra theme.
//
// Only the pictures are changed – unlocking, the password check and the backup locker stay
// exactly as Cinnamon made them. If anything goes wrong, Cinnamon's own background remains.

const Clutter = imports.gi.Clutter;
const GObject = imports.gi.GObject;
const Main = imports.ui.main;
const ScreenShield = imports.ui.screensaver.screenShield;

const STEPS = [1.0, 3.6];       // a fine and a coarse round, each across and down
const DIM = 0.68;               // brightness of the picture behind the lock screen …
const DIM_BRIGHT = 0.30;        // … and how much more bright pictures are toned down
const SATURATION = 1.18;

let original = null;

// one direction of a gaussian blur, 25 samples. The last pass also gives colour and shade.
function blurShader(last) {
    const sigma = 6.5, taps = 12, w = [];
    let total = 1;
    for (let i = 1; i <= taps; i++) {
        w.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
        total += 2 * w[i - 1];
    }
    const f = v => v.toFixed(7);
    let src = "uniform sampler2D tex;\nuniform float dx;\nuniform float dy;\n" +
              "uniform float aw;\nuniform float ah;\nvoid main() {\n" +
              "  vec2 uv = cogl_tex_coord_in[0].xy;\n  vec2 st = vec2(dx, dy);\n" +
              // stay away from the outermost pixels of an effect's picture (they are transparent)
              "  vec2 a = 2.0 / vec2(aw, ah);\n  vec2 b = 1.0 - a;\n" +
              `  vec4 sum = texture2D(tex, clamp(uv, a, b)) * ${f(1 / total)};\n`;
    for (let i = 1; i <= taps; i++) {
        const o = (i * 2).toFixed(1);
        src += `  sum += (texture2D(tex, clamp(uv + st * ${o}, a, b)) + ` +
               `texture2D(tex, clamp(uv - st * ${o}, a, b))) * ${f(w[i - 1] / total)};\n`;
    }
    if (last)
        src += "  float g = dot(sum.rgb, vec3(0.299, 0.587, 0.114));\n" +
               `  vec3 c = mix(vec3(g), sum.rgb, ${f(SATURATION)});\n` +
               // a soft vignette keeps the edges calm
               "  vec2 v = uv - 0.5;\n" +
               `  c *= ${f(DIM)} * (1.0 - ${f(DIM_BRIGHT)} * g) * (1.0 - 0.32 * dot(v, v));\n` +
               "  sum = vec4(clamp(c, 0.0, 1.0), 1.0);\n";
    return src + "  cogl_color_out = sum * cogl_color_in;\n}\n";
}

function setFloat(effect, name, v) {     // a whole number would arrive as an integer
    const g = new GObject.Value();
    g.init(GObject.TYPE_FLOAT);
    g.set_float(v);
    effect.set_uniform_value(name, g);
}

// wraps one desktop picture into four nested layers, one blur pass each
function frost(background, width, height) {
    const n = STEPS.length * 2;
    let inner = background;
    for (let i = 0; i < n; i++) {
        const step = STEPS[i >> 1];
        const effect = new Clutter.ShaderEffect({ shader_type: Clutter.ShaderType.FRAGMENT_SHADER });
        effect.set_shader_source(blurShader(i === n - 1));
        effect.set_uniform_value("tex", 0);
        setFloat(effect, "dx", i % 2 ? 0 : step / width);
        setFloat(effect, "dy", i % 2 ? step / height : 0);
        setFloat(effect, "aw", width);
        setFloat(effect, "ah", height);
        const layer = new Clutter.Actor({ reactive: false, clip_to_allocation: true, width, height });
        layer.add_effect(effect);
        layer.add_child(inner);
        inner = layer;
    }
    return inner;
}

function createBackgrounds() {
    original.call(this);
    try {
        const monitors = Main.layoutManager.monitors;
        this._backgrounds = this._backgrounds.map(bg => {
            const m = monitors.find(mon => mon.x === bg.x && mon.y === bg.y) || { x: bg.x, y: bg.y, width: bg.width, height: bg.height };
            bg.clear_effects();                       // Cinnamon's 70 % darkening
            this._backgroundLayer.remove_child(bg);
            bg.set_position(0, 0);
            const glass = frost(bg, m.width, m.height);
            glass.set_position(m.x, m.y);
            this._backgroundLayer.add_child(glass);
            return glass;                             // destroyed together with the picture
        });
    } catch (e) {
        global.logError("Monterra Lock Screen: " + e.message);
        original.call(this);                        // Cinnamon's own background
    }
}

function init() {}

function enable() {
    const proto = ScreenShield.ScreenShield.prototype;
    if (original) return;
    original = proto._createBackgrounds;
    proto._createBackgrounds = createBackgrounds;
}

function disable() {
    if (!original) return;
    ScreenShield.ScreenShield.prototype._createBackgrounds = original;
    original = null;
}
