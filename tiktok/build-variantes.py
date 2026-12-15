# 4 variantes TikTok « Se souvenir » (boutique), 1080x1920, 30 i/s, sans musique.
# Plans : videos/*.mp4 du site et vidéos Pexels (licence libre) téléchargées par identifiant.
# Usage : python3 tiktok/build-variantes.py [dossier_sortie] [A B C D]
import subprocess, os, sys, pathlib, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
SERIF = R + 'polices/cormorant-garamond.woff2'
ITAL = R + 'polices/cormorant-garamond-italique.woff2'
SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
CREME, OR = (250, 244, 232, 255), (214, 180, 120, 255)

# (plan, début, durée, lignes, style) ; style : 'hook', 'n', un chiffre (étape), 'end'
V = {
 'A-chemise': dict(
  fin=["Un coussin souvenir", "dans ses vêtements."], prix="Dès 69 €", question="Et vous, qu’avez-vous gardé ?",
  S=[
   ('rideaux-soleil', 0.3, 3.0, ["Sa chemise est", "toujours", "dans l’armoire."], 'hook'),
   (5708391, 4.0, 3.2, ["Vous ne la portez pas.", "Vous ne la donnez pas."], 'n'),
   ('photos-mains', 0.3, 3.2, ["Vous ouvrez la porte,", "parfois,", "juste pour la voir."], 'n'),
   ('couture-machine', 1.0, 3.0, ["Et si elle devenait", "un coussin ?"], 'n'),
   ('couture-gros-plan', 0.5, 3.4, ["Avec sa poche.", "Ses boutons.", "Son tissu."], 'n'),
   (6624500, 1.0, 3.4, ["Quelque chose", "à serrer contre soi."], 'n'),
   ('aube-champs', 8.0, 4.4, None, 'end'),
  ]),
 'B-3-idees': dict(
  fin=["Doudou, coussin, boîte :", "cousus dans ses vêtements."], prix="Doudou 99 € · Coussin 69 €", question="Enregistrez-la pour plus tard.",
  S=[
   ('brume-campagne', 0.3, 3.4, ["3 façons de garder", "les vêtements", "d’un proche disparu."], 'hook'),
   ('couture-machine', 1.0, 3.6, ["Un doudou", "taillé dans sa chemise.", "Pour les petits-enfants."], '1'),
   ('couture-gros-plan', 0.5, 3.6, ["Un coussin", "qui garde sa poche", "et ses boutons."], '2'),
   ('photos-boite', 1.0, 3.6, ["Une boîte en bois", "pour son écharpe,", "ses lettres, ses photos."], '3'),
   ('aube-champs', 2.0, 3.4, ["Rien ne presse.", "Gardez-les", "le temps qu’il faut."], 'n'),
   ('aube-champs', 8.0, 4.4, None, 'end'),
  ]),
 'C-comment': dict(
  fin=["Cousu à la main en France", "par une couturière partenaire."], prix="Retour offert en point relais", question="Une question ? Écrivez-nous.",
  S=[
   (5708391, 4.0, 3.2, ["Vous nous confiez", "sa chemise.", "Voici ce qu’elle devient."], 'hook'),
   ('photos-boite', 1.0, 3.4, ["Vous l’envoyez", "par colis suivi."], '1'),
   ('photos-mains', 0.3, 3.4, ["On vous envoie une photo", "dès qu’elle arrive."], '2'),
   ('couture-machine', 1.0, 3.6, ["Elle est cousue", "à la main, en France,", "par une couturière."], '3'),
   ('couture-gros-plan', 0.5, 3.4, ["Vous recevez des photos", "pendant la confection."], '4'),
   (6624500, 1.0, 3.8, ["Elle revient", "avec les tissus restants", "et une carte signée."], '5'),
   ('aube-champs', 8.0, 4.4, None, 'end'),
  ]),
 'D-petits-enfants': dict(
  fin=["Un doudou souvenir", "dans les vêtements de papi."], prix="Dès 99 €", question="Et chez vous, qui le garderait ?",
  S=[
   (6785798, 0.5, 3.2, ["Comment garder papi", "près d’un enfant", "de 5 ans ?"], 'hook'),
   ('photos-mains', 0.3, 3.2, ["Les photos,", "il les regarde.", "Puis il les range."], 'n'),
   ('couture-machine', 1.0, 3.2, ["Et si on cousait", "un doudou", "dans sa chemise ?"], 'n'),
   ('couture-gros-plan', 0.5, 3.2, ["Le tissu qu’il portait.", "Le bouton du col."], 'n'),
   (6624500, 1.0, 3.6, ["Quelque chose", "à serrer le soir,", "pour parler de lui."], 'n'),
   ('aube-champs', 8.0, 4.4, None, 'end'),
  ]),
}

