"""Trois variantes de vidéo promo TikTok (1080x1920), logo Lignée en carton de fin.

Usage : python3 tiktok/build-promo.py [armoire|etapes|vetements]
Plans : vidéos Pexels (licence libre), locales (videos/) ou téléchargées par identifiant.
Son : piste muette, à habiller dans TikTok avec un son de la bibliothèque.
"""
import subprocess, os, sys, pathlib, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
OUT = R + 'tiktok/'
SERIF = R + 'polices/cormorant-garamond.woff2'
ITAL = R + 'polices/cormorant-garamond-italique.woff2'
SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
NAVY = (27, 42, 74, 255)
GOLD = (176, 138, 74, 255)
CREAM = (246, 240, 230, 255)

# (plan, début, durée, lignes, style)
V = {
 'armoire': dict(
  fin=["Doudou et coussin souvenir,", "cousus dans ses vêtements."],
  cta="Lien en bio",
  plans=[
   ('rideaux-soleil', 0.3, 3.2, ["Ses vêtements sont", "encore dans", "l’armoire ?"], 'hook'),
   ('photos-mains', 0.3, 3.4, ["Les donner,", "c’est trop tôt.", "Les laisser pliés,", "ça fait mal."], 'n'),
   ('couture-machine', 0.5, 3.4, ["Et si sa chemise", "devenait un doudou ?"], 'n'),
   ('couture-gros-plan', 0.5, 3.2, ["Son pull,", "un coussin."], 'n'),
   (6624500, 1.0, 3.6, ["Fait main en France", "par une couturière", "partenaire."], 'n'),
   ('aube-champs', 2.0, 3.4, ["Pour le serrer", "encore un peu."], 'n'),
  ]),
 'etapes': dict(
  fin=["Doudou dès 99 €", "Coussin dès 69 €"],
  cta="Lien en bio",
  plans=[
   ('rideaux-soleil', 0.3, 3.2, ["Le pull de maman,", "transformé en souvenir.", "Comment ça marche ?"], 'hook'),
   ('photos-boite', 1.0, 3.8, ["Vous remplissez la fiche.", "Puis vous envoyez", "ses vêtements."], '1'),
   ('couture-machine', 0.5, 3.8, ["Une couturière partenaire", "le coud en France."], '2'),
   ('couture-gros-plan', 0.5, 3.4, ["Vous recevez des photos", "pendant la confection."], '3'),
   (6624500, 1.0, 3.8, ["Puis le souvenir,", "avec les tissus restants."], '4'),
  ]),
 'vetements': dict(
  fin=["Des souvenirs cousus", "dans leurs vêtements."],
  cta="Enregistrez pour plus tard",
  plans=[
   ('brume-campagne', 0.3, 3.2, ["Que faire", "des vêtements", "d’un proche disparu ?"], 'hook'),
   (10312216, 10.0, 3.4, ["Rien ne presse.", "Prenez le temps", "qu’il faut."], '1'),
   ('photos-mains', 0.3, 3.4, ["Gardez la pièce", "qui lui ressemble", "le plus."], '2'),
   (6785798, 1.0, 3.4, ["Proposez le reste", "à la famille,", "puis à une association."], '3'),
   ('couture-machine', 0.5, 3.6, ["Ses vêtements préférés,", "faites-en un souvenir", "à toucher."], '4'),
   ('aube-champs', 2.0, 3.4, ["Un doudou.", "Un coussin.", "Un cadre en tissu."], 'n'),
  ]),
 'parfum': dict(
  fin=["Coussin souvenir dès 69 €,", "cousu dans son pull."],
  cta="Lien en bio",
  plans=[
   (6785798, 1.0, 3.2, ["Son parfum est encore", "sur son pull."], 'hook'),
   ('brume-campagne', 0.3, 3.0, ["Un jour,", "il s\u2019effacera."], 'n'),
   ('couture-gros-plan', 0.5, 3.2, ["Le tissu,", "lui, restera."], 'n'),
   ('couture-machine', 0.5, 3.4, ["On peut le coudre", "en coussin."], 'n'),
   (6624500, 1.0, 3.6, ["Pour le garder", "contre vous."], 'n'),
  ]),
 'papi': dict(
  fin=["Doudou souvenir dès 99 €,", "cousu dans ses vêtements."],
  cta="Lien en bio",
  plans=[
   ('rideaux-soleil', 0.3, 3.2, ["Il demande encore", "où est papi."], 'hook'),
   (5708391, 4.0, 3.2, ["On ne trouve pas", "toujours les mots."], 'n'),
   ('photos-mains', 0.3, 3.2, ["Parfois,", "un objet aide."], 'n'),
   ('couture-machine', 0.5, 3.6, ["Un doudou cousu", "dans la chemise", "de papi."], 'n'),
   (10312216, 10.0, 3.6, ["Pour s\u2019endormir", "avec lui,", "encore un peu."], 'n'),
  ]),
 'gamme': dict(
  fin=["Doudou · Coussin · Cadre", "Boîte · Bijou"],
  cta="Lien en bio",
  plans=[
   ('photos-boite', 1.0, 3.2, ["Que garder", "de quelqu\u2019un", "qu\u2019on aime ?"], 'hook'),
   ('photos-mains', 0.3, 3.2, ["Ses photos,", "dans une boîte en bois."], 'n'),
   ('bois-poncage', 2.0, 3.2, ["Faite à la main", "par un artisan partenaire."], 'n'),
   (6918039, 0.0, 3.2, ["Son écriture,", "sur un bijou."], 'n'),
   ('couture-machine', 0.5, 3.2, ["Sa chemise,", "en doudou ou en coussin."], 'n'),
   (5767251, 3.0, 3.4, ["Ce qui compte,", "gardé près de vous."], 'n'),
  ]),
 'droits': dict(
  fin=["Les démarches après un décès,", "étape par étape."],
  cta="Guide gratuit · Lien en bio",
  plans=[
   ('rideaux-soleil', 0.3, 3.4, ["Ce qu\u2019on ne vous dit pas", "quand un proche", "s\u2019en va."], 'hook'),
   (6785798, 1.0, 3.8, ["Vous choisissez librement", "les pompes funèbres,", "même à l\u2019hôpital."], '1'),
   (6918039, 0.0, 3.8, ["Les devis suivent", "un modèle obligatoire.", "Comparez-en deux."], '2'),
   ('photos-boite', 1.0, 4.0, ["La banque peut régler", "les obsèques sur son compte,", "dans une limite légale."], '3'),
   (5708391, 4.0, 4.0, ["Il avait peut-être", "un contrat obsèques.", "L\u2019AGIRA peut le retrouver."], '4'),
  ]),
 'premier-mois': dict(
  fin=["La checklist complète,", "des premières heures", "aux six premiers mois."],
  cta="Gratuit · Lien en bio",
  plans=[
   ('brume-campagne', 0.3, 3.4, ["Après les obsèques,", "les papiers", "commencent."], 'hook'),
   ('photos-mains', 0.3, 3.6, ["Demandez plusieurs copies", "de l\u2019acte de décès", "à la mairie."], '1'),
   (5708391, 4.0, 3.8, ["Prévenez la caisse", "de retraite, l\u2019assurance", "maladie, la mutuelle."], '2'),
   ('photos-boite', 1.0, 3.6, ["Résiliez les contrats :", "énergie, internet,", "téléphone."], '3'),
   (6918039, 0.0, 3.8, ["La succession se dépose", "dans les six mois,", "avec le notaire."], '4'),
   ('aube-champs', 2.0, 3.2, ["Enregistrez cette vidéo.", "Un jour, elle servira."], 'n'),
  ]),
 'maison': dict(
  fin=["Le funéraire,", "enfin humain."],
  cta="Avant · Pendant · Après",
  plans=[
   ('aube-champs', 2.0, 3.4, ["Quand quelqu\u2019un s\u2019en va,", "on se sent seul", "face à tout."], 'hook'),
   (6918039, 0.0, 3.6, ["Avant :", "écrire ses volontés,", "avec un carnet gratuit."], 'n'),
   ('photos-boite', 1.0, 3.6, ["Pendant :", "un guide clair", "pour les démarches."], 'n'),
   ('couture-machine', 0.5, 3.6, ["Après :", "garder un peu", "de ceux qu\u2019on aime."], 'n'),
   (6624500, 1.0, 3.6, ["Et une personne", "qui vous répond", "sous 24 heures."], 'n'),
  ]),
 'serie': dict(
  fin=["Chaque semaine, le deuil", "et les démarches,", "expliqués simplement."],
  follow=True,
  plans=[
   ('rideaux-soleil', 0.3, 3.2, ["Personne", "ne nous apprend", "à dire au revoir."], 'hook'),
   (10312216, 10.0, 3.0, ["Ni quoi faire", "les jours d\u2019après."], 'n'),
   (5708391, 4.0, 3.0, ["Ni quoi laisser", "à ceux qui restent."], 'n'),
   ('photos-mains', 0.3, 3.4, ["Ici, chaque semaine,", "on en parle", "simplement."], 'n'),
   (6624500, 1.0, 3.6, ["Les démarches.", "Vos droits.", "Les mots qui aident."], 'n'),
   ('aube-champs', 2.0, 3.2, ["Abonnez-vous", "pour ne rien manquer."], 'n'),
  ]),
 'mots': dict(
  fin=["Partie 2 :", "les phrases à éviter."],
  follow=True,
  plans=[
   (6785798, 1.0, 3.4, ["Que dire à quelqu\u2019un", "en deuil ?", "Partie 1"], 'hook'),
   ('brume-campagne', 0.3, 3.0, ["On a peur", "de mal faire."], 'n'),
   (6624500, 1.0, 3.4, ["Alors on se tait.", "Et l\u2019autre", "se sent seul."], 'n'),
   ('photos-mains', 0.3, 3.4, ["Une phrase suffit :", "« Je pense à toi. »"], 'n'),
   (5767251, 3.0, 4.2, ["Vous ne savez pas", "quoi dire ? Dites-le :", "« Je suis là. »"], 'n'),
   ('aube-champs', 2.0, 3.4, ["La suite :", "ce qu\u2019il vaut mieux", "éviter de dire."], 'n'),
  ]),
 'pourquoi': dict(
  fin=["On parle de la mort", "avec douceur."],
  follow=True,
  plans=[
   ('aube-champs', 2.0, 3.0, ["Pourquoi", "ce compte existe ?"], 'hook'),
   (10312216, 10.0, 3.2, ["Parce qu\u2019un jour,", "on doit tous", "dire au revoir."], 'n'),
   ('brume-campagne', 0.3, 3.0, ["Et que personne", "ne nous y prépare."], 'n'),
   (6918039, 0.0, 3.4, ["Ici, on en parle", "simplement,", "sans tabou."], 'n'),
   ('couture-machine', 0.5, 3.2, ["Des conseils.", "Des démarches.", "Des souvenirs."], 'n'),
   (6785798, 1.0, 3.6, ["Si ça vous parle,", "abonnez-vous.", "On avance ensemble."], 'n'),
  ]),
}

