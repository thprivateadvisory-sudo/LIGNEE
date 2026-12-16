# 4 TikTok promotionnels, ton émotionnel (série 2). Même montage que build-variantes.py.
# Usage : python3 tiktok/build-promo.py [dossier_sortie] [E F G H]
import importlib.util, os, sys, pathlib, tempfile
ici = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('base', ici / 'build-variantes.py')
base = importlib.util.module_from_spec(spec); spec.loader.exec_module(base)

V = {
 'E-etreinte': dict(
  fin=["Un coussin cousu dans sa chemise,", "pour le serrer encore."], prix="Coussin souvenir dès 69 €",
  question="Commandez via le lien en bio",
  S=[
   (6624500, 1.0, 3.4, ["Il y a des bras", "qu’on aimerait retrouver", "une fois encore."], 'hook'),
   ('rideaux-soleil', 0.3, 3.0, ["Sa voix s’efface un peu.", "Ses gestes aussi."], 'n'),
   (5708391, 4.0, 3.2, ["Mais sa chemise,", "elle, est restée."], 'n'),
   ('couture-machine', 1.0, 3.2, ["On en fait un coussin", "à serrer contre vous."], 'n'),
   ('couture-gros-plan', 0.5, 3.2, ["Ses boutons. Sa poche.", "Tout est gardé."], 'n'),
   ('aube-champs', 8.0, 4.6, None, 'end'),
  ]),
 'F-maman': dict(
  fin=["Ce qu’elle portait,", "à garder tout près."], prix="Coussin 69 € · Doudou 99 €",
  question="Commandez via le lien en bio",
  S=[
   (10312216, 10.0, 2.6, ["Maman,"], 'hook'),
   ('photos-mains', 0.3, 3.4, ["j’ai gardé ton gilet,", "celui des dimanches."], 'n'),
   ('photos-boite', 1.0, 3.4, ["Il dormait dans un carton.", "Je n’osais plus l’ouvrir."], 'n'),
   ('couture-machine', 1.0, 3.2, ["Aujourd’hui,", "il est devenu un coussin."], 'n'),
   (6624500, 1.0, 3.6, ["Je le serre le soir.", "C’est un peu toi."], 'n'),
   ('aube-champs', 8.0, 4.6, None, 'end'),
  ]),
 'G-avant-de-donner': dict(
  fin=["Une chemise suffit", "pour le garder à la maison."], prix="Doudou 99 € · Coussin 69 €",
  question="Commandez via le lien en bio",
  S=[
   ('brume-campagne', 0.3, 3.2, ["Avant de donner", "ses vêtements,", "regardez ceci."], 'hook'),
   (5708391, 4.0, 3.0, ["Une chemise,", "ce sont des années de lui."], 'n'),
   ('photos-mains', 0.3, 3.0, ["Une fois donnée,", "elle ne revient plus."], 'n'),
   ('couture-gros-plan', 0.5, 3.2, ["Gardez-en une.", "Une seule."], 'n'),
   ('couture-machine', 1.0, 3.2, ["On la coud à la main", "en doudou ou en coussin."], 'n'),
   (6785798, 0.5, 3.4, ["Et il reste", "un peu à la maison."], 'n'),
   ('aube-champs', 8.0, 4.6, None, 'end'),
  ]),
 'H-noel': dict(
  fin=["Un doudou cousu dans son pull,", "pour ceux qui restent."], prix="Dès 99 € · délai confirmé sous 24 h",
  question="Commandez via le lien en bio",
  S=[
   (10312216, 10.0, 3.0, ["Le premier Noël", "sans lui."], 'hook'),
   ('rideaux-soleil', 0.3, 3.2, ["Sa chaise, vide.", "Son pull, plié", "dans l’armoire."], 'n'),
   ('photos-boite', 1.0, 3.2, ["Et les petits", "qui demandent", "où est papi."], 'n'),
   ('couture-machine', 1.0, 3.2, ["Et si son pull", "devenait un doudou ?"], 'n'),
   (6624500, 1.0, 3.6, ["Pour qu’il soit un peu là,", "cette année encore."], 'n'),
   ('aube-champs', 8.0, 4.6, None, 'end'),
  ]),
}

if __name__ == '__main__':
    out_dir = sys.argv[1] if len(sys.argv) > 1 else str(ici)
    choix = sys.argv[2:]
    os.makedirs(out_dir, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for nom, v in V.items():
            if not choix or nom.split('-')[0] in choix: base.build(nom, v, out_dir, tmp)
