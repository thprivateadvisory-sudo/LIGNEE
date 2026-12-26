# Cinq vidéos TikTok « vente » (1080 x 1920, 30 i/s), musique originale synthétisée ici (aucun droit à payer).
# Plans : Pexels (licence libre), téléchargés à la demande dans CACHE. Photos et dessins produits : ceux du site.
# Usage : python3 tiktok/build-vente.py [couper|si|modele|offre|reunis] (sans argument : les cinq)
import subprocess, os, sys, pathlib, wave, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(os.environ.get('SORTIE', R / 'tiktok'))
CACHE = pathlib.Path(os.environ.get('CACHE', os.path.expanduser('~/.cache/lignee-pexels'))); CACHE.mkdir(parents=True, exist_ok=True)
W, H, FPS, X = 1080, 1920, 30, 0.3
NUIT, IVOIRE, OR = (27, 42, 65), (244, 241, 232), (138, 108, 48)
CLAIR, DORE = (250, 246, 236), (232, 200, 140)


def police(nom, taille, graisse):
    f = ImageFont.truetype(str(R / 'polices' / (nom + '.woff2')), taille)
    axes = f.get_variation_axes()
    v = [a['default'] for a in axes]
    for i, a in enumerate(axes):
        if a['maximum'] >= 600 and a['minimum'] >= 100: v[i] = min(graisse, a['maximum'])
    f.set_variation_by_axes(v); return f


# Plan : fond, début (s) dans la source, durée, cadrage horizontal 0..1, lignes, options
# Une ligne commençant par « * » est dorée. opt : hook, num, produit (image du site), ivoire, grille, fin
P = lambda fond, deb, d, cx, lignes, **o: dict(fond=fond, deb=deb, d=d, cx=cx, lignes=lignes, **o)
D = lambda n: f'images/souvenirs/modeles/{n}.webp'
OURS = 'images/souvenirs/doudou.webp'

VIDEOS = {
 'couper': dict(num=1, bpm=66, ton=0, plans=[
  P(4621690, 11, 2.8, .47, ['Couper sa chemise ?', '*Vous n’osez pas.'], hook=1),
  P('p8306364', 0, 2.8, .5, ['C’est normal.', 'Il n’y en a qu’une.']),
  P(7855136, 2, 3.2, .38, ['Dès son arrivée,', 'vous recevez une photo.']),
  P(8527273, 11, 3.4, .5, ['Avant chaque coupe,', 'on vous dit', '*ce qui sera utilisé.']),
  P('p41558046', 0, 3.6, .5, ['Vous changez d’avis', 'avant la couture ?', '*Remboursement intégral.']),
  P(None, 0, 3.4, .5, ['Et ce qui n’a pas servi', 'vous est rendu.'], produit=OURS),
  P(None, 0, 3.4, .5, ['Quelle question', 'vous retient encore ?'], fin='On vous répond en commentaire'),
 ]),
 'si': dict(num=2, bpm=66, ton=-3, plans=[
  P('p860882', 0, 2.8, .39, ['N’achetez pas', 'un doudou souvenir', '*si…'], hook=1),
  P('p5710041', 0, 3.8, .5, ['Son pull sent encore lui.', '*Gardez-le tel quel,', '*encore un peu.'], num='1'),
  P('p5830661', 0, 3.8, .5, ['Vous n’avez qu’un manteau', 'épais ou un jean rigide.', '*Écrivez-nous d’abord.'], num='2'),
  P(6185444, 40, 3.8, .9, ['La famille hésite.', '*Parlez-en ensemble,', '*rien ne presse.'], num='3', y=1060),
  P('p1682699', 0, 3.4, .42, ['Mais si sa chemise', 'attend dans l’armoire', 'depuis des mois…']),
  P(None, 0, 3.6, .5, ['Elle peut revenir', 'dans vos bras.'], produit=OURS),
  P(None, 0, 3.4, .5, ['Le jour où vous', 'le voudrez.'], fin='Lien dans la bio'),
 ]),
 'modele': dict(num=3, bpm=84, ton=2, plans=[
  P(None, 0, 2.8, .5, ['Avec sa chemise,', '*vous feriez lequel ?'], hook=1, grille=0),
  P(None, 0, 2.1, .5, ['L’Ours'], num='1', produit=D('ours'), sous='Le classique, tout rond'),
  P(None, 0, 2.1, .5, ['Le Lapin'], num='2', produit=D('lapin'), sous='Grandes oreilles et poche'),
  P(None, 0, 2.1, .5, ['Le Chat'], num='3', produit=D('chat'), sous='Oreilles pointues'),
  P(None, 0, 2.1, .5, ['Le Doudou plat'], num='4', produit=D('plat'), sous='Pour les tout-petits'),
  P(None, 0, 2.4, .5, ['Le Cœur'], num='5', produit=D('coeur'), sous='Avec son prénom brodé'),
  P(None, 0, 3.6, .5, ['1, 2, 3, 4 ou 5 ?', '*Dites-le en commentaire.'], grille=1),
  P(None, 0, 3.4, .5, ['Cousu à la main en France,', 'dans ses vêtements.'], fin='99 €, puis 79 € les suivants'),
 ]),
 'offre': dict(num=4, bpm=84, ton=0, plans=[
  P(None, 0, 2.8, .5, ['99 €', '*Voici tout ce que', '*vous recevez.'], hook=1, produit=OURS),
  P('p35166551', 0, 3.2, .45, ['Son doudou, avec', 'ce qu’on reconnaît :', '*une poche, des boutons.'], num='1'),
  P('p11482124', 0, 3.2, .52, ['Une semaine de couture,', '*à la main, en France.'], num='2'),
  P(8527273, 3, 3.0, .55, ['Des photos', 'pendant la confection.'], num='3'),
  P('p6764920', 0, 3.0, .5, ['Tous les tissus restants,', '*et une carte signée.'], num='4'),
  P(6342196, 1, 3.0, .5, ['Le retour en point relais,', '*inclus.'], num='5'),
  P(None, 0, 3.0, .5, ['Un pour chacun ?', '*79 € les suivants.'], trio=1),
  P(None, 0, 3.4, .5, ['Un vêtement suffit', 'pour un petit doudou.'], fin='Lien dans la bio'),
 ]),
 'reunis': dict(num=5, bpm=66, ton=-5, plans=[
  P(3198216, 14, 3.0, .24, ['Vous êtes encore', '*tous réunis ?'], hook=1, y=1060),
  P('p1682699', 0, 3.4, .42, ['Avant que chacun reparte,', 'ouvrez son armoire', '*ensemble.']),
  P('p5710041', 0, 3.4, .5, ['Sa chemise pour l’un.', 'Son pull pour l’autre.']),
  P('p6461169', 0, 3.4, .5, ['Une couturière', 'en fait un doudou', '*pour chacun.']),
  P(None, 0, 3.4, .5, ['Un peu de lui,', 'dans chaque maison.'], produit=OURS),
  P(None, 0, 3.0, .5, ['99 € le premier,', '*79 € les suivants.'], trio=1),
  P(None, 0, 3.6, .5, ['Envoyez cette vidéo', 'à vos frères et sœurs.'], fin='Lien dans la bio'),
 ]),
}