CX = {6918039: '1100'}
CACHE = os.path.expanduser('~/.cache/lignee-pexels'); os.makedirs(CACHE, exist_ok=True)

def clip_path(c):
    if isinstance(c, str):
        return R + f'videos/{c}.mp4'
    p = f'{CACHE}/{c}.mp4'
    if not os.path.exists(p):
        subprocess.run(['curl', '-sL', '--fail', '-o', p, f'https://www.pexels.com/download/video/{c}/'], check=True)
    return p

def centre(d, t, f, y, fill):
    w = d.textlength(t, font=f); d.text(((W - w) / 2, y), t, font=f, fill=fill)

def end_card(v, path):
    im = Image.new('RGBA', (W, H), CREAM); d = ImageDraw.Draw(im)
    logo = Image.open(R + 'images/logo-lignee.png').convert('RGBA')
    logo.thumbnail((640, 640), Image.LANCZOS)
    im.alpha_composite(logo, ((W - logo.width) // 2, 470))
    y = 470 + logo.height + 90
    f2 = ImageFont.truetype(ITAL, 66); f3 = ImageFont.truetype(SANS, 46); f4 = ImageFont.truetype(SANS, 36)
    for t in v['fin']:
        centre(d, t, f2, y, NAVY); y += 80
    y += 50
    d.line(((W - 120) / 2, y, (W + 120) / 2, y), fill=GOLD, width=2); y += 50
    if v.get('follow'):
        centre(d, '@maisonlignee', f3, y, NAVY); y += 100
        fb = ImageFont.truetype(SANS, 44); t = '+  S\u2019abonner'
        tw = d.textlength(t, font=fb); bw, bh = tw + 120, 96; x0 = (W - bw) / 2
        d.rounded_rectangle((x0, y, x0 + bw, y + bh), radius=bh // 2, fill=GOLD)
        d.text(((W - tw) / 2, y + 20), t, font=fb, fill=CREAM)
    else:
        centre(d, 'maison-lignee.fr', f3, y, NAVY); y += 80
        centre(d, v['cta'], f4, y, GOLD)
    im.save(path)

def text_card(lines, style, path):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    size = 104 if style == 'hook' else 86
    f = ImageFont.truetype(SERIF if style == 'hook' else ITAL, size)
    lh = int(size * 1.18); total = lh * len(lines)
    num = style if style.isdigit() else None
    y0 = (H - total) // 2 - 140 + (60 if num else 0)
    band = Image.new('L', (W, H), 0); bd = ImageDraw.Draw(band)
    bd.rectangle((0, y0 - 130 - (90 if num else 0), W, y0 + total + 90), fill=140)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), band)
    sd = ImageDraw.Draw(sh)
    if num:
        fn = ImageFont.truetype(SERIF, 120)
        centre(d, num, fn, y0 - 170, (214, 180, 120, 255))
    for i, t in enumerate(lines):
        w = d.textlength(t, font=f); x = (W - w) / 2; y = y0 + i * lh
        sd.text((x, y + 4), t, font=f, fill=(0, 0, 0, 255))
        d.text((x, y), t, font=f, fill=(250, 244, 232, 255))
    sh = sh.filter(ImageFilter.GaussianBlur(10)); sh.alpha_composite(im); sh.save(path)

LOOK = ("eq=saturation=0.78:brightness=-0.05:contrast=1.03,"
        "colorbalance=rm=0.04:bm=-0.04,vignette=PI/5")

def build(name):
    v = V[name]; tmp = tempfile.mkdtemp(prefix=f'lignee-{name}-'); segs = []
    for i, (clip, st, du, lines, style) in enumerate(v['plans']):
        png = f'{tmp}/o{i}.png'; text_card(lines, style, png)
        vf = (f"scale=w=1080:h=1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920:{CX.get(clip,'(iw-ow)/2')}:0,"
              "zoompan=z='1+0.0008*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30," + LOOK)
        out = f'{tmp}/s{i}.mp4'
        fc = f"[0:v]{vf}[b];[1:v]format=rgba,fade=t=in:st=0.15:d=0.45:alpha=1[t];[b][t]overlay=0:0,format=yuv420p[v]"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(st), '-t', str(du), '-i', clip_path(clip),
                        '-loop', '1', '-t', str(du), '-i', png, '-filter_complex', fc, '-map', '[v]', '-r', '30',
                        '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', out], check=True)
        segs.append((out, du))
    # carton de fin : logo Lignée, léger zoom
    png = f'{tmp}/fin.png'; end_card(v, png); du = 4.2; out = f'{tmp}/fin.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-t', str(du), '-i', png, '-vf',
                    "scale=2160:3840,zoompan=z='1.04-0.0003*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,format=yuv420p",
                    '-r', '30', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', out], check=True)
    segs.append((out, du))
    X = 0.4; inputs = []
    for s, _ in segs: inputs += ['-i', s]
    fc = ''; prev = '[0:v]'; off = 0
    for i in range(1, len(segs)):
        off += segs[i - 1][1] - X
        fc += f"{prev}[{i}:v]xfade=transition=fade:duration={X}:offset={off:.2f}[x{i}];"; prev = f'[x{i}]'
    total = sum(d for _, d in segs) - X * (len(segs) - 1)
    fc += f"{prev}fade=t=in:st=0:d=0.3[v]"
    dst = OUT + f'lignee-tiktok-promo-{name}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}', '-i',
                    'anullsrc=r=44100:cl=stereo', '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a',
                    '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dst], check=True)
    print(name, f'{total:.1f} s', dst)

if __name__ == '__main__':
    for n in (sys.argv[1:] or V):
        build(n)