CACHE = os.path.expanduser('~/.cache/lignee-pexels'); os.makedirs(CACHE, exist_ok=True)
def clip_path(c):
    if isinstance(c, str): return R + f'videos/{c}.mp4'
    p = f'{CACHE}/{c}.mp4'
    if not os.path.exists(p):
        subprocess.run(['curl', '-sL', '--fail', '-o', p, f'https://www.pexels.com/download/video/{c}/'], check=True)
    return p

def centre(d, t, f, y, fill):
    d.text(((W - d.textlength(t, font=f)) / 2, y), t, font=f, fill=fill)

def card(lines, style, v, path):
    if style == 'end':
        im = Image.new('RGBA', (W, H), (18, 14, 10, 150)); d = ImageDraw.Draw(im)
        logo = Image.open(R + 'images/monogramme-or.png').convert('RGBA'); logo.thumbnail((220, 220))
        im.alpha_composite(logo, ((W - logo.width) // 2, 520))
        f1 = ImageFont.truetype(SERIF, 130); f2 = ImageFont.truetype(ITAL, 64)
        f3 = ImageFont.truetype(SANS, 44); f4 = ImageFont.truetype(ITAL, 58); f5 = ImageFont.truetype(SANS, 46)
        centre(d, 'Lignée', f1, 780, (245, 236, 220, 255))
        centre(d, v['fin'][0], f2, 950, (235, 222, 200, 255))
        centre(d, v['fin'][1], f2, 1025, (235, 222, 200, 255))
        centre(d, v['prix'], f5, 1145, (245, 236, 220, 255))
        centre(d, v['question'], f4, 1240, OR)
        centre(d, 'maison-lignee.fr', f3, 1350, (245, 236, 220, 230))
        return im.save(path)
    size = 104 if style == 'hook' else 86
    f = ImageFont.truetype(SERIF if style == 'hook' else ITAL, size)
    num = style.isdigit()
    lh = int(size * 1.18); total = lh * len(lines) + (150 if num else 0)
    y0 = (H - total) // 2 - 120
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    band = Image.new('L', (W, H), 0)
    ImageDraw.Draw(band).rectangle((0, y0 - 110, W, y0 + total + 90), fill=135)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), band)
    sd = ImageDraw.Draw(sh); y = y0
    if num:
        fn = ImageFont.truetype(SERIF, 130)
        centre(sd, style, fn, y + 4, (0, 0, 0, 255)); centre(d, style, fn, y, OR)
        y += 150
    for i, t in enumerate(lines):
        centre(sd, t, f, y + i * lh + 4, (0, 0, 0, 255)); centre(d, t, f, y + i * lh, CREME)
    sh = sh.filter(ImageFilter.GaussianBlur(10)); sh.alpha_composite(im); sh.save(path)

def build(nom, v, out_dir, tmp):
    segs = []
    for i, (clip, st, du, lines, style) in enumerate(v['S']):
        png = f'{tmp}/{nom}-o{i}.png'; card(lines, style, v, png)
        vf = ("scale=-2:1920:flags=lanczos,crop=1080:1920,"
              "zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,"
              "eq=saturation=0.75:brightness=-0.06:contrast=1.03,colorbalance=rm=0.04:bm=-0.04,vignette=PI/5")
        if style == 'end': vf += ",gblur=sigma=14"
        out = f'{tmp}/{nom}-s{i}.mp4'
        fc = f"[0:v]{vf}[b];[1:v]format=rgba,fade=t=in:st=0.15:d=0.45:alpha=1[t];[b][t]overlay=0:0,format=yuv420p[v]"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(st), '-t', str(du), '-i', clip_path(clip),
                        '-loop', '1', '-t', str(du), '-i', png, '-filter_complex', fc, '-map', '[v]', '-r', '30',
                        '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', out], check=True)
        segs.append((out, du))
    X = 0.4; inputs = []
    for s, _ in segs: inputs += ['-i', s]
    fc = ''; prev = '[0:v]'; off = 0
    for i in range(1, len(segs)):
        off += segs[i - 1][1] - X
        fc += f"{prev}[{i}:v]xfade=transition=fade:duration={X}:offset={off:.2f}[x{i}];"; prev = f'[x{i}]'
    total = sum(d for _, d in segs) - X * (len(segs) - 1)
    fc += f"{prev}fade=t=in:st=0:d=0.3,fade=t=out:st={total-0.6:.2f}:d=0.6[v]"
    dest = f'{out_dir}/lignee-tiktok-{nom}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}', '-i',
                    'anullsrc=r=44100:cl=stereo', '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a',
                    '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dest], check=True)
    print(f'{dest}  {total:.1f} s')

if __name__ == '__main__':
    out_dir = sys.argv[1] if len(sys.argv) > 1 else R + 'tiktok'
    choix = sys.argv[2:]
    os.makedirs(out_dir, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for nom, v in V.items():
            if not choix or nom.split('-')[0] in choix: build(nom, v, out_dir, tmp)
