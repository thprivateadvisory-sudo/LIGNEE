# Quatre vidéos TikTok émotionnelles (1080 x 1920, 30 i/s), même style que « L'armoire ».
# Plans : dossier videos/ du site ou Pexels (licence libre, sans attribution), téléchargés à la volée.
# Usage : python3 tiktok/build-emotions.py [noel|papi|ecriture|chemin|boite|mains|sourire|rienpresse]   (sans argument : toutes)
import subprocess, os, sys, tempfile, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
OUT = R + 'tiktok/'
SERIF = R + 'polices/cormorant-garamond.woff2'
ITAL = R + 'polices/cormorant-garamond-italique.woff2'
SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
CACHE = os.path.expanduser('~/.cache/lignee-pexels'); os.makedirs(CACHE, exist_ok=True)

# Plan : (source, début, durée, lignes, style, cadrage horizontal 0..1)
# source : nom dans videos/, identifiant Pexels vidéo (int) ou 'p<id>' pour une photo Pexels.
VIDEOS = {
 'noel': dict(
  fin=['Pour garder quelqu\u2019un tout près.'], question='À qui pensez-vous ce soir ?',
  plans=[
   (6283473, 0.3, 3.2, ["Le premier Noël", "sans elle."], 'hook', .5),
   (6139586, 1.0, 3.4, ["La table est mise.", "Il manque quelqu\u2019un."], 'n', .5),
   (9603691, 2.0, 3.8, ["Son gilet est encore plié", "dans l\u2019armoire.", "Personne n\u2019ose y toucher."], 'n', .55),
   (6305996, 2.0, 3.6, ["On ne veut pas le donner.", "On n\u2019arrive pas à le porter."], 'n', .5),
   ('couture-machine', 1.0, 3.0, ["Alors on peut", "le garder autrement."], 'n', .5),
   ('couture-gros-plan', 0.5, 3.8, ["Son gilet devient un coussin.", "Avec ses boutons.", "Cousu à la main en France."], 'n', .5),
   (5722538, 1.0, 3.8, ["Pas pour ce Noël, peut-être.", "Pour tous ceux", "qui viendront."], 'n', .5),
   (5722538, 5.0, 4.4, None, 'end', .5),
  ]),
 'papi': dict(
  fin=['Doudou souvenir, cousu', 'à la main dans ses vêtements.'], question='Et vous, qu\u2019avez-vous gardé ?',
  plans=[
   (5642511, 0.5, 3.6, ["Quand un enfant demande", "encore où est papi,", "on ne sait pas", "quoi répondre."], 'hook', .38),
   ('brume-campagne', 0.5, 3.0, ["Mais on peut lui laisser", "un peu de lui."], 'n', .5),
   ('photos-mains', 0.5, 3.4, ["Sa chemise à carreaux.", "Son pull du dimanche."], 'n', .5),
   ('couture-gros-plan', 0.5, 3.8, ["Une couturière en fait", "un doudou.", "Avec la poche, avec un bouton."], 'n', .5),
   (3201251, 5.0, 3.4, ["Un doudou qu\u2019on serre fort,", "le soir."], 'n', .5),
   ('p10566188', 0, 3.4, ["Un peu de papi,", "tout contre soi."], 'n', .5),
   ('aube-champs', 2.0, 3.4, ["99 €. Fait main en France.", "Les tissus restants", "vous sont rendus."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
 'ecriture': dict(
  fin=['Quelques mots de sa main,', 'gravés pour toujours.'], question='Prenez-les en photo aujourd\u2019hui.',
  plans=[
   (6851677, 3.0, 3.2, ["Il y a une chose", "qu\u2019on oublie de garder."], 'hook', .62),
   (6830883, 6.0, 2.6, ["Son écriture."], 'n', .58),
   ('photos-boite', 1.0, 4.0, ["Une carte d\u2019anniversaire.", "Une liste de courses.", "« Je t\u2019embrasse »", "au bas d\u2019une lettre."], 'n', .5),
   ('rideaux-soleil', 0.5, 3.4, ["Un jour, on cherche ces mots.", "Et on ne les retrouve plus."], 'n', .5),
   ('p34483828', 0, 4.0, ["Quelques mots de sa main,", "gravés sur un pendentif,", "une bague ou un bracelet."], 'n', .5),
   ('photos-mains', 0.5, 3.6, ["Une épreuve à valider", "avant toute gravure.", "129 €, fait main en France."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
 'chemin': dict(
  fin=['Ses vêtements, entre', 'de bonnes mains.'], question='Une question ? Posez-la en commentaire.',
  plans=[
   (9603691, 6.0, 3.4, ["Vous nous confiez", "ses vêtements.", "Voici ce qu\u2019ils deviennent."], 'hook', .55),
   (8051661, 1.0, 3.2, ["Vous les pliez,", "vous les envoyez en suivi."], 'n', .5),
   (4799936, 8.0, 3.2, ["Dès leur arrivée,", "vous recevez une photo."], 'n', .55),
   ('photos-mains', 0.5, 3.4, ["Avant chaque coupe,", "on vous dit", "ce qui sera utilisé."], 'n', .5),
   ('couture-machine', 1.0, 3.6, ["Une couturière coud", "à la main, en France.", "Vous recevez des photos."], 'n', .5),
   ('couture-gros-plan', 0.5, 3.6, ["Votre souvenir revient", "avec les tissus restants", "et une carte signée."], 'n', .5),
   (9603691, 14.0, 3.6, ["Et si quelque chose", "ne va pas,", "on le reprend sans frais."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
 'boite': dict(
  fin=['Ses trésors, gardés ensemble.'], question='Que mettriez-vous dedans ?',
  plans=[
   ('p545026', 0, 3.2, ["Ses lunettes", "sont encore sur le lit."], 'hook', .4),
   (34343459, 1.0, 3.0, ["Sa montre.", "On n\u2019ose pas la ranger."], 'n', .5),
   ('photos-boite', 1.0, 3.0, ["Ses lettres.", "Ses photos."], 'n', .5),
   (8861613, 0.5, 3.6, ["On ne veut pas les jeter.", "On ne sait pas", "où les mettre."], 'n', .3),
   ('bois-poncage', 2.0, 3.4, ["Une boîte en bois,", "gravée à son nom."], 'n', .5),
   ('p1812526', 0, 3.8, ["Ce qu\u2019on n\u2019ose ni jeter", "ni ranger trouve", "enfin sa place."], 'n', .5),
   ('bois-poncage', 10.0, 3.4, ["149 €. Fait main en France.", "La gravure est validée", "avec vous."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
 'mains': dict(
  fin=['Sa trace, portée près de vous.'], question='Enregistrez-la. Un jour, elle servira.',
  plans=[
   (6624500, 1.0, 3.2, ["Ses mains.", "On les a tenues", "toute une vie."], 'hook', .5),
   (8164796, 1.0, 3.0, ["Pour traverser la rue.", "Pour dire au revoir."], 'n', .5),
   (6283473, 3.0, 3.0, ["Et puis un jour,", "on ne peut plus."], 'n', .5),
   ('p12375509', 0, 3.2, ["Mais une trace peut rester.", "Son empreinte."], 'n', .38),
   ('brume-campagne', 0.5, 4.2, ["Pensez-y à temps :", "la pompe funèbre", "peut la relever", "avant la mise en bière."], 'n', .5),
   ('p34483828', 0, 3.8, ["Gravée sur un pendentif,", "une bague ou un bracelet.", "129 €, fait main en France."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
 'sourire': dict(
  fin=['Son sourire, dans son tissu.'], question='Quelle photo choisiriez-vous ?',
  plans=[
   (8861613, 6.0, 3.0, ["Il y a une photo", "où elle rit."], 'hook', .5),
   (9644274, 1.0, 3.0, ["Celle-là,", "on la regarde chaque jour."], 'n', .45),
   (3917744, 3.0, 3.0, ["Et il y a", "sa robe préférée."], 'n', .38),
   ('couture-gros-plan', 0.5, 3.8, ["Sa photo, entourée", "d\u2019un passe-partout", "recouvert de sa robe."], 'n', .5),
   (8861607, 0.5, 3.4, ["Un cadre à poser", "là où vous le voyez", "chaque jour."], 'n', .35),
   ('aube-champs', 2.0, 3.6, ["69 €. Fait main en France.", "Le tissu restant", "vous est rendu."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
 'rienpresse': dict(
  fin=['Le guide complet est gratuit,', 'en lien dans la bio.'], question='Partagez-la à quelqu\u2019un qui en a besoin.',
  plans=[
   ('p12945027', 0, 3.4, ["Vous n\u2019arrivez pas", "à vider son armoire ?", "C\u2019est normal."], 'hook', .5),
   (6670422, 0.5, 3.4, ["Aucune règle n\u2019oblige", "à trier ses affaires", "dans un délai."], 'n', .5),
   (7205601, 0.5, 3.8, ["Un logement à libérer ?", "Des cartons étiquetés suffisent.", "Le tri se fera plus tard."], 'n', .5),
   (9603691, 2.0, 3.8, ["Le jour venu, trois piles :", "à garder, à donner,", "à recycler."], 'n', .55),
   ('photos-mains', 0.5, 4.0, ["Demandez à chacun", "s\u2019il veut garder une pièce.", "C\u2019est souvent un vêtement", "inattendu qui compte."], 'n', .5),
   ('couture-machine', 1.0, 3.4, ["Et quelques-uns peuvent", "devenir un doudou", "ou un coussin."], 'n', .5),
   ('aube-champs', 8.0, 4.4, None, 'end', .5),
  ]),
}


def source(c):
    if isinstance(c, str) and c[0] == 'p' and c[1:].isdigit():
        p = f'{CACHE}/{c[1:]}.jpg'
        if not os.path.exists(p):
            subprocess.run(['curl', '-sL', '--fail', '-o', p,
                f'https://images.pexels.com/photos/{c[1:]}/pexels-photo-{c[1:]}.jpeg?auto=compress&cs=tinysrgb&h=2400'], check=True)
        return p, True
    if isinstance(c, str):
        return R + f'videos/{c}.mp4', False
    p = f'{CACHE}/{c}.mp4'
    if not os.path.exists(p):
        subprocess.run(['curl', '-sL', '--fail', '-o', p, f'https://www.pexels.com/download/video/{c}/'], check=True)
    return p, False


def center(d, t, f, y, fill):
    w = d.textlength(t, font=f); d.text(((W - w) / 2, y), t, font=f, fill=fill)


def card(lines, style, path, v):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if style == 'end':
        im = Image.new('RGBA', (W, H), (18, 14, 10, 150)); d = ImageDraw.Draw(im)
        logo = Image.open(R + 'images/monogramme-or.png').convert('RGBA'); logo.thumbnail((220, 220))
        im.alpha_composite(logo, ((W - logo.width) // 2, 560))
        f1 = ImageFont.truetype(SERIF, 130); f2 = ImageFont.truetype(ITAL, 64)
        f3 = ImageFont.truetype(SANS, 44); f4 = ImageFont.truetype(ITAL, 58)
        center(d, 'Lignée', f1, 820, (245, 236, 220, 255))
        y = 990
        for t in v['fin']:
            center(d, t, f2, y, (235, 222, 200, 255)); y += 75
        center(d, v['question'], f4, y + 50, (214, 180, 120, 255))
        center(d, 'maison-lignee.fr', f3, y + 170, (245, 236, 220, 230))
        return im.save(path)
    size = 104 if style == 'hook' else 86
    font = ITAL if style != 'hook' else SERIF
    f = ImageFont.truetype(font, size)
    while max(d.textlength(t, font=f) for t in lines) > W - 110:
        size -= 4; f = ImageFont.truetype(font, size)
    lh = int(size * 1.18); total = lh * len(lines); y0 = (H - total) // 2 - 120
    band = Image.new('L', (W, H), 0); bd = ImageDraw.Draw(band)
    bd.rectangle((0, y0 - 110, W, y0 + total + 90), fill=135)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), band)
    sd = ImageDraw.Draw(sh)
    for i, t in enumerate(lines):
        w = d.textlength(t, font=f); x = (W - w) / 2; y = y0 + i * lh
        sd.text((x, y + 4), t, font=f, fill=(0, 0, 0, 255))
        d.text((x, y), t, font=f, fill=(250, 244, 232, 255))
    sh = sh.filter(ImageFilter.GaussianBlur(10)); sh.alpha_composite(im); sh.save(path)


def build(name):
    v = VIDEOS[name]; tmp = tempfile.mkdtemp(prefix=f'tiktok-{name}-')
    segs = []
    for i, (clip, st, du, lines, style, fx) in enumerate(v['plans']):
        png = f'{tmp}/o{i}.png'; card(lines, style, png, v)
        src, photo = source(clip)
        vf = (f"scale=-2:1920:flags=lanczos,scale='max(iw,1080)':-2,crop=1080:1920:'max(0,min(iw-1080,iw*{fx}-540))':'(ih-1920)/2',"
              "zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,"
              "eq=saturation=0.75:brightness=-0.06:contrast=1.03,colorbalance=rm=0.04:bm=-0.04,vignette=PI/5")
        if style == 'end': vf += ",gblur=sigma=14"
        inp = ['-loop', '1', '-framerate', '30', '-t', str(du), '-i', src] if photo else ['-ss', str(st), '-t', str(du), '-i', src]
        out = f'{tmp}/s{i}.mp4'
        fc = f"[0:v]{vf}[b];[1:v]format=rgba,fade=t=in:st=0.15:d=0.45:alpha=1[t];[b][t]overlay=0:0,format=yuv420p[v]"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inp, '-loop', '1', '-t', str(du), '-i', png,
            '-filter_complex', fc, '-map', '[v]', '-r', '30', '-t', str(du), '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', out], check=True)
        segs.append((out, du))
    X = 0.4; inputs = []
    for s, _ in segs: inputs += ['-i', s]
    fc = ''; prev = '[0:v]'; off = 0
    for i in range(1, len(segs)):
        off += segs[i - 1][1] - X
        fc += f"{prev}[{i}:v]xfade=transition=fade:duration={X}:offset={off:.2f}[x{i}];"; prev = f'[x{i}]'
    total = sum(d for _, d in segs) - X * (len(segs) - 1)
    fc += f"{prev}fade=t=in:st=0:d=0.3,fade=t=out:st={total - 0.6:.2f}:d=0.6[v]"
    dst = OUT + f'lignee-tiktok-{name}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}', '-i', 'anullsrc=r=44100:cl=stereo',
        '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow',
        '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dst], check=True)
    print(name, f'{total:.1f} s', dst)


for n in (sys.argv[1:] or VIDEOS):
    build(n)
