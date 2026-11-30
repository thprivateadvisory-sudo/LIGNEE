"""Rendu des vidéos TikTok Lignée (1080x1920, 30 i/s) : PIL pour les images, ffmpeg pour l'encodage."""
import subprocess, sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

REPO = "/home/user/LIGNEE"
HERE = os.path.dirname(os.path.abspath(__file__))
W, H, FPS = 1080, 1920, 30
XF = 0.45  # durée des fondus entre scènes (s)

NUIT = (27, 42, 65); IVOIRE = (245, 241, 232); OR = (184, 155, 94); OR_CLAIR = (217, 185, 127); BLANC = (251, 249, 244)

def font(kind, size, weight=None):
    path = {"serif": "cormorant-garamond.ttf", "italic": "cormorant-garamond-italique.ttf", "sans": "inter.ttf"}[kind]
    f = ImageFont.truetype(os.path.join(HERE, "fonts", path), size)
    try:
        f.set_variation_by_axes([weight or (600 if kind != "sans" else 500)])
    except Exception:
        pass
    return f

def ease(x):
    x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3

# ---------- sources ----------
def cover(img, w=W, h=H, zoom=1.0, cx=0.5, cy=0.5):
    iw, ih = img.size
    s = max(w / iw, h / ih) * zoom
    nw, nh = iw * s, ih * s
    x0 = (nw - w) * cx; y0 = (nh - h) * cy
    box = (x0 / s, y0 / s, (x0 + w) / s, (y0 + h) / s)
    return img.transform((w, h), Image.EXTENT, box, Image.BICUBIC)

def load_clip(name, start, dur):
    """Décode un passage de clip en images PIL 1080x1920 (recadrage 9:16 centré)."""
    src = os.path.join(REPO, "videos", name + ".mp4")
    n = int(round((dur + XF) * FPS)) + 2
    vf = f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},eq=saturation=0.88:contrast=1.03"
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(start), "-i", src, "-frames:v", str(n), "-vf", vf,
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True)
    raw = p.stdout; fs = W * H * 3
    frames = [Image.frombytes("RGB", (W, H), raw[i:i + fs]) for i in range(0, len(raw) - fs + 1, fs)]
    return frames

def gradient(top=0.55, bottom=0.65):
    a = np.zeros((H, 1), np.float32)
    y = np.linspace(0, 1, H)[:, None]
    a = np.maximum(top * np.clip(1 - y / 0.35, 0, 1) ** 1.6, bottom * np.clip((y - 0.45) / 0.55, 0, 1) ** 1.4)
    a = a + 0.12
    alpha = (np.clip(a, 0, 1) * 255).astype(np.uint8).repeat(W, axis=1)
    ov = Image.new("RGBA", (W, H), (12, 18, 30, 0)); ov.putalpha(Image.fromarray(alpha))
    return ov
GRAD = None

# ---------- texte ----------
def wrap(draw, text, f, maxw):
    lines = []
    for para in text.split("\n"):
        cur = ""
        for w in para.split(" "):
            t = (cur + " " + w).strip()
            if draw.textlength(t, font=f) <= maxw or not cur:
                cur = t
            else:
                lines.append(cur); cur = w
        lines.append(cur)
    return lines

def draw_text(img, text, y, f, color, t, t_in=0.0, t_out=None, shadow=True, maxw=880, lh=1.12, anchor_y="top", rise=36):
    """Texte centré, apparition en fondu + glissement vers le haut."""
    if t < t_in or (t_out is not None and t > t_out):
        return
    a = ease((t - t_in) / 0.55)
    if t_out is not None:
        a = min(a, ease((t_out - t) / 0.35))
    if a <= 0:
        return
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    lines = wrap(d, text, f, maxw)
    asc, desc = f.getmetrics(); lhpx = int((asc + desc) * lh)
    total = lhpx * len(lines)
    y0 = y - (total if anchor_y == "bottom" else total / 2 if anchor_y == "center" else 0)
    y0 += (1 - a) * rise
    for i, ln in enumerate(lines):
        x = (W - d.textlength(ln, font=f)) / 2
        d.text((x, y0 + i * lhpx), ln, font=f, fill=color + (255,))
    if shadow:
        sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
        sh.putalpha(layer.getchannel("A").filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.75)))
        layer = Image.alpha_composite(sh, layer)
    if a < 1:
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * a)))
    img.alpha_composite(layer)

def pill(img, text, y, t, t_in, f, bg=OR, fg=BLANC, t_out=None):
    if t < t_in or (t_out is not None and t > t_out):
        return
    a = ease((t - t_in) / 0.45)
    if t_out is not None:
        a = min(a, ease((t_out - t) / 0.3))
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    tw = d.textlength(text, font=f); asc, desc = f.getmetrics()
    pw, ph = tw + 76, asc + desc + 34
    s = 0.85 + 0.15 * a
    x0 = (W - pw * s) / 2; y0 = y - ph * s / 2
    d.rounded_rectangle((x0, y0, x0 + pw * s, y0 + ph * s), radius=ph * s / 2, fill=bg + (255,))
    fs = font_cache(f, s)
    tw2 = d.textlength(text, font=fs)
    d.text(((W - tw2) / 2, y0 + 17 * s - 2), text, font=fs, fill=fg + (255,))
    layer.putalpha(layer.getchannel("A").point(lambda v: int(v * a)))
    img.alpha_composite(layer)

