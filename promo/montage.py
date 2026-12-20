#!/usr/bin/env python3
"""Monte les 4 vidéos promotionnelles Lignée (1080x1920, 25 i/s).
Matière : vidéos Pexels du site (videos/) et photos produits (images/souvenirs/)."""
import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SITE = "/home/user/LIGNEE"
SCR = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(SITE, "promo")
TMP = os.path.join(SCR, "tmp")
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)

W, H, FPS, XF = 1080, 1920, 25, 0.6
NUIT, IVOIRE, OR, ORT = (27, 42, 65), (245, 241, 232), (184, 155, 94), (125, 100, 49)
SERIF = os.path.join(SCR, "cormorant-garamond-500.ttf")
SERIF_I = os.path.join(SCR, "cormorant-garamond-italique-500.ttf")
SANS = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"
SANS_SB = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"


def font(p, s): return ImageFont.truetype(p, s)


def wrap(draw, text, f, maxw):
    lines = []
    for para in text.split("\n"):
        cur = ""
        for w in para.split(" "):
            t = (cur + " " + w).strip()
            if draw.textlength(t, font=f) <= maxw: cur = t
            else: lines.append(cur); cur = w
        lines.append(cur)
    return lines


def text_layer(blocks, path, on_dark=True, y_center=860):
    """blocks: list of (text, fontpath, size, color, gap_after)."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    laid, total = [], 0
    for text, fp, size, color, gap in blocks:
        f = font(fp, size)
        ls = wrap(d, text, f, 900)
        lh = int(size * 1.18)
        laid.append((ls, f, lh, color, gap)); total += lh * len(ls) + gap
    y = y_center - total // 2
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sd = ImageDraw.Draw(shadow)
    for ls, f, lh, color, gap in laid:
        for l in ls:
            x = (W - d.textlength(l, font=f)) / 2
            if on_dark: sd.text((x, y + 3), l, font=f, fill=(0, 0, 0, 190))
            d.text((x, y), l, font=f, fill=color)
            y += lh
        y += gap
    if on_dark:
        shadow = shadow.filter(ImageFilter.GaussianBlur(10))
        img = Image.alpha_composite(shadow, img)
    img.save(path)


def grad(path):
    """Voile sombre pour lire le texte sur la vidéo."""
    img = Image.new("RGBA", (W, H))
    px = img.load()
    for y in range(H):
        a = int(70 + 90 * max(0.0, 1 - abs(y - 880) / 960) ** 1.5)
        for x in range(W): px[x, y] = (12, 18, 30, a)
    img.save(path)


GRAD = os.path.join(TMP, "grad.png")
if not os.path.exists(GRAD): grad(GRAD)


def logo_layer(path, y=1480, dark=False):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    lg = Image.open(os.path.join(SITE, "images/monogramme-or.png")).convert("RGBA")
    lg.thumbnail((150, 150))
    img.paste(lg, ((W - lg.width) // 2, y - lg.height - 20), lg)
    d = ImageDraw.Draw(img)
    f = font(SERIF, 64)
    t = "Lignée"
    d.text(((W - d.textlength(t, font=f)) / 2, y), t, font=f, fill=NUIT if dark else IVOIRE)
    img.save(path)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(" ".join(cmd)); print(r.stderr[-2000:]); sys.exit(1)


ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(FPS)]


def scene_video(name, src, dur, blocks, start=0.0, speed=1.0):
    txt = os.path.join(TMP, name + ".png"); text_layer(blocks, txt)
    out = os.path.join(TMP, name + ".mp4")
    vf = (f"[0:v]setpts=PTS/{speed},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
          f"eq=saturation=0.85,fps={FPS},trim=0:{dur},setpts=PTS-STARTPTS[v];"
          f"[v][1:v]overlay[g];[2:v]format=rgba,fade=in:st=0.35:d=0.7:alpha=1[t];[g][t]overlay=shortest=1[o]")
    run(["ffmpeg", "-y", "-v", "error", "-ss", str(start), "-stream_loop", "-1", "-i", os.path.join(SITE, "videos", src),
         "-loop", "1", "-t", str(dur), "-i", GRAD, "-loop", "1", "-t", str(dur), "-i", txt,
         "-filter_complex", vf, "-map", "[o]", "-t", str(dur)] + ENC + [out])
    return out, dur


def scene_photo(name, img, dur, blocks):
    """Photo produit sur fond ivoire, léger zoom, texte dessous."""
    bg = Image.new("RGB", (W, H), IVOIRE)
    d = ImageDraw.Draw(bg)
    bgp = os.path.join(TMP, name + "_bg.png"); bg.save(bgp)
    photo = Image.open(os.path.join(SITE, "images/souvenirs", img)).convert("RGB").resize((1800, 1800), Image.LANCZOS)
    pp = os.path.join(TMP, name + "_ph.png"); photo.save(pp)
    txt = os.path.join(TMP, name + ".png"); text_layer(blocks, txt, on_dark=False, y_center=1420)
    out = os.path.join(TMP, name + ".mp4")
    n = int(dur * FPS)
    vf = (f"[1:v]zoompan=z='1.0+0.06*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=960x960:fps={FPS}[p];"
          f"[0:v][p]overlay=60:170[a];[2:v]format=rgba,fade=in:st=0.3:d=0.6:alpha=1[t];[a][t]overlay[o]")
    run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-t", str(dur), "-i", bgp, "-i", pp,
         "-loop", "1", "-t", str(dur), "-i", txt, "-filter_complex", vf, "-map", "[o]", "-t", str(dur)] + ENC + [out])
    return out, dur


def scene_card(name, dur, blocks):
    """Carte de fin : fond nuit, logo, message, adresse."""
    bg = Image.new("RGB", (W, H), NUIT); bgp = os.path.join(TMP, name + "_bg.png"); bg.save(bgp)
    lg = os.path.join(TMP, name + "_logo.png"); logo_layer(lg, y=560)
    txt = os.path.join(TMP, name + ".png"); text_layer(blocks, txt, on_dark=False, y_center=1060)
    out = os.path.join(TMP, name + ".mp4")
    vf = ("[1:v]format=rgba,fade=in:st=0.2:d=0.7:alpha=1[l];[0:v][l]overlay[a];"
          "[2:v]format=rgba,fade=in:st=0.7:d=0.7:alpha=1[t];[a][t]overlay[o]")
    run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-t", str(dur), "-i", bgp, "-loop", "1", "-t", str(dur), "-i", lg,
         "-loop", "1", "-t", str(dur), "-i", txt, "-filter_complex", vf, "-map", "[o]", "-t", str(dur)] + ENC + [out])
    return out, dur


def assemble(title, scenes):
    inputs, fc, prev, acc = [], [], "0:v", 0.0
    for i, (p, d) in enumerate(scenes):
        inputs += ["-i", p]
        if i == 0: acc = d; continue
        off = acc - XF
        lab = f"x{i}"
        fc.append(f"[{prev}][{i}:v]xfade=transition=fade:duration={XF}:offset={off:.3f}[{lab}]")
        prev, acc = lab, off + d
    fc.append(f"[{prev}]fade=out:st={acc-0.5:.3f}:d=0.5[vout]")
    out = os.path.join(OUT, title + ".mp4")
    run(["ffmpeg", "-y", "-v", "error"] + inputs +
        ["-f", "lavfi", "-t", f"{acc:.3f}", "-i", "anullsrc=r=44100:cl=stereo",
         "-filter_complex", ";".join(fc), "-map", "[vout]", "-map", f"{len(scenes)}:a",
         "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-r", str(FPS),
         "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-shortest", out])
    # vignette
    run(["ffmpeg", "-y", "-v", "error", "-ss", "2", "-i", out, "-frames:v", "1", "-q:v", "3", out[:-4] + ".jpg"])
    print(f"{out}  {acc:.1f} s")


# Raccourcis de texte
def T(t, s=96, c=IVOIRE, gap=24): return (t, SERIF, s, c, gap)
def I(t, s=96, c=IVOIRE, gap=24): return (t, SERIF_I, s, c, gap)
def S(t, s=40, c=IVOIRE, gap=18): return (t, SANS, s, c, gap)
def P(t, s=84, c=NUIT, gap=18): return (t, SERIF, s, c, gap)       # titre sous photo
def PS(t, s=40, c=ORT, gap=12): return (t, SANS_SB, s, c, gap)     # prix sous photo


def end(name, line):
    return scene_card(name, 4.2, [
        I(line, 70, IVOIRE, 46),
        S("Cousu à la main en France", 38, (217, 185, 127), 12),
        S("par une couturière partenaire", 38, (217, 185, 127), 70),
        ("maison-lignee.fr", SANS_SB, 52, IVOIRE, 0)])


VIDEOS = {
    # 1. Le doudou : de la chemise au doudou
    "1-doudou-sa-chemise": lambda: [
        scene_video("v1a", "photos-mains.mp4", 3.2, [I("Il reste ses photos.", 104, gap=10), I("Et ses vêtements.", 104)]),
        scene_video("v1b", "couture-gros-plan.mp4", 3.4, [T("Et si vous les gardiez", 96, gap=0), T("contre vous ?", 96)], start=0.5),
        scene_video("v1c", "couture-machine.mp4", 3.4, [T("Une couturière", 92, gap=0), T("les transforme,", 92, gap=0), T("en France.", 92)], start=1),
        scene_photo("v1d", "doudou.webp", 3.8, [P("Un doudou fait", gap=0), P("de son pull."), PS("DOUDOU SOUVENIR · 99 €")]),
        end("v1e", "Un souvenir à serrer fort."),
    ],
    # 2. La gamme : que faire de ses vêtements ?
    "2-que-faire-de-ses-vetements": lambda: [
        scene_video("v2a", "rideaux-soleil.mp4", 3.6, [I("Que faire des vêtements", 92, gap=0), I("d'un proche disparu ?", 92)]),
        scene_photo("v2b", "doudou.webp", 2.6, [P("Un doudou"), PS("99 €")]),
        scene_photo("v2c", "coussin.webp", 2.6, [P("Un coussin"), PS("69 €")]),
        scene_photo("v2d", "cadre.webp", 2.6, [P("Un cadre avec sa photo"), PS("69 €")]),
        scene_photo("v2e", "boite.webp", 2.6, [P("Une boîte à souvenirs"), PS("149 €")]),
        end("v2f", "Ses vêtements deviennent des souvenirs."),
    ],
    # 3. Comment ça marche
    "3-comment-ca-marche": lambda: [
        scene_video("v3a", "aube-champs.mp4", 3.0, [T("Un souvenir cousu", 100, gap=0), T("dans ses vêtements."), S("Comment ça marche ?", 46)]),
        scene_video("v3b", "photos-boite.mp4", 3.4, [("1", SERIF, 150, (217, 185, 127), 0), T("Vous choisissez", 92, gap=0), T("sur le site."), S("Doudou, coussin, cadre, boîte")]),
        scene_video("v3c", "couture-gros-plan.mp4", 3.4, [("2", SERIF, 150, (217, 185, 127), 0), T("Vous nous confiez", 92, gap=0), T("ses vêtements.")], start=2),
        scene_video("v3d", "couture-machine.mp4", 3.4, [("3", SERIF, 150, (217, 185, 127), 0), T("La couturière coud.", 92), S("Vous recevez des photos", 44, gap=6), S("pendant la confection", 44)], start=4),
        scene_photo("v3e", "coussin.webp", 3.6, [P("Votre souvenir arrive", 76, gap=0), P("avec les tissus restants.", 76), PS("RETOUR EN POINT RELAIS INCLUS")]),
        end("v3f", "Rien n'est dû avant notre confirmation."),
    ],
    # 4. Émotion : la chemise dans l'armoire
    "4-la-chemise-dans-l-armoire": lambda: [
        scene_video("v4a", "brume-campagne.mp4", 3.2, [I("Il n'est plus là.", 112)]),
        scene_video("v4b", "rideaux-soleil.mp4", 3.4, [T("Sa chemise est restée", 92, gap=0), T("dans l'armoire.")], start=3),
        scene_photo("v4c", "coussin.webp", 3.2, [P("Aujourd'hui,", gap=0), P("c'est un coussin.")]),
        scene_photo("v4d", "cadre.webp", 3.2, [P("Et un cadre", gap=0), P("pour sa photo.")]),
        end("v4e", "Garder un peu de lui à la maison."),
    ],
    # 5. Chaque souvenir est unique
    "5-chaque-souvenir-est-unique": lambda: [
        scene_video("v5a", "couture-gros-plan.mp4", 3.2, [I("Chaque souvenir", 108, gap=0), I("est unique.", 108)], start=1),
        scene_video("v5b", "photos-mains.mp4", 3.4, [T("Ses couleurs.", 96, gap=0), T("Ses motifs.", 96, gap=0), T("Son usure.", 96)]),
        scene_video("v5c", "couture-machine.mp4", 3.4, [T("Une couturière.", 96, gap=0), T("Une pièce à la fois.", 96)], start=2),
        scene_photo("v5d", "doudou.webp", 3.4, [P("Aucun autre doudou", gap=0), P("ne lui ressemble.")]),
        scene_photo("v5e", "coussin.webp", 3.6, [P("Vous validez le projet", 76, gap=0), P("avant la première coupe.", 76), PS("PHOTOS PENDANT LA CONFECTION")]),
        end("v5f", "Il n'en existera qu'un."),
    ],
}

if __name__ == "__main__":
    only = sys.argv[2:] or list(VIDEOS)
    for k in only: assemble(k, VIDEOS[k]())