def source(c):
    photo = isinstance(c, str); n = c[1:] if photo else c
    p = CACHE / (f'p{n}.jpg' if photo else f'{n}.mp4')
    if not p.exists():
        u = (f'https://images.pexels.com/photos/{n}/pexels-photo-{n}.jpeg?auto=compress&cs=tinysrgb&h=2400' if photo
             else f'https://www.pexels.com/download/video/{n}/')
        subprocess.run(['curl', '-sL', '--fail', '-A', 'Mozilla/5.0 Chrome/126.0', '-o', str(p), u], check=True)
    return p, photo


def fond(pl, n):
    """Générateur de n images RVB float32."""
    if pl['fond'] is None:
        a = np.empty((H, W, 3), np.float32); a[:] = IVOIRE
        for _ in range(n): yield a
        return
    p, photo = source(pl['fond'])
    y = np.linspace(0, 1, H)[:, None, None]
    voile = (.80 - .34 * np.exp(-((y - pl.get('y', 560) / H - .11) / .26) ** 2)).astype(np.float32)   # assombri derrière le texte
    if photo:
        im = Image.open(p).convert('RGB'); w, h = im.size
        cw = min(w, h * W / H); ch = cw * H / W
        for i in range(n):
            z = 1 / (1.02 + .07 * i / n); a, b = cw * z, ch * z
            x0 = min(max(pl['cx'] * w - a / 2, 0), w - a); y0 = (h - b) / 2
            yield np.asarray(im.resize((W, H), Image.BICUBIC, box=(x0, y0, x0 + a, y0 + b)), np.float32) * voile
        return
    vf = f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-ow)*{pl['cx']}:0,eq=saturation=0.88"
    pr = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', str(pl['deb']), '-i', str(p), '-an', '-vf', vf, '-frames:v', str(n),
                           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    der = None
    for _ in range(n):
        b = pr.stdout.read(W * H * 3)
        if len(b) == W * H * 3: der = np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(np.float32) * voile
        yield der
    pr.stdout.close(); pr.wait()


