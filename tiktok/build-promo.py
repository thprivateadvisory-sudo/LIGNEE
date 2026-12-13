"""4 TikTok promotionnels Lignée (univers Se souvenir), à publier le dimanche 20 décembre 2026.
Usage : python3 tiktok/build-promo.py [chemise|doudou|etapes|noel]
Plans : vidéos Pexels (licence libre) du dossier videos/ ou téléchargées par identifiant,
photos produits du site (images/souvenirs). Piste audio muette : ajouter le son dans TikTok.
"""
import subprocess, os, sys, pathlib, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter
R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
OUT = R + 'tiktok/'
SERIF = R + 'polices/cormorant-garamond.woff2'; ITAL = R + 'polices/cormorant-garamond-italique.woff2'; SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
CTA = 'Lien dans la bio'

# (clip, début, durée, lignes, style) ; clip = nom local, id Pexels, ou 'img:doudou'
VIDEOS = {
 'chemise': (
  [('rideaux-soleil', 0.3, 3.2, ["Sa chemise du dimanche", "est toujours", "dans l'armoire."], 'hook'),
   ('photos-mains', 0.3, 3.0, ["Vous n'arrivez pas", "à la donner."], 'n'),
   ('couture-machine', 1.0, 3.2, ["Et si elle devenait", "un coussin ?"], 'n'),
   ('img:coussin', 0, 3.8, ["Ses boutons. Sa poche.", "Ses carreaux."], 'prod'),
   ('couture-gros-plan', 0.5, 3.6, ["Cousu à la main en France", "par une couturière partenaire."], 'n'),
   ('img:coussin', 0, 3.6, ["Coussin souvenir", "69 €", "Les tissus restants", "vous sont rendus."], 'prix'),
   ('aube-champs', 8.0, 4.2, ("Un coussin pour le garder", "tout près de vous."), 'end')],
  'Sa chemise dort dans l\'armoire depuis des mois. On peut la garder autrement 🤍 Coussin souvenir cousu à la main en France, 69 €. Lien dans la bio.\n#deuil #souvenir #coussinsouvenir #chemise #faitmain #papa #lignee'),
 'doudou': (
  [('6785798', 1.0, 3.4, ["Il ne connaîtra pas", "son grand-père."], 'hook'),
   ('photos-boite', 1.0, 3.2, ["Mais il pourra s'endormir", "contre son pull."], 'n'),
   ('couture-machine', 2.0, 3.2, ["On coud un doudou", "dans les vêtements", "de celui qui est parti."], 'n'),
   ('img:doudou', 0, 3.8, ["Une poche, des boutons,", "un prénom brodé."], 'prod'),
   ('couture-gros-plan', 0.5, 3.4, ["Cousu à la main en France."], 'n'),
   ('img:doudou', 0, 3.8, ["Doudou souvenir", "99 €", "79 € le suivant :", "un pour chaque petit-enfant."], 'prix'),
   ('aube-champs', 8.0, 4.2, ("Pour qu'il grandisse", "un peu avec lui."), 'end')],
  'Un doudou cousu dans le pull de papi, pour les petits-enfants qui ne l\'ont pas connu 🤍 99 €, puis 79 € le suivant. Lien dans la bio.\n#deuil #doudou #doudousouvenir #grandpere #souvenir #faitmain #lignee'),
 'etapes': (
  [('img:doudou', 0, 3.2, ["Comment un pull", "devient un doudou."], 'hook'),
   ('6918039', 1.0, 3.6, ["1. Vous commandez", "sur maison-lignee.fr."], 'n'),
   ('photos-boite', 2.0, 3.8, ["2. Vous nous envoyez", "ses vêtements en envoi suivi.", "Photo à leur arrivée."], 'n'),
   ('couture-machine', 3.0, 3.8, ["3. On vous prévient", "avant chaque coupe."], 'n'),
   ('couture-gros-plan', 1.0, 3.8, ["4. Il vous revient avec", "les tissus restants", "et une carte signée", "par la couturière."], 'n'),
   ('img:coussin', 0, 3.6, ["Doudou souvenir 99 €", "Coussin souvenir 69 €", "Cousus à la main en France."], 'prod'),
   ('aube-champs', 8.0, 4.2, ("Rien ne se perd", "de ce qu'il portait."), 'end')],
  'Comment ça se passe, étape par étape. Vos vêtements ne sont jamais coupés sans vous prévenir 🤍 Lien dans la bio.\n#deuil #doudousouvenir #coussinsouvenir #faitmain #couture #souvenir #lignee'),
 'noel': (
  [('10312216', 3.0, 3.4, ["Le premier Noël", "sans lui."], 'hook'),
   ('6624500', 1.0, 3.4, ["Pour votre mère,", "c'est le plus dur."], 'n'),
   ('photos-mains', 0.5, 3.4, ["Offrez-lui", "un peu de lui."], 'n'),
   ('img:coussin', 0, 3.8, ["Un coussin", "dans sa chemise."], 'prod'),
   ('img:doudou', 0, 3.8, ["Un doudou", "dans son pull.", "Une date brodée."], 'prod'),
   ('couture-gros-plan', 0.5, 3.6, ["Il n'arrivera peut-être pas", "pour le 25.", "Il restera bien après."], 'n'),
   ('10312216', 12.0, 4.2, ("Un cadeau qui le garde", "à vos côtés."), 'end')],
  'Le premier Noël sans lui. Un coussin ou un doudou cousu dans ses vêtements, pour celle qui en a le plus besoin 🤍 Le délai est confirmé à la commande. Lien dans la bio.\n#noel #deuil #premiernoel #souvenir #cadeau #coussinsouvenir #lignee'),
}