_fc = {}
def font_cache(f, s):
    key = (f.path, round(f.size * s))
    if key not in _fc:
        g = ImageFont.truetype(f.path, max(8, round(f.size * s)))
        try: g.set_variation_by_axes([600])
        except Exception: pass
        _fc[key] = g
    return _fc[key]

# ---------- scènes ----------
class Scene:
    def __init__(self, dur, texts=()):
        self.dur = dur; self.texts = list(texts)
    def prepare(self): pass
    def release(self): pass
    def base(self, t): raise NotImplementedError
    def frame(self, t):
        img = self.base(t).convert("RGBA")
        for fn in self.texts:
            fn(img, t)
        return img.convert("RGB")

class Clip(Scene):
    def __init__(self, name, start, dur, texts=(), zoom=(1.0, 1.06), dark=True):
        super().__init__(dur, texts); self.name, self.start, self.zoom, self.dark = name, start, zoom, dark
    def prepare(self): self.frames = load_clip(self.name, self.start, self.dur)
    def release(self): self.frames = None
    def base(self, t):
        fr = self.frames[min(len(self.frames) - 1, int(t * FPS))]
        z = self.zoom[0] + (self.zoom[1] - self.zoom[0]) * (t / (self.dur + XF))
        if z != 1.0: fr = cover(fr, zoom=z)
        img = fr.convert("RGBA")
        if self.dark: img.alpha_composite(GRAD)
        return img

class Card(Scene):
    """Photo produit en carte sur fond ivoire, léger zoom, titre + prix."""
    def __init__(self, image, dur, title, price=None, sub=None, kicker=None, bg=IVOIRE, texts=()):
        super().__init__(dur, texts)
        self.image, self.title, self.price, self.sub, self.kicker, self.bg = image, title, price, sub, kicker, bg
    def prepare(self):
        self.src = Image.open(os.path.join(REPO, "images", "souvenirs", self.image + ".webp")).convert("RGB")
        blur = cover(self.src, zoom=1.1).filter(ImageFilter.GaussianBlur(40))
        self.back = Image.blend(blur, Image.new("RGB", (W, H), self.bg), 0.82).convert("RGBA")
    def base(self, t):
        img = self.back.copy()
        sz = 900; x0 = (W - sz) // 2; y0 = 470
        z = 1.0 + 0.07 * (t / (self.dur + XF))
        ph = cover(self.src, sz, sz, zoom=z)
        a = ease(t / 0.5)
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + 18, x0 + sz, y0 + sz + 18), 28, fill=(27, 42, 65, 70))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(26)))
        mask = Image.new("L", (sz, sz), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, sz, sz), 28, fill=255)
        img.paste(ph, (x0, y0 + int((1 - a) * 40)), mask)
        return img
    def frame(self, t):
        img = self.base(t)
        if self.kicker:
            draw_text(img, self.kicker, 290, font("sans", 36, 600), OR_TEXTE, t, 0.05, shadow=False)
        draw_text(img, self.title, 345, font("serif", 88, 600), NUIT, t, 0.1, shadow=False, maxw=940)
        if self.price:
            pill(img, self.price, 1480, t, 0.35, font("sans", 54, 600), bg=NUIT)
        if self.sub:
            draw_text(img, self.sub, 1565, font("italic", 54, 500), NUIT, t, 0.5, shadow=False, maxw=860)
        for fn in self.texts: fn(img, t)
        return img.convert("RGB")

OR_TEXTE = (125, 100, 49)

class Plain(Scene):
    def __init__(self, dur, bg=NUIT, texts=()):
        super().__init__(dur, texts); self.bg = bg
    def prepare(self):
        self.img = Image.new("RGBA", (W, H), self.bg + (255,))
        # léger vignettage
        y = np.linspace(-1, 1, H)[:, None]; x = np.linspace(-1, 1, W)[None, :]
        v = np.clip(1 - 0.18 * (x ** 2 + y ** 2), 0, 1)
        arr = (np.array(self.img.convert("RGB"), np.float32) * v[..., None]).astype(np.uint8)
        self.img = Image.fromarray(arr).convert("RGBA")
    def base(self, t): return self.img.copy()