def texte(t, f, coul, ombre):
    b = f.getbbox(t); m = 40
    im = Image.new('RGBA', (int(b[2] - b[0]) + 2 * m, int(f.size * 1.3) + 2 * m), coul + (0,))
    ImageDraw.Draw(im).text((m - b[0], m), t, font=f, fill=coul + (255,))
    if ombre:
        o = Image.new('RGBA', im.size, (10, 8, 6, 0)); o.putalpha(im.getchannel('A').filter(ImageFilter.GaussianBlur(12)).point(lambda v: min(255, int(v * 1.1))))
        im = Image.alpha_composite(o, im)
    return im, m


def image(ch, taille, rond=36):
    im = Image.open(R / ch).convert('RGB').resize((taille, taille), Image.LANCZOS)
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, taille - 1, taille - 1), rond, fill=255)
    im.putalpha(m); return im


def calques(pl):
    """Liste (image, x, y, instant d'apparition) ; instant négatif : visible dès la première image."""
    L = []; clair = pl['fond'] is not None; hook = pl.get('hook')
    def ligne(t, y, taille, nom='cormorant-garamond', gr=600, coul=None, t0=0.):
        f = police(nom, taille, gr)
        while f.getlength(t) > W - 170: taille -= 3; f = police(nom, taille, gr)   # marges : boutons TikTok
        im, m = texte(t, f, coul, clair); L.append((im, (W - f.getlength(t)) / 2 - m, y - m, t0))
    def bloc(y, taille, t0=.05):
        while max(police('cormorant-garamond', taille, 600).getlength(t.lstrip('*')) for t in pl['lignes']) > W - 170: taille -= 3   # même taille partout
        for i, t in enumerate(pl['lignes']):
            dore = t[0] == '*'
            s = 190 if t == '99 €' else taille
            ligne(t.lstrip('*'), y, s, coul=(DORE if dore else CLAIR) if clair else (OR if dore else NUIT),
                  t0=-1 if hook else t0 + i * .28); y += int(s * 1.12)
        return y
    if pl.get('fin'):
        logo = Image.open(R / 'images/logo-lignee.png').convert('RGBA'); logo.thumbnail((460, 460), Image.LANCZOS)
        L.append((logo, (W - logo.width) / 2, 400, 0.))
        bloc(780, 88, .25)
        b = Image.new('RGBA', (720, 130), NUIT + (0,)); d = ImageDraw.Draw(b)
        d.rounded_rectangle((0, 0, 719, 129), 65, fill=NUIT + (255,))
        d.text((360, 65), 'maison-lignee.fr', font=police('inter', 54, 600), fill=CLAIR + (255,), anchor='mm')
        L.append((b, (W - 720) / 2, 1060, .7)); ligne(pl['fin'], 1235, 46, 'inter', 500, OR, .9)
        return L
    n = pl.get('num')
    if n:
        r = 62; b = Image.new('RGBA', (4 * r, 4 * r)); d = ImageDraw.Draw(b)
        d.ellipse((4, 4, 4 * r - 5, 4 * r - 5), fill=((232, 200, 140) if clair else OR) + (255,)); b = b.resize((2 * r, 2 * r), Image.LANCZOS)
        ImageDraw.Draw(b).text((r, r), n, font=police('inter', 62, 700), fill=(NUIT if clair else CLAIR) + (255,), anchor='mm')
        L.append((b, W / 2 - r, 260 if not clair else pl.get('y', 560) - 160, 0.))
    if 'grille' in pl:
        bloc(260, 122 if hook else 104)
        for i, k in enumerate(['ours', 'lapin', 'chat', 'plat', 'coeur']):
            s = 330; col = i if i < 3 else i - 3
            x = (W - 3 * s) / 2 + col * s if i < 3 else (W - 2 * s) / 2 + col * s
            y = 620 + (0 if i < 3 else 400)
            L.append((image(D(k), s, 0), x, y, -1 if hook else .1 + i * .12))
            if pl['grille']: ligne(str(i + 1), y + s - 5, 50, 'inter', 700, OR, .1 + i * .12); im, _, yy, t = L.pop(); L.append((im, x + s / 2 - im.width / 2, yy, t))
        return L
    if pl.get('trio'):
        bloc(400, 112)
        for i, k in enumerate(['ours', 'lapin', 'chat']): L.append((image(D(k), 340, 0), 30 + i * 340, 780, .3 + i * .22))
        return L
    if pl.get('produit'):
        dessin = 'modeles' in pl['produit']
        if dessin:
            bloc(400, 128); ligne(pl['sous'], 555, 46, 'inter', 500, NUIT, .25)
            L.append((image(pl['produit'], 860, 0), 110, 640, .08))
        else:
            y = bloc(250 if hook else 330, 104)
            L.append((image(pl['produit'], 800), 140, max(y + 40, 640), -1 if hook else .1))
            ligne('Photo d’illustration', max(y + 40, 640) + 818, 30, 'inter', 400, NUIT, -1 if hook else .1)
        return L
    bloc(pl.get('y', 560), 124 if hook else 104); return L