CACHE = os.path.expanduser('~/.cache/lignee-pexels'); os.makedirs(CACHE, exist_ok=True)
def clip_path(c):
    if not c.isdigit(): return R + f'videos/{c}.mp4'
    p = f'{CACHE}/{c}.mp4'
    if not os.path.exists(p):
        subprocess.run(['curl', '-sL', '--fail', '-o', p, f'https://www.pexels.com/download/video/{c}/'], check=True)
    return p

def centre(d, t, f, y, fill):
    w = d.textlength(t, font=f); d.text(((W - w) / 2, y), t, font=f, fill=fill)

def card(lines, style, path):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if style == 'end':
        im = Image.new('RGBA', (W, H), (18, 14, 10, 150)); d = ImageDraw.Draw(im)
        logo = Image.open(R + 'images/monogramme-or.png').convert('RGBA'); logo.thumbnail((220, 220))
        im.alpha_composite(logo, ((W - logo.width) // 2, 540))
        f1 = ImageFont.truetype(SERIF, 130); f2 = ImageFont.truetype(ITAL, 64); f3 = ImageFont.truetype(SANS, 44); f4 = ImageFont.truetype(SANS, 46)
        centre(d, 'Lignée', f1, 800, (245, 236, 220, 255))
        centre(d, lines[0], f2, 975, (235, 222, 200, 255))
        centre(d, lines[1], f2, 1050, (235, 222, 200, 255))
        # bouton d'appel à l'action
        tw = d.textlength(CTA, font=f4); bx0, bx1 = (W - tw) / 2 - 50, (W + tw) / 2 + 50
        d.rounded_rectangle((bx0, 1175, bx1, 1275), radius=50, fill=(214, 180, 120, 255))
        centre(d, CTA, f4, 1199, (24, 18, 12, 255))
        centre(d, 'maison-lignee.fr', f3, 1330, (245, 236, 220, 230))
        return im.save(path)
    prod = style in ('prod', 'prix')
    if style == 'prix':
        fonts = [ImageFont.truetype(ITAL, 80), ImageFont.truetype(SERIF, 150)] + [ImageFont.truetype(ITAL, 66)] * 4
    else:
        size = 104 if style == 'hook' else 88
        fonts = [ImageFont.truetype(SERIF if style == 'hook' else ITAL, size)] * len(lines)
    lhs = [int(f.size * 1.18) for f in fonts[:len(lines)]]
    total = sum(lhs)
    y0 = 1430 if prod else (H - total) // 2 - 120
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    band = Image.new('L', (W, H), 0); bd = ImageDraw.Draw(band)
    bd.rectangle((0, y0 - 110, W, y0 + total + 90), fill=150 if prod else 135)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), sh, band); sd = ImageDraw.Draw(sh)
    y = y0
    for t, f, lh in zip(lines, fonts, lhs):
        w = d.textlength(t, font=f); x = (W - w) / 2
        col = (226, 194, 134, 255) if (style == 'prix' and f.size == 150) else (250, 244, 232, 255)
        sd.text((x, y + 4), t, font=f, fill=(0, 0, 0, 255)); d.text((x, y), t, font=f, fill=col)
        y += lh
    sh = sh.filter(ImageFilter.GaussianBlur(10)); sh.alpha_composite(im); sh.save(path)

