import subprocess, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))
W, H = 1080, 1920
FPS = 30
CORM = os.path.join(D, 'cormorant-garamond.ttf')
CORMI = os.path.join(D, 'cormorant-garamond-italique.ttf')
IVOIRE = (245, 241, 232)
NUIT = (27, 42, 65)
OR = (184, 155, 94)
LOGO = '/home/user/LIGNEE/images/logo-lignee.png'


def font(path, size, wght=600):
    f = ImageFont.truetype(path, size)
    try:
        f.set_variation_by_axes([wght])
    except Exception:
        pass
    return f


def wrap(draw, text, f, maxw):
    lines = []
    for para in text.split('\n'):
        cur = ''
        for w in para.split(' '):
            t = (cur + ' ' + w).strip()
            if draw.textlength(t, font=f) <= maxw:
                cur = t
            else:
                lines.append(cur); cur = w
        lines.append(cur)
    return lines


def text_png(path, text, size=96, y=0.36, small=None):
    """Transparent overlay: text centred, soft dark halo behind for legibility."""
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = font(CORM, size, 650)
    lines = wrap(d, text, f, W - 200)
    lh = int(size * 1.12)
    blocks = [(l, f, lh, IVOIRE) for l in lines]
    if small:
        fs = font(CORMI, int(size * 0.66), 550)
        blocks.append(('', fs, int(size * 0.35), IVOIRE))
        for l in wrap(d, small, fs, W - 220):
            blocks.append((l, fs, int(size * 0.72), (236, 222, 190)))
    total = sum(b[2] for b in blocks)
    top = int(H * y) - total // 2
    # halo
    halo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hd.rounded_rectangle((60, top - 70, W - 60, top + total + 60), 60, fill=(10, 14, 22, 135))
    halo = halo.filter(ImageFilter.GaussianBlur(40))
    img = Image.alpha_composite(img, halo)
    d = ImageDraw.Draw(img)
    yy = top
    for l, ff, h, col in blocks:
        if l:
            tw = d.textlength(l, font=ff)
            x = (W - tw) / 2
            d.text((x + 2, yy + 3), l, font=ff, fill=(0, 0, 0, 160))
            d.text((x, yy), l, font=ff, fill=col)
        yy += h
    img.save(path)