def pose(a, im, x, y, al):
    x, y = int(round(x)), int(round(y)); b = im.shape
    x0, y0 = max(x, 0), max(y, 0); x1, y1 = min(x + b[1], W), min(y + b[0], H)
    s = im[y0 - y:y1 - y, x0 - x:x1 - x]; m = s[..., 3:] * al
    a[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - m) + s[..., :3] * m


def scene(pl):
    n = round((pl['d'] + X) * FPS); C = []
    for im, x, y, t0 in calques(pl):
        a = np.asarray(im, np.float32).copy(); a[..., 3] /= 255; C.append((a, x, y, t0))
    for i, f in enumerate(fond(pl, n)):
        f = f.copy(); t = i / FPS
        for a, x, y, t0 in C:
            k = 1. if t0 < 0 else min(max((t - t0) / .4, 0), 1); e = 1 - (1 - k) ** 3
            if e > 0: pose(f, a, x, y + 36 * (1 - e), e)
        yield f


def musique(duree, bpm, ton, coupes, ch):
    """Piano feutré et nappe : quatre accords (vi IV I V), arpège, réverbération."""
    sr = 44100; N = int(duree * sr); s = np.zeros(N + sr * 4); rng = np.random.default_rng(7); T = 60 / bpm
    hz = lambda m: 440 * 2 ** ((m + ton - 69) / 12)
    def piano(m, t, v, d=3.2):
        i = int(t * sr); n = int(d * sr)
        if i >= N: return
        x = np.arange(n) / sr; f = hz(m)
        w = sum(np.sin(2 * np.pi * f * k * (1 + .0002 * k * k) * x) * np.exp(-x * (1.1 + .9 * k)) / k ** 2.1 for k in range(1, 7))
        w *= np.minimum(x / .008, 1) * np.minimum((d - x) / .2, 1); s[i:i + n] += v * w
    acc = [(57, 60, 64), (53, 57, 60), (48, 55, 64), (55, 59, 62)]; mel = [76, 72, 79, 74, 76, 77, 79, 71]
    t = 0; k = 0
    while t < duree:
        a = acc[k % 4]; piano(a[0] - 12, t, .30, 4)
        for j, m in enumerate([a[0], a[1], a[2], a[1] + 12, a[2], a[1], a[2], a[1]]): piano(m, t + j * T / 2 + rng.uniform(0, .012), .13 + .03 * (j % 4 == 0))
        piano(mel[k % 8], t + T * (0 if k % 2 else 1), .17); 
        n = int(4 * T * sr) + sr; i = int(t * sr); x = np.arange(n) / sr; env = np.minimum(x / 1.2, 1) * np.minimum((n / sr - x) / 1.2, 1)
        for m in a:
            e = min(i + n, len(s)) - i
            if e > 0: s[i:i + e] += (.022 * env * (np.sin(2 * np.pi * hz(m) * x) + np.sin(2 * np.pi * hz(m) * 1.003 * x)))[:e]
        t += 4 * T; k += 1
    out = []
    for c in range(2):
        r = rng.standard_normal(int(2.2 * sr)) * np.exp(-np.arange(int(2.2 * sr)) / sr * 2.8); r = np.convolve(r, np.ones(9) / 9, 'same'); r /= np.sqrt((r ** 2).sum())
        L = 2 ** int(np.ceil(np.log2(len(s) + len(r)))); o = (s + .32 * np.fft.irfft(np.fft.rfft(s, L) * np.fft.rfft(r, L), L)[:len(s)])[:N]
        out.append(o * np.minimum(1, np.arange(N) / (.03 * sr)) * np.minimum(1, (N - np.arange(N)) / (1.6 * sr)))
    o = np.stack(out, 1); o = o / np.abs(o).max() * .8
    with wave.open(ch, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((o * 32767).astype('<i2').tobytes())


def monter(nom):
    v = VIDEOS[nom]; duree = sum(p['d'] for p in v['plans']); wav = tempfile.mktemp('.wav'); musique(duree, v['bpm'], v['ton'], None, wav)
    OUT.mkdir(exist_ok=True); sortie = OUT / f"lignee-vente-{v['num']}-{nom}.mp4"
    pr = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', wav,
        '-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '44100', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', str(sortie)], stdin=subprocess.PIPE)
    nx = round(X * FPS); queue = []
    for k, pl in enumerate(v['plans']):
        n = round(pl['d'] * FPS); suite = []
        for i, f in enumerate(scene(pl)):
            if i < len(queue): a = (i + 1) / (nx + 1); f = queue[i] * (1 - a) + f * a
            if i < n: pr.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
            else: suite.append(f)
        queue = suite
    pr.stdin.close(); pr.wait(); os.remove(wav); print(sortie.name, round(duree, 1), 's')


for n in (sys.argv[1:] or VIDEOS): monter(n)