def still(name, path):
    """Photo produit carrée sur fond flou de la même photo, au format 9:16."""
    src = Image.open(R + f'images/souvenirs/{name}.webp').convert('RGB')
    bg = src.resize((H, H), Image.LANCZOS).crop(((H - W) // 2, 0, (H - W) // 2 + W, H)).filter(ImageFilter.GaussianBlur(40))
    bg = Image.blend(bg, Image.new('RGB', (W, H), (14, 10, 7)), 0.45)
    fg = src.resize((1000, 1000), Image.LANCZOS)
    bg.paste(fg, (40, 330)); bg.save(path, quality=95)

def build(key):
    S, legende = VIDEOS[key]
    tmp = tempfile.mkdtemp(prefix=f'lignee-{key}-')
    segs = []
    for i, (clip, st, du, lines, style) in enumerate(S):
        png = f'{tmp}/o{i}.png'; card(lines, style, png); out = f'{tmp}/s{i}.mp4'
        grade = "eq=saturation=0.8:brightness=-0.04:contrast=1.03,colorbalance=rm=0.04:bm=-0.04,vignette=PI/5"
        if clip.startswith('img:'):
            jpg = f'{tmp}/p{i}.jpg'; still(clip[4:], jpg)
            n = int(du * 30)
            src = ['-loop', '1', '-t', str(du), '-i', jpg]
            vf = (f"scale=2160:3840,zoompan=z='1+0.0012*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1080x1920:fps=30,"
                  "eq=saturation=0.92:brightness=-0.02,vignette=PI/6")
        else:
            src = ['-ss', str(st), '-t', str(du), '-i', clip_path(clip)]
            vf = (f"scale=-2:1920:flags=lanczos,crop=1080:1920:(iw-ow)/2:0,"
                  f"zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,{grade}")
        if style == 'end': vf += ",gblur=sigma=14"
        fc = f"[0:v]{vf}[b];[1:v]format=rgba,fade=t=in:st=0.15:d=0.45:alpha=1[t];[b][t]overlay=0:0,format=yuv420p[v]"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *src, '-loop', '1', '-t', str(du), '-i', png,
                        '-filter_complex', fc, '-map', '[v]', '-t', str(du), '-r', '30', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', out], check=True)
        segs.append((out, du))
    X = 0.4; inputs = []
    for s, _ in segs: inputs += ['-i', s]
    fc = ''; prev = '[0:v]'; off = 0
    for i in range(1, len(segs)):
        off += segs[i - 1][1] - X
        fc += f"{prev}[{i}:v]xfade=transition=fade:duration={X}:offset={off:.2f}[x{i}];"; prev = f'[x{i}]'
    total = sum(d for _, d in segs) - X * (len(segs) - 1)
    fc += f"{prev}fade=t=in:st=0:d=0.3,fade=t=out:st={total - 0.6:.2f}:d=0.6[v]"
    dest = OUT + f'lignee-tiktok-{key}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}', '-i', 'anullsrc=r=44100:cl=stereo',
                    '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow',
                    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dest], check=True)
    print(key, f'{total:.1f} s', dest)

if __name__ == '__main__':
    for k in (sys.argv[1:] or VIDEOS): build(k)
