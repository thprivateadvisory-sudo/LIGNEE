# Variantes TikTok promotionnelles (décembre 2026), plans Pexels inédits (licence Pexels, sans attribution).
# Usage : python3 tiktok/build-promo.py [noel|vetements|etapes|pov]   (sans argument : les quatre)
import subprocess, os, sys, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageFilter
R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
OUT = R + 'tiktok/'
SERIF = R + 'polices/cormorant-garamond.woff2'; ITAL = R + 'polices/cormorant-garamond-italique.woff2'; SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
CACHE = os.path.expanduser('~/.cache/lignee-pexels'); os.makedirs(CACHE, exist_ok=True)
TMP = OUT + '.tmp/'; os.makedirs(TMP, exist_ok=True)

# Recadrage horizontal (0 = gauche, 0.5 = centre, 1 = droite) pour les plans paysage
CX = {6296661: 0.62, 3201251: 0.45, 5815274: 0.5, 5765774: 0.5, 3196685: 0.6, 8346823: 0.35}

# (plan, début, durée, lignes, style)   style : hook | n | step | end
V = {
 'noel': dict(end=('Le cadeau qui garde', 'quelqu’un tout près.'), S=[
  (10833065, 1.0, 3.2, ["Premier Noël", "sans lui."], 'hook'),
  (8581136, 2.0, 3.0, ["Sa chemise est encore", "dans l’armoire."], 'n'),
  (35282436, 2.0, 2.8, ["Et si elle devenait", "un cadeau ?"], 'n'),
  (6767035, 1.0, 3.0, ["Découpée avec soin."], 'n'),
  (5815274, 2.0, 3.2, ["Cousue à la main", "en France."], 'n'),
  (5765774, 3.0, 3.2, ["Un doudou. Un coussin.", "À offrir à ceux", "qui l’aimaient."], 'n'),
  (6296661, 1.0, 3.4, ["Pour le serrer", "encore un peu."], 'n'),
  (6283473, 1.0, 4.4, None, 'end'),
 ]),
 'vetements': dict(end=('Ses vêtements deviennent', 'un souvenir à serrer.'), S=[
  (8346823, 1.0, 3.0, ["Ne jetez pas", "ses vêtements."], 'hook'),
  (8581136, 6.0, 2.8, ["Faites-en un doudou."], 'n'),
  (6296661, 4.0, 2.8, ["Ou un coussin."], 'n'),
  (6767035, 4.0, 3.0, ["Sa chemise. Son pull.", "Ses carreaux préférés."], 'n'),
  (5815274, 6.0, 3.2, ["Cousu à la main en France", "par une couturière."], 'n'),
  (3201251, 5.0, 3.4, ["Et il reste là.", "Tout près."], 'n'),
  (10833065, 6.0, 4.4, None, 'end'),
 ]),
 'etapes': dict(end=('Doudou, coussin, cadre,', 'boîte ou bijou.'), S=[
  (35282436, 6.0, 3.0, ["Transformer ses vêtements", "en souvenir,", "comment ça marche ?"], 'hook'),
  (8346823, 12.0, 3.2, ["1", "Vous choisissez", "votre souvenir."], 'step'),
  (5765774, 8.0, 3.2, ["2", "Vous envoyez", "ses vêtements."], 'step'),
  (6767035, 7.0, 3.2, ["3", "Une couturière coud tout", "à la main, en France."], 'step'),
  (5815274, 9.0, 3.2, ["Photos envoyées", "pendant la confection."], 'n'),
  (3196685, 4.0, 3.4, ["4", "Vous le recevez,", "avec les tissus restants."], 'step'),
  (6283473, 3.0, 4.4, None, 'end'),
 ]),
 'pov': dict(end=('Un souvenir cousu', 'dans ses vêtements.'), S=[
  (3196685, 0.5, 3.6, ["POV : tu offres à ta mère", "un coussin cousu", "dans la chemise de papa."], 'hook'),
  (5765774, 12.0, 2.8, ["Elle ne sait pas", "ce qu’il y a dedans."], 'n'),
  (6767035, 10.0, 2.8, ["Ses carreaux.", "Sa poche. Ses boutons."], 'n'),
  (5815274, 11.0, 2.8, ["Tout a été gardé."], 'n'),
  (6296661, 7.0, 3.6, ["Elle a compris", "à la première seconde."], 'n'),
  (10833065, 11.0, 3.0, ["Ce Noël, il sera", "un peu là."], 'n'),
  (35282436, 14.0, 4.4, None, 'end'),
 ]),
 # Série 2 : bijou, cadre, naissance, boîte
 'bijou': dict(end=('Son empreinte,', 'gravée pour toujours.', 'Fait main en France'), S=[
  (8116708, 2.0, 3.2, ["Son empreinte,", "tout près", "de votre cœur."], 'hook'),
  (6263169, 2.0, 3.0, ["L’empreinte de son doigt,"], 'n'),
  (6262806, 3.0, 3.0, ["ou quelques mots", "de son écriture,"], 'n'),
  (8116708, 14.0, 3.4, ["gravés sur un pendentif,", "une bague ou un bracelet."], 'n'),
  (8195663, 3.5, 3.4, ["Un bijou qu’on touche", "quand il nous manque."], 'n'),
  (6263169, 7.0, 4.4, None, 'end'),
 ]),
 'cadre': dict(end=('Sa photo, dans le tissu', 'de ses vêtements.', 'Fait main en France'), S=[
  (6376344, 1.0, 3.0, ["Il manque quelqu’un", "sur ce mur."], 'hook'),
  (8848819, 18.0, 3.0, ["Choisissez", "sa plus belle photo."], 'n'),
  (4067804, 3.0, 3.4, ["Le passe-partout est recouvert", "de sa chemise.", "Ou de sa robe."], 'n'),
  (5900168, 2.0, 3.2, ["Fait main en France.", "Avec le tissu restant."], 'n'),
  (10302166, 9.0, 3.4, ["Et il retrouve sa place,", "parmi vous."], 'n'),
  (6376344, 8.0, 4.4, None, 'end'),
 ]),
 'naissance': dict(end=('Pour faire connaître', 'ceux qui sont partis.'), S=[
  (7279146, 1.0, 3.4, ["Elle ne connaîtra jamais", "son arrière-grand-père."], 'hook'),
  (7918424, 2.0, 3.0, ["Mais elle dormira", "avec lui."], 'n'),
  (6392203, 1.0, 3.2, ["Un doudou cousu", "dans sa chemise."], 'n'),
  (7918436, 2.0, 3.4, ["Pour lui raconter, plus tard,", "d’où elle vient."], 'n'),
  (8848819, 22.0, 3.2, ["Cousu à la main en France,", "dans ses vêtements."], 'n'),
  (6392203, 5.0, 4.4, None, 'end'),
 ]),
 'boite': dict(end=('Une boîte en bois', 'gravée à son nom.', 'Fait main en France'), S=[
  (10302168, 1.0, 3.2, ["Ses photos. Ses lettres.", "Sa montre."], 'hook'),
  (8848819, 4.0, 3.0, ["On n’ose ni les jeter,", "ni les ranger."], 'n'),
  (3158150, 2.0, 3.2, ["Ils méritent", "une vraie place."], 'n'),
  (10302168, 9.0, 3.2, ["Tout ce qui raconte", "sa vie, au même endroit."], 'n'),
  (5900273, 1.0, 3.4, ["Gravée à son nom.", "Faite main en France."], 'n'),
  (3158150, 12.0, 4.4, None, 'end'),
 ]),
}
CX.update({8116708: 0.5, 6262806: 0.4, 6263169: 0.3, 8195663: 0.55, 4067804: 0.6, 5900168: 0.5,
           8848819: 0.5, 10302166: 0.5, 3158150: 0.45, 7918424: 0.5, 7918436: 0.3})

