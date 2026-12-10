"""Montage des vidéos TikTok Lignée (1080x1920, 30 i/s).

Usage : python3 tiktok/build.py [chemise|noel|transmission|etapes ...]
Plans : vidéos du dossier videos/ ou identifiants Pexels (licence libre),
téléchargés à la volée dans ~/.cache/lignee-pexels.
Les vidéos sortent sans musique : le son s'ajoute dans TikTok.
"""
import subprocess, os, sys, tempfile, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
OUT = R + 'tiktok/'
SERIF = R + 'polices/cormorant-garamond.woff2'
ITAL = R + 'polices/cormorant-garamond-italique.woff2'
SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
CACHE = os.path.expanduser('~/.cache/lignee-pexels')

# Chaque variante : liste de (plan, début, durée, lignes, style) puis la carte de fin.
V = {
 # 1. Seconde personne : l'armoire, la chemise, le fauteuil.
 'chemise': dict(plans=[
   (6918039, 5.0, 3.0, ["Vous avez gardé", "sa chemise", "à carreaux."], 'hook'),
   (5227354, 2.0, 3.2, ["Celle du dimanche.", "Vous n’arrivez", "ni à la donner,", "ni à la ranger."], 'n'),
   ('photos-mains', 0.3, 3.4, ["Alors elle attend", "au fond de l’armoire."], 'n'),
   ('couture-machine', 1.0, 3.4, ["Et si elle devenait", "un coussin ?"], 'n'),
   ('couture-gros-plan', 0.5, 3.8, ["Avec ses boutons.", "Sa poche.", "Ses carreaux."], 'n'),
   ('rideaux-soleil', 0.5, 3.8, ["Posé sur son fauteuil.", "Comme une présence."], 'n'),
  ], fin=["Ses vêtements", "deviennent un souvenir."], prix="Coussin dès 69 €  ·  Doudou dès 99 €",
  question="Et vous, qu’avez-vous gardé ?"),

 # 2. Saisonnier : le premier Noël sans elle.
 'noel': dict(plans=[
   (10312216, 6.0, 3.0, ["Le premier Noël", "sans elle."], 'hook'),
   ('rideaux-soleil', 0.5, 3.0, ["Sa chaise,", "à table."], 'n'),
   ('photos-boite', 1.0, 3.4, ["Son gilet, encore", "dans l’armoire."], 'n'),
   ('couture-machine', 1.0, 3.4, ["Cette année,", "il peut retrouver", "une place parmi vous."], 'n'),
   ('couture-gros-plan', 0.5, 3.6, ["Un coussin cousu", "dans son gilet.", "À la main, en France."], 'n'),
   (6785798, 4.0, 3.8, ["Pour garder", "un peu d’elle", "tout près."], 'n'),
  ], fin=["Ses vêtements", "deviennent un souvenir."], prix="Coussin dès 69 €  ·  Doudou dès 99 €",
  question="Pensez à ceux qui passent ce Noël sans quelqu’un."),

 # 3. Transmission : les petits-enfants (le sens du nom Lignée).
 'transmission': dict(plans=[
   ('photos-mains', 0.3, 3.4, ["Vos enfants", "ne se souviendront pas", "de sa voix."], 'hook'),
   (5708391, 1.0, 3.2, ["Ni de ses histoires.", "Ni de ses mains", "sur le volant."], 'n'),
   ('photos-boite', 1.0, 3.2, ["Mais ils peuvent", "garder quelque chose", "de lui."], 'n'),
   ('couture-machine', 1.0, 3.0, ["Son pull", "devient un doudou."], 'n'),
   ('couture-gros-plan', 0.5, 3.4, ["Avec ses mailles.", "Ses couleurs."], 'n'),
   (6785798, 4.0, 3.8, ["Un grand-père", "qu’on serre fort", "avant de dormir."], 'n'),
  ], fin=["Un doudou cousu", "dans ses vêtements."], prix="Doudou dès 99 €  ·  79 € le suivant",
  question="Et vous, que voulez-vous leur transmettre ?"),

 # 4. Rassurer : comment ça se passe, en quatre étapes.
 'etapes': dict(plans=[
   ('brume-campagne', 0.3, 3.0, ["Ses vêtements dorment", "dans un carton", "depuis des mois ?"], 'hook'),
   ('photos-boite', 1.0, 3.6, ["1.", "Vous choisissez une chemise,", "un pull, une robe."], 'n'),
   ('couture-machine', 1.0, 3.6, ["2.", "Une couturière partenaire", "coud à la main, en France."], 'n'),
   ('couture-gros-plan', 0.5, 3.6, ["3.", "Vous recevez des photos", "pendant la confection."], 'n'),
   ('photos-mains', 0.3, 3.8, ["4.", "Le souvenir arrive", "avec les tissus restants", "et une carte signée."], 'n'),
   ('rideaux-soleil', 0.5, 3.2, ["Rien à payer", "avant notre confirmation."], 'n'),
  ], fin=["Coussin, doudou, cadre,", "boîte à souvenirs."], prix="Coussin 69 €  ·  Doudou 99 €  ·  Cadre 69 €",
  question="Enregistrez-la pour plus tard."),
}


def clip_path(c):
    if isinstance(c, str):
        return R + f'videos/{c}.mp4'
    os.makedirs(CACHE, exist_ok=True)
    p = f'{CACHE}/{c}.mp4'
    if not os.path.exists(p):
        subprocess.run(['curl', '-sL', '--fail', '-o', p, f'https://www.pexels.com/download/video/{c}/'], check=True)
    return p