class Logo(Scene):
    def __init__(self, dur, cta="Commandez sur maison-lignee.fr", sub="Lien en bio"):
        super().__init__(dur); self.cta, self.sub = cta, sub
    def prepare(self):
        self.bgimg = Plain(0, IVOIRE); self.bgimg.prepare()
        self.logo = Image.open(os.path.join(REPO, "images", "logo-lignee.png")).convert("RGBA")
    def frame(self, t):
        img = self.bgimg.img.copy()
        a = ease((t - 0.1) / 1.0); s = 0.92 + 0.08 * a
        lw = int(760 * s); lh = int(self.logo.height * lw / self.logo.width)
        lg = self.logo.resize((lw, lh), Image.LANCZOS)
        lg.putalpha(lg.getchannel("A").point(lambda v: int(v * a)))
        img.alpha_composite(lg, ((W - lw) // 2, 620 - lh // 2 + int((1 - a) * 30)))
        draw_text(img, "Souvenirs faits main avec ses vêtements", 1010, font("italic", 50, 500), NUIT, t, 0.7, shadow=False)
        pill(img, self.cta, 1180, t, 1.1, font("sans", 40, 600), bg=NUIT)
        if self.sub:
            draw_text(img, self.sub, 1275, font("sans", 34, 500), OR_TEXTE, t, 1.4, shadow=False)
        return img.convert("RGB")

# helpers de texte réutilisables
def T(text, y, size=78, kind="serif", t_in=0.15, t_out=None, color=BLANC, w=None, anchor="center", shadow=True, maxw=880):
    f = font(kind, int(size * 1.18), w)
    return lambda img, t: draw_text(img, text, y, f, color, t, t_in, t_out, shadow=shadow, anchor_y=anchor, maxw=maxw)

def P(text, y, t_in=0.4, size=44, bg=OR, fg=BLANC, t_out=None):
    f = font("sans", size, 600)
    return lambda img, t: pill(img, text, y, t, t_in, f, bg, fg, t_out)

# ---------- musique ----------
def music(total, path, seed=0):
    sr = 44100; n = int(total * sr); out = np.zeros(n, np.float32)
    tt = np.arange(n) / sr
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    prog = [[48, 55, 64, 67, 71], [45, 52, 60, 64, 67], [41, 48, 57, 64, 69], [43, 50, 59, 62, 67]]  # Cmaj7 Am7 Fmaj7 G
    bar = 4.0
    for i in range(int(total / bar) + 2):
        ch = prog[(i + seed) % 4]; t0 = i * bar
        for m in ch:
            s0 = int(t0 * sr); s1 = min(n, int((t0 + bar + 2.5) * sr))
            if s0 >= n: break
            x = tt[s0:s1] - t0
            env = np.minimum(1, x / 1.2) * np.exp(-np.maximum(0, x - bar) / 0.9) * 0.9
            f = hz(m)
            tone = np.sin(2 * np.pi * f * x) + 0.25 * np.sin(2 * np.pi * 2 * f * x + 0.3) + 0.08 * np.sin(2 * np.pi * 3 * f * x)
            out[s0:s1] += (0.05 if m < 50 else 0.035) * env * tone
        # notes « piano » douces
        rng = np.random.default_rng(i + 7 * seed)
        for k in range(4):
            m = ch[2 + rng.integers(0, 3)] + 12
            st = t0 + k * 1.0 + 0.02
            s0 = int(st * sr); s1 = min(n, int((st + 2.6) * sr))
            if s0 >= n: break
            x = tt[s0:s1] - st; f = hz(m)
            env = (1 - np.exp(-x / 0.008)) * np.exp(-x / 0.7)
            out[s0:s1] += 0.05 * env * (np.sin(2 * np.pi * f * x) + 0.3 * np.sin(2 * np.pi * 2 * f * x) * np.exp(-x / 0.3))
    # réverbe simple
    for d, g in [(0.083, 0.3), (0.127, 0.25), (0.191, 0.2), (0.263, 0.15)]:
        k = int(d * sr); out[k:] += g * out[:-k]
    fade = np.minimum(1, tt / 1.0) * np.minimum(1, (total - tt) / 2.0)
    out *= np.clip(fade, 0, 1)
    out = out / (np.abs(out).max() + 1e-6) * 0.5
    st = np.stack([out, np.roll(out, 220)], 1)
    import wave
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((st * 32767).astype(np.int16).tobytes())

# ---------- montage ----------
def render(scenes, out, seed=0):
    global GRAD
    if GRAD is None: GRAD = gradient()
    starts = []; t = 0.0
    for s in scenes:
        starts.append(t); t += s.dur
    total = t + XF  # la dernière scène tient jusqu'au bout
    scenes[-1].dur += XF
    wav = out.replace(".mp4", ".wav"); music(total, wav, seed)
    nfr = int(round(total * FPS))
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-i", wav, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-profile:v", "high",
                            "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    active = set()
    for fi in range(nfr):
        gt = fi / FPS
        idx = [i for i, s in enumerate(scenes) if starts[i] <= gt < starts[i] + s.dur + (XF if i < len(scenes) - 1 else 0)]
        for i in idx:
            if i not in active: scenes[i].prepare(); active.add(i)
        for i in list(active):
            if i not in idx: scenes[i].release(); active.discard(i)
        main = idx[0]
        img = scenes[main].frame(gt - starts[main])
        if len(idx) > 1:
            nxt = idx[1]
            a = (gt - starts[nxt]) / XF
            img = Image.blend(img, scenes[nxt].frame(gt - starts[nxt]), max(0, min(1, a)))
        enc.stdin.write(img.tobytes())
        if fi % 60 == 0: print(f"  {out.split('/')[-1]} {fi}/{nfr}", flush=True)
    enc.stdin.close(); enc.wait(); os.remove(wav)