def clip_path(c):
    p = f'{CACHE}/{c}.mp4'
    if not os.path.exists(p):
        subprocess.run(['curl', '-sL', '--fail', '-o', p, f'https://www.pexels.com/download/video/{c}/'], check=True)
    return p

def fit(d, t, path, size, maxw=980):
    while True:
        f = ImageFont.truetype(path, size)
        if d.textlength(t, font=f) <= maxw or size < 40: return f
        size -= 4

def card(lines, style, path, end):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if style == 'end':
        im = Image.new('RGBA', (W, H), (18, 14, 10, 160)); d = ImageDraw.Draw(im)
        logo = Image.open(R + 'images/monogramme-or.png').convert('RGBA'); logo.thumbnail((200, 200))
        im.alpha_composite(logo, ((W - logo.width) // 2, 500))
        def c(t, fp, s, y, fill):
            f = fit(d, t, fp, s); w = d.textlength(t, font=f); d.text(((W - w) / 2, y), t, font=f, fill=fill)
        c('Lignée', SERIF, 130, 740, (245, 236, 220, 255))
        c(end[0], ITAL, 66, 910, (235, 222, 200, 255))
        c(end[1], ITAL, 66, 985, (235, 222, 200, 255))
        c(end[2] if len(end) > 2 else 'Cousu main en France', SANS, 40, 1110, (214, 180, 120, 255))
        d.rounded_rectangle((190, 1220, 890, 1330), radius=55, fill=(214, 180, 120, 255))
        c('Commandez : lien en bio', SANS, 46, 1248, (30, 22, 14, 255))
        c('maison-lignee.fr', SANS, 42, 1380, (245, 236, 220, 230))
        return im.save(path)
    num = None
    if style == 'step': num, lines = lines[0], lines[1:]
    size = 104 if style == 'hook' else 86
    fp = SERIF if style == 'hook' else ITAL
    fonts = [fit(d, t, fp, size) for t in lines]
    lh = int(size * 1.18); total = lh * len(lines) + (170 if num else 0); y0 = (H - total) // 2 - 120
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    band = Image.new('L', (W, H), 0); bd = ImageDraw.Draw(band)
    bd.rectangle((0, y0 - 110, W, y0 + total + 90), fill=140)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), sh, band); sd = ImageDraw.Draw(sh)
    y = y0
    if num:
        fn = ImageFont.truetype(SERIF, 150); w = d.textlength(num, font=fn)
        d.ellipse((W / 2 - 85, y - 10, W / 2 + 85, y + 160), outline=(214, 180, 120, 255), width=4)
        d.text(((W - w) / 2, y - 22), num, font=fn, fill=(214, 180, 120, 255)); y += 190
    for t, f in zip(lines, fonts):
        w = d.textlength(t, font=f); x = (W - w) / 2
        sd.text((x, y + 4), t, font=f, fill=(0, 0, 0, 255))
        d.text((x, y), t, font=f, fill=(250, 244, 232, 255)); y += lh
    sh = sh.filter(ImageFilter.GaussianBlur(10))
    sh.alpha_composite(im); sh.save(path)

def build(name):
    spec = V[name]; segs = []
    for i, (clip, st, du, lines, style) in enumerate(spec['S']):
        png = f'{TMP}{name}{i}.png'; card(lines, style, png, spec['end'])
        cx = CX.get(clip, 0.5)
        vf = (f"scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920:(iw-1080)*{cx}:(ih-1920)/2,"
              "zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,"
              "eq=saturation=0.8:brightness=-0.05:contrast=1.03,colorbalance=rm=0.04:bm=-0.04,vignette=PI/5")
        if style == 'end': vf += ",gblur=sigma=14"
        out = f'{TMP}{name}{i}.mp4'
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
    fc += f"{prev}fade=t=in:st=0:d=0.3,fade=t=out:st={total - 0.6:.2f}:d=0.6[v]"
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}', '-i', 'anullsrc=r=44100:cl=stereo',
                    '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow',
                    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart',
                    f'{OUT}lignee-promo-{name}.mp4'], check=True)
    print(name, round(total, 1), 's')

for n in (sys.argv[1:] or list(V)): build(n)
