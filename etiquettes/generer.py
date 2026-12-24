"""Étiquettes à coller sur les cartons : python3 etiquettes/generer.py

Sortie : etiquettes/etiquettes-carton.pdf (A4, 8 étiquettes de 105 x 74,25 mm).
Nécessite segno, Playwright et Chromium.
"""
import os, pathlib
import segno
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
RACINE = ICI.parent.as_uri()
SORTIE = ICI / "etiquettes-carton.pdf"
QR = segno.make("https://maison-lignee.fr", error="q", micro=False).svg_inline(
    border=0, dark="#1B2A41", omitsize=True)

ETIQUETTE = f"""<section><div class="g">
<img src="{RACINE}/images/logo-lignee.png">
<h1>Ses vêtements,<br><em>encore dans vos bras.</em></h1>
<p>Doudous et coussins souvenir,<br>cousus à la main en France.</p>
<p class="offre"><b>Doudou 99&nbsp;€, les suivants 79&nbsp;€</b><br>dans la même commande</p>
</div><div class="d">{QR}<span>Scannez pour découvrir</span><b>maison-lignee.fr</b></div></section>"""

HTML = f"""<!doctype html><meta charset="utf-8"><style>
@font-face{{font-family:C;src:url({RACINE}/polices/cormorant-garamond.woff2);font-weight:300 700}}
@font-face{{font-family:C;src:url({RACINE}/polices/cormorant-garamond-italique.woff2);font-weight:300 700;font-style:italic}}
@font-face{{font-family:I;src:url({RACINE}/polices/inter.woff2);font-weight:300 700}}
@page{{size:210mm 297mm;margin:0}}
*{{box-sizing:border-box;margin:0;padding:0}}
body{{width:210mm;height:297mm;display:grid;grid-template:repeat(4,74.25mm)/105mm 105mm;position:relative;
 font-family:I;color:#1B2A41;overflow:hidden}}
section{{padding:8mm 8mm 8mm 9mm;display:flex;justify-content:space-between;align-items:center}}
.g{{width:49mm}} img{{width:25mm;display:block;margin-bottom:3.5mm}}
h1{{font:500 15.5pt/1.08 C;white-space:nowrap}} em{{color:#7D6431}}
p{{font-size:7.4pt;line-height:1.45;margin-top:2.4mm}}
.offre{{border-top:.3mm solid #B89B5E;padding-top:2.2mm;white-space:nowrap}} .offre b{{font-weight:600}}
.d{{width:34mm;text-align:center;font-size:7pt}} svg{{width:34mm;height:34mm;display:block;margin-bottom:2.5mm}}
.d span,.d b{{display:block}} .d b{{font-size:8.6pt;font-weight:600;margin-top:.8mm}}
i{{position:absolute;background:#aaa}}
</style><body>{ETIQUETTE * 8}
{"".join(f'<i style="left:{x}mm;top:{y*74.25-.05}mm;width:{w}mm;height:.1mm"></i>' for y in (1,2,3) for x,w in ((0,8),(101,8),(202,8)))}
{"".join(f'<i style="left:104.95mm;top:{t}mm;width:.1mm;height:{h}mm"></i>' for t,h in ((0,8),(70.25,8),(144.5,8),(218.75,8),(289,8)))}
</body>"""

tmp = ICI / "_tmp.html"
tmp.write_text(HTML, encoding="utf-8")
try:
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
        page = nav.new_page()
        page.goto(tmp.as_uri(), wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        page.pdf(path=str(SORTIE), print_background=True, prefer_css_page_size=True)
        nav.close()
finally:
    tmp.unlink()
print(SORTIE)
