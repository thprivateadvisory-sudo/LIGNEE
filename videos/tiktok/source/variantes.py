import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render import *

OUT = "/home/user/LIGNEE/videos/tiktok"
os.makedirs(OUT, exist_ok=True)

def v1():  # POV émotion -> doudou / coussin
    return [
        Clip("rideaux-soleil", 0.5, 3.0, [T("POV : sa chemise est encore dans l'armoire.", 820, 84)]),
        Clip("couture-machine", 1.0, 2.8, [T("Tu n'arrives pas à t'en séparer.", 820, 80)]),
        Clip("couture-gros-plan", 0.5, 2.8, [T("Alors on la coud à la main…", 820, 80)]),
        Card("doudou", 2.6, "…en un doudou", "Doudou · 99 €", "à serrer encore contre soi", kicker="SON PULL, SA CHEMISE"),
        Card("coussin", 2.6, "…ou en coussin", "Coussin · 69 €", "sur le canapé, près de vous", kicker="DANS SES VÊTEMENTS"),
        Plain(2.6, NUIT, [T("Un pour chacun\nde ceux qui l'aimaient.", 860, 88, color=IVOIRE),
                          T("Dès la 2e pièce, le prix baisse", 1160, 40, "sans", 0.6, color=OR_CLAIR, w=500)]),
        Logo(3.6),
    ]

def v2():  # catalogue rapide, 6 souvenirs + prix
    items = [("coussin", "Coussin souvenir", "69 €"), ("doudou", "Doudou souvenir", "99 €"),
             ("cadre", "Cadre tissu et photo", "69 €"), ("bijou", "Bijou empreinte", "129 €"),
             ("boite", "Boîte à souvenirs", "149 €"), ("plaque", "Plaque gravée", "89 €")]
    sc = [Clip("photos-mains", 0.3, 2.8, [T("6 façons de garder\nprès de vous\nquelqu'un qui est parti", 860, 86)])]
    for i, (img, title, price) in enumerate(items):
        sc.append(Card(img, 1.6, title, price, kicker=f"{i+1} / 6"))
    sc += [Clip("couture-gros-plan", 2.0, 2.6, [T("Faits à la main en France,\navec ses vêtements\net ses affaires.", 860, 76)]),
           Logo(3.6)]
    return sc

def v3():  # comment ça marche
    return [
        Clip("brume-campagne", 0.0, 2.8, [T("Que faire de ses vêtements\naprès son départ ?", 860, 84)]),
        Clip("photos-boite", 1.5, 2.7, [P("ÉTAPE 1", 560, 0.1, 40, bg=OR), T("Vous choisissez\nson souvenir en ligne", 860, 76, t_in=0.3)]),
        Clip("photos-mains", 1.0, 2.7, [P("ÉTAPE 2", 560, 0.1, 40, bg=OR), T("Vous nous confiez\nsa chemise, son pull,\nsa robe", 880, 76, t_in=0.3)]),
        Clip("couture-machine", 3.0, 2.7, [P("ÉTAPE 3", 560, 0.1, 40, bg=OR), T("On le coud à la main.\nVous recevez des photos.", 880, 76, t_in=0.3)]),
        Card("coussin", 2.8, "Vous le recevez chez vous", sub="avec les tissus restants et une carte signée", kicker="ÉTAPE 4"),
        Plain(2.4, NUIT, [T("Coussin dès 69 €", 860, 96, color=IVOIRE),
                          T("Doudou 99 € · Cadre 69 €", 1000, 44, "sans", 0.5, color=OR_CLAIR, w=500)]),
        Logo(3.6),
    ]

def v4():  # hook direct « ne jetez pas »
    return [
        Plain(2.2, NUIT, [T("Ne jetez pas\nses vêtements.", 900, 120, t_in=0.05, color=IVOIRE)]),
        Clip("couture-gros-plan", 1.0, 2.4, [T("Faites-en un souvenir\nqui se garde.", 820, 84)]),
        Card("coussin", 1.4, "Un coussin", "69 €"),
        Card("doudou", 1.4, "Un doudou", "99 €"),
        Card("cadre", 1.4, "Un cadre avec sa photo", "69 €"),
        Card("bijou", 1.4, "Son empreinte en bijou", "129 €"),
        Plain(2.6, IVOIRE, [T("Fait main en France", 800, 84, color=NUIT, shadow=False),
                            T("Photos pendant la confection\nRetouches gratuites si besoin", 1000, 44, "sans", 0.5, color=OR_TEXTE, w=500, shadow=False)]),
        Logo(3.6),
    ]

V = {"1-pov-sa-chemise": (v1, 0), "2-six-souvenirs": (v2, 1), "3-comment-ca-marche": (v3, 2), "4-ne-jetez-pas": (v4, 3)}
for name in (sys.argv[1:] or V):
    fn, seed = V[name]
    render(fn(), f"{OUT}/lignee-tiktok-{name}.mp4", seed)
    print("OK", name)