def centre(d, t, f, y, fill):
    w = d.textlength(t, font=f)
    d.text(((W - w) / 2, y), t, font=f, fill=fill)


def carte_fin(cfg, path):
    im = Image.new('RGBA', (W, H), (18, 14, 10, 160)); d = ImageDraw.Draw(im)
    logo = Image.open(R + 'images/monogramme-or.png').convert('RGBA'); logo.thumbnail((200, 200))
    im.alpha_composite(logo, ((W - logo.width) // 2, 480))
    f1 = ImageFont.truetype(SERIF, 130); f2 = ImageFont.truetype(ITAL, 62)
    f3 = ImageFont.truetype(SANS, 40); f4 = ImageFont.truetype(ITAL, 52); f5 = ImageFont.truetype(SANS, 44)
    centre(d, 'Lignée', f1, 720, (245, 236, 220, 255))
    y = 890
    for l in cfg['fin']:
        centre(d, l, f2, y, (235, 222, 200, 255)); y += 74
    centre(d, cfg['prix'], f3, y + 40, (214, 180, 120, 255))
    # question sur une ou deux lignes
    q = cfg['question']
    if d.textlength(q, font=f4) > W - 160:
        mots = q.split(); m = len(mots) // 2
        q = [' '.join(mots[:m]), ' '.join(mots[m:])]
    else:
        q = [q]
    y += 150
    for l in q:
        centre(d, l, f4, y, (235, 222, 200, 255)); y += 66
    centre(d, 'maison-lignee.fr', f5, y + 40, (245, 236, 220, 235))
    im.save(path)


def carte(lines, style, path):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    size = 112 if style == 'hook' else 86
    police = SERIF if style == 'hook' else ITAL
    f = ImageFont.truetype(police, size)
    # rester dans la zone sûre de TikTok (interface à droite et en bas)
    while max(d.textlength(t, font=f) for t in lines) > 860:
        size -= 4; f = ImageFont.truetype(police, size)
    lh = int(size * 1.18); total = lh * len(lines); y0 = (H - total) // 2 - 140
    band = Image.new('L', (W, H), 0)
    ImageDraw.Draw(band).rectangle((0, y0 - 110, W, y0 + total + 90), fill=140)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), band)
    sd = ImageDraw.Draw(sh)
    for i, t in enumerate(lines):
        ff = ImageFont.truetype(SANS, 60) if t.endswith('.') and t[:-1].isdigit() else f
        col = (214, 180, 120, 255) if ff is not f else (250, 244, 232, 255)
        w = d.textlength(t, font=ff); x = (W - w) / 2; y = y0 + i * lh + (14 if ff is not f else 0)
        sd.text((x, y + 4), t, font=ff, fill=(0, 0, 0, 255))
        d.text((x, y), t, font=ff, fill=col)
    sh = sh.filter(ImageFilter.GaussianBlur(10))
    sh.alpha_composite(im); sh.save(path)


def build(nom):
    cfg = V[nom]
    fond = (10312216, 20.0) if nom == 'noel' else ('aube-champs', 8.0)
    plans = cfg['plans'] + [(fond[0], fond[1], 4.6, None, 'end')]
    tmp = tempfile.mkdtemp(prefix=f'tiktok-{nom}-')
    segs = []
    for i, (clip, st, du, lines, style) in enumerate(plans):
        png = f'{tmp}/o{i}.png'
        if style == 'end':
            carte_fin(cfg, png)
        else:
            carte(lines, style, png)
        vf = ("scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,"
              "zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,"
              "eq=saturation=0.75:brightness=-0.06:contrast=1.03,colorbalance=rm=0.04:bm=-0.04,vignette=PI/5")
        if style == 'end':
            vf += ",gblur=sigma=14"
        # l'accroche est lisible dès la première image (pas de fondu)
        fade = '' if style == 'hook' else ',fade=t=in:st=0.15:d=0.45:alpha=1'
        out = f'{tmp}/s{i}.mp4'
        fc = f"[0:v]{vf}[b];[1:v]format=rgba{fade}[t];[b][t]overlay=0:0,format=yuv420p[v]"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(st), '-t', str(du), '-i', clip_path(clip),
                        '-loop', '1', '-t', str(du), '-i', png, '-filter_complex', fc, '-map', '[v]', '-r', '30',
                        '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', out], check=True)
        segs.append((out, du))
    X = 0.4
    inputs = []
    for s, _ in segs:
        inputs += ['-i', s]
    fc = ''; prev = '[0:v]'; off = 0
    for i in range(1, len(segs)):
        off += segs[i - 1][1] - X
        fc += f"{prev}[{i}:v]xfade=transition=fade:duration={X}:offset={off:.2f}[x{i}];"; prev = f'[x{i}]'
    total = sum(d for _, d in segs) - X * (len(segs) - 1)
    fc += f"{prev}fade=t=out:st={total - 0.6:.2f}:d=0.6[v]"
    dest = OUT + f'lignee-tiktok-{nom}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}',
                    '-i', 'anullsrc=r=44100:cl=stereo', '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a',
                    '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dest], check=True)
    print(nom, f'{total:.1f} s', dest)


if __name__ == '__main__':
    for n in (sys.argv[1:] or V):
        build(n)