def end_png(path, line1, line2):
    img = Image.new('RGB', (W, H), IVOIRE)
    d = ImageDraw.Draw(img)
    logo = Image.open(LOGO).convert('RGBA')
    lw = 520
    logo = logo.resize((lw, int(logo.height * lw / logo.width)))
    ly = 560
    img.paste(logo, ((W - lw) // 2, ly), logo)
    y = ly + logo.height + 90
    d.line((W / 2 - 80, y, W / 2 + 80, y), fill=OR, width=3)
    y += 70
    f1 = font(CORM, 74, 600)
    for l in wrap(d, line1, f1, W - 200):
        d.text(((W - d.textlength(l, font=f1)) / 2, y), l, font=f1, fill=NUIT); y += 88
    y += 30
    f2 = font(CORMI, 58, 500)
    for l in wrap(d, line2, f2, W - 200):
        d.text(((W - d.textlength(l, font=f2)) / 2, y), l, font=f2, fill=(91, 100, 114)); y += 70
    y += 60
    f3 = font(CORM, 70, 700)
    t = 'maison-lignee.fr'
    d.text(((W - d.textlength(t, font=f3)) / 2, y), t, font=f3, fill=(125, 100, 49))
    img.save(path)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(' '.join(cmd)); print(r.stderr[-2000:]); sys.exit(1)


def segment(out, src, start, dur, overlay, cx=0.5, zoom=1.06):
    """Cut src, crop to 9:16 around horizontal centre cx, slow push-in, overlay text with fade."""
    vf = (
        f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={W}:{H}:(iw-ow)*{cx}:(ih-oh)/2,fps={FPS},"
        f"eq=saturation=0.85:contrast=1.02,format=yuv420p"
    )
    fc = (f"[0:v]{vf}[b];[1:v]format=rgba,fade=in:st=0.25:d=0.5:alpha=1[t];"
          f"[b][t]overlay=0:0:format=auto,format=yuv420p[v]")
    run(['ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-t', str(dur), '-i', src,
         '-loop', '1', '-t', str(dur), '-i', overlay,
         '-filter_complex', fc, '-map', '[v]', '-r', str(FPS), '-an',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', out])


def endseg(out, png, dur):
    run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-t', str(dur), '-i', png,
         '-vf', f'fps={FPS},format=yuv420p', '-c:v', 'libx264', '-crf', '18', out])


def assemble(parts, durs, out, xf=0.4):
    inputs = []
    for p in parts:
        inputs += ['-i', p]
    fc = ''
    last = '[0:v]'; off = 0
    for i in range(1, len(parts)):
        off += durs[i - 1] - xf
        lab = f'[x{i}]'
        fc += f"{last}[{i}:v]xfade=transition=fade:duration={xf}:offset={off:.2f}{lab};"
        last = lab
    total = sum(durs) - xf * (len(parts) - 1)
    fc += f"{last}format=yuv420p[v]"
    run(['ffmpeg', '-v', 'error', '-y', *inputs,
         '-f', 'lavfi', '-t', f'{total:.2f}', '-i', 'anullsrc=r=44100:cl=stereo',
         '-filter_complex', fc, '-map', '[v]', '-map', f'{len(parts)}:a',
         '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', out])
    print('OK', out, round(total, 1), 's')


def build(name, shots, end, end_dur=3.2):
    work = os.path.join(D, 'work', name); os.makedirs(work, exist_ok=True)
    parts, durs = [], []
    for i, s in enumerate(shots):
        png = os.path.join(work, f't{i}.png')
        text_png(png, s['text'], s.get('size', 96), s.get('y', 0.36), s.get('small'))
        mp4 = os.path.join(work, f's{i}.mp4')
        segment(mp4, os.path.join(D, s['clip'] + '.mp4'), s.get('start', 0), s['dur'], png, s.get('cx', 0.5))
        parts.append(mp4); durs.append(s['dur'])
    epng = os.path.join(work, 'end.png'); end_png(epng, *end)
    emp4 = os.path.join(work, 'end.mp4'); endseg(emp4, epng, end_dur)
    parts.append(emp4); durs.append(end_dur)
    assemble(parts, durs, os.path.join(OUT, name + '.mp4'))


OUT = sys.argv[1] if len(sys.argv) > 1 else D
os.makedirs(OUT, exist_ok=True)

V1 = [
    dict(clip='6689788', start=0, dur=3.6, text='Ses pulls sont toujours dans l’armoire.', size=104),
    dict(clip='6901329', start=4.5, dur=4.2, cx=0.62, text='Tu n’arrives ni à les porter, ni à les donner.'),
    dict(clip='4788152', start=0, dur=4.0, cx=0.45, text='Et si tu pouvais encore le serrer contre toi\u00a0?'),
    dict(clip='7140213', start=1, dur=4.6, text='Un doudou ou un coussin cousu dans ses vêtements.',
         small='Par une couturière partenaire, en France.'),
    dict(clip='35434114', start=0, dur=4.0, text='On te rend aussi les tissus qui restent.'),
]
V1_END = ('Doudou ou coussin souvenir', 'cousu dans les vêtements de ceux qu’on aime')

V2 = [
    dict(clip='6901329', start=4.5, dur=3.6, cx=0.62, text='Tu as peur d’envoyer son pull par la poste\u00a0?', size=104),
    dict(clip='6901329', start=8.5, dur=2.8, cx=0.62, text='Voilà exactement ce qu’il devient.', size=104),
    dict(clip='7545824', start=0, dur=4.2, cx=0.6, text='1. Tu nous écris.', small='Rien à payer avant qu’on confirme.'),
    dict(clip='6612517', start=1, dur=4.2, cx=0.55, text='2. Tu l’envoies en suivi.', small='Ou tu le déposes en main propre.'),
    dict(clip='7308090', start=1.5, dur=3.8, cx=0.5, text='3. On t’envoie une photo dès qu’il arrive.', y=0.30),
    dict(clip='7140213', start=1, dur=4.4, text='4. Une couturière partenaire le coud, en France.',
         small='Tu reçois des photos pendant la confection.'),
    dict(clip='4230107', start=1, dur=4.6, cx=0.55, text='5. Tu reçois ton souvenir.',
         small='Avec les tissus qui restent et une carte signée par la couturière.'),
]
V2_END = ('Doudou 99 €  ·  Coussin 69 €', 'Retour en point relais inclus')

V3 = [
    dict(clip='4230107', start=0, dur=3.4, cx=0.55, text='Papi n’est plus là.', size=112),
    dict(clip='7545824', start=1, dur=3.8, cx=0.6, text='Ses 3 petits-enfants vont grandir sans lui.'),
    dict(clip='4788152', start=0, dur=4.0, cx=0.45, text='Chacun aura un doudou cousu dans ses vêtements.'),
    dict(clip='8170061', start=0, dur=4.6, cx=0.4, text='Premier doudou : 99\u00a0€\nLes suivants : 79\u00a0€',
         small='3 doudous\u00a0: 257\u00a0€, retour inclus.'),
    dict(clip='13506388', start=6, dur=4.0, cx=0.35, text='Pour qu’ils sachent un jour qui il était.'),
]
V3_END = ('Un doudou pour chacun', 'dans les vêtements de papi ou de mamie')

which = sys.argv[2:] or ['1', '2', '3']
if '1' in which: build('lignee-tiktok-1-armoire', V1, V1_END)
if '2' in which: build('lignee-tiktok-2-son-pull', V2, V2_END, 3.6)
if '3' in which: build('lignee-tiktok-3-un-pour-chacun', V3, V3_END)
