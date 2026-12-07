"""TikTok promotionnels Lignée : 4 variantes, 1080x1920, 30 i/s, sans musique
(le son se choisit dans TikTok au moment de publier).

Usage : python3 tiktok/build-promo.py [pull|etapes|vetements|noel|odeur|petites|transmission|offrir|questions|gamme|prenom|deuxieme|derniermot|droit|canape|fiche|famille|laine|placard|enfants|marque|fauteuil|nuit|album|table|calendrier|quoidire|habitudes|fetes ...]
Plans : vidéos Pexels (licence libre) du dossier videos/ ou téléchargées par identifiant.
"""
import subprocess, os, sys, pathlib, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = str(pathlib.Path(__file__).resolve().parent.parent) + '/'
OUT = R + 'tiktok/'
SERIF = R + 'polices/cormorant-garamond.woff2'
ITAL = R + 'polices/cormorant-garamond-italique.woff2'
SANS = R + 'polices/inter.woff2'
W, H = 1080, 1920
CREME = (250, 244, 232, 255)
OR = (214, 180, 120, 255)

# Chaque plan : (clip, début, durée, lignes, style, sur-titre)
# style : hook (grand, droit), n (italique), etape (numéro doré au-dessus), end (carte de fin)
V = {
 'pull': dict(
  titre='Son pull',
  plans=[
   ('rideaux-soleil', 0.4, 3.2, ["Il ne reste", "que son pull."], 'hook', None),
   (6624500, 1.0, 3.4, ["Et un enfant", "qui le serre", "pour s’endormir."], 'n', None),
   ('couture-machine', 1.0, 3.2, ["Ce pull peut devenir", "un doudou."], 'n', None),
   ('couture-gros-plan', 0.5, 3.6, ["Avec ses mailles,", "ses couleurs,", "un peu de son odeur."], 'n', None),
   (6785798, 1.0, 3.6, ["Quelque chose d’elle", "à garder tout contre soi."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou souvenir", "cousu dans ses vêtements", "99 €"],
  appel="Cousu à la main en France",
 ),
 'etapes': dict(
  titre='Comment ça marche',
  plans=[
   ('couture-gros-plan', 0.3, 3.4, ["Un doudou cousu", "dans les vêtements", "d’un proche disparu."], 'hook', None),
   ('brume-campagne', 0.5, 2.4, ["Voici comment", "ça se passe."], 'n', None),
   ('photos-boite', 1.0, 3.8, ["Vous nous écrivez.", "Réponse sous 24 h.", "Rien à payer avant."], 'etape', '1'),
   ('photos-mains', 0.3, 3.8, ["Vous envoyez", "un ou deux vêtements", "en point relais."], 'etape', '2'),
   ('couture-machine', 1.0, 3.8, ["Une couturière partenaire", "coud à la main, en France.", "Vous recevez des photos."], 'etape', '3'),
   (6624500, 1.0, 3.8, ["Vous recevez le souvenir", "et les tissus restants."], 'etape', '4'),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou 99 €", "Coussin 69 €", "Cadre 69 €"],
  appel="Rien à payer avant confirmation",
 ),
 'vetements': dict(
  titre='Que faire de ses vêtements',
  plans=[
   ('rideaux-soleil', 0.3, 3.4, ["Que faire", "des vêtements", "d’un proche décédé ?"], 'hook', None),
   (5227354, 2.0, 3.0, ["D’abord :", "rien ne presse."], 'n', None),
   ('photos-boite', 1.0, 3.4, ["Garder une pièce,", "juste pour l’odeur."], 'n', None),
   (6785798, 1.0, 3.4, ["Partager le reste", "entre ceux qui l’aimaient."], 'n', None),
   (6624500, 1.0, 3.4, ["Donner ce qui peut", "tenir chaud à quelqu’un."], 'n', None),
   ('couture-gros-plan', 0.5, 3.8, ["Ou en faire un souvenir :", "un coussin dans sa chemise,", "un doudou dans son pull."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin, doudou, cadre", "cousus dans ses vêtements", "dès 69 €"],
  appel="Enregistrez pour plus tard",
 ),
 'noel': dict(
  titre='Le premier Noël',
  plans=[
   (10312216, 10.0, 3.4, ["Le premier Noël", "sans lui."], 'hook', None),
   ('photos-boite', 1.0, 3.2, ["Ses chemises sont", "encore dans l’armoire."], 'n', None),
   ('couture-machine', 1.0, 3.4, ["Et si chacun repartait", "avec un morceau de lui ?"], 'n', None),
   ('couture-gros-plan', 0.5, 3.6, ["Un coussin cousu", "dans sa chemise.", "Avec ses boutons, sa poche."], 'n', None),
   (6624500, 1.0, 3.8, ["Un pour chaque", "petit-enfant."], 'n', None),
   (10312216, 30.0, 4.8, None, 'end', None),
  ],
  fin=["Coussin souvenir 69 €", "les suivants 55 €", ""],
  appel="Délai confirmé sous 24 h",
 ),
 # Variantes « émotion »
 'odeur': dict(
  titre='Son odeur',
  plans=[
   ('rideaux-soleil', 0.4, 3.4, ["Le plus dur,", "c’est quand son odeur", "s’en va."], 'hook', None),
   ('photos-boite', 1.0, 3.4, ["On ouvre l’armoire", "juste pour la sentir", "encore un peu."], 'n', None),
   (5227354, 2.0, 3.2, ["Et chaque fois,", "c’est un peu moins elle."], 'n', None),
   ('couture-gros-plan', 0.5, 3.6, ["Alors on garde", "son chemisier préféré", "autrement."], 'n', None),
   (6624500, 1.0, 3.8, ["Un coussin cousu dedans.", "Pour la serrer", "quand ça fait mal."], 'n', None),
   ('brume-campagne', 1.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin souvenir", "cousu dans ses vêtements", "69 €"],
  appel="Cousu à la main en France",
 ),
 'petites': dict(
  titre='Les petites choses',
  plans=[
   (5767251, 3.0, 3.4, ["Ce qui manque le plus,", "ce sont les petites choses."], 'hook', None),
   (5708391, 19.5, 3.2, ["Son écriture", "sur la liste de courses."], 'n', None),
   ('photos-mains', 0.3, 3.2, ["Son sourire", "sur les vieilles photos."], 'n', None),
   ('rideaux-soleil', 0.4, 3.2, ["Sa chemise", "sur le dos de la chaise."], 'n', None),
   ('couture-machine', 1.0, 3.2, ["Ces petites choses,", "on peut les garder."], 'n', None),
   ('couture-gros-plan', 0.5, 3.8, ["Sa chemise devient un cadre", "autour de sa photo."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Cadre tissu et photo", "dans sa chemise", "69 €"],
  appel="Cousu à la main en France",
 ),
 'transmission': dict(
  titre='Ils ne l’ont pas connu',
  plans=[
   (5708391, 1.0, 3.4, ["Vos enfants", "ne l’ont pas connu."], 'hook', None),
   (5708391, 19.0, 3.6, ["Ils ne sauront pas", "sa voix, ses mains,", "ses histoires."], 'n', None),
   ('photos-boite', 1.0, 3.2, ["Il restera les photos.", "Et ses vêtements."], 'n', None),
   ('couture-machine', 1.0, 3.2, ["Dans son pull,", "on coud un doudou."], 'n', None),
   (6785798, 1.0, 3.8, ["Pour qu’ils puissent", "serrer un peu de lui", "avant de s’endormir."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou souvenir", "cousu dans ses vêtements", "99 €"],
  appel="Ce qu’on transmet reste",
 ),
 # Variantes « vente »
 'offrir': dict(
  titre='Offrir',
  plans=[
   ('rideaux-soleil', 0.4, 3.6, ["Quelqu\u2019un que vous aimez", "passe son premier Noël", "en deuil ?"], 'hook', None),
   ('photos-boite', 1.0, 3.2, ["Les fleurs et les mots", "ne suffisent pas toujours."], 'n', None),
   ('couture-machine', 1.0, 3.6, ["Offrez-lui un coussin", "cousu dans la chemise", "de celui qui manque."], 'n', None),
   ('photos-mains', 0.3, 3.2, ["Il suffit d\u2019une chemise", "ou d\u2019un pull."], 'n', None),
   (6624500, 1.0, 3.4, ["Un cadeau qu\u2019on garde", "toute sa vie."], 'n', None),
   (10312216, 30.0, 4.8, None, 'end', None),
  ],
  fin=["Coussin souvenir 69 €", "Doudou souvenir 99 €", ""],
  appel="Rien à payer avant confirmation",
 ),
 'questions': dict(
  titre='Vos questions',
  plans=[
   ('couture-gros-plan', 0.3, 3.4, ["Ses vêtements en doudou", "ou en coussin ?", "Vos questions."], 'hook', None),
   ('photos-boite', 1.0, 3.4, ["Une chemise ou un pull", "suffit."], 'n', "Je n\u2019ai gardé qu\u2019un vêtement."),
   ('couture-machine', 1.0, 3.8, ["Une couturière partenaire", "coud à la main en France", "et vous envoie des photos."], 'n', "J\u2019ai peur qu\u2019on l\u2019abîme."),
   ('photos-mains', 0.3, 3.2, ["On vous rend", "tout ce qui reste."], 'n', "Et les chutes de tissu ?"),
   (6624500, 1.0, 3.8, ["Coussin 69 €, doudou 99 €.", "Rien à payer", "avant confirmation."], 'n', "Combien ça coûte ?"),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Une autre question ?", "Posez-la en commentaire", ""],
  appel="Réponse sous 24 h",
 ),
 'gamme': dict(
  titre='Ce que ses vêtements peuvent devenir',
  plans=[
   ('rideaux-soleil', 0.4, 3.4, ["Vous gardez ses vêtements", "sans savoir", "quoi en faire ?"], 'hook', None),
   ('couture-gros-plan', 0.5, 3.0, ["Un coussin", "dans sa chemise."], 'n', "69 €"),
   ('couture-machine', 1.0, 3.0, ["Un doudou", "dans son pull."], 'n', "99 €"),
   ('photos-mains', 0.3, 3.0, ["Un cadre en tissu", "autour de sa photo."], 'n', "69 €"),
   ('bois-poncage', 2.0, 3.0, ["Une boîte en bois", "pour tout garder."], 'n', "149 €"),
   (6785798, 1.0, 3.2, ["Le 2e doudou à 79 €.", "Un pour chaque enfant."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Cousu à la main en France", "Rien à payer avant confirmation", ""],
  appel="Commandez en 2 minutes",
 ),
 # Variantes « émotion, abonnés et ventes » (6 décembre)
 'prenom': dict(
  titre='Écrivez son prénom',
  plans=[
   (5767251, 3.0, 3.4, ["Cette bougie", "est pour eux."], 'hook', None),
   (5767251, 14.0, 3.2, ["Ceux qui ne seront pas", "à table cette année."], 'n', None),
   ('photos-mains', 0.3, 3.4, ["Écrivez son prénom", "en commentaire."], 'n', None),
   ('aube-champs', 2.0, 3.2, ["Nous les lirons,", "un par un."], 'n', None),
   (10312216, 30.0, 4.6, None, 'end', None),
  ],
  fin=["Vous n\u2019êtes pas seuls", "", ""],
  appel="Suivez-nous pour traverser ça ensemble",
 ),
 'deuxieme': dict(
  titre='Le deuxième Noël',
  plans=[
   ('rideaux-soleil', 0.4, 3.4, ["On dit que", "le premier Noël", "est le plus dur."], 'hook', None),
   (5227354, 2.0, 2.6, ["Le deuxième aussi."], 'n', None),
   ('photos-boite', 1.0, 3.2, ["Parce que les autres", "ont repris leur vie."], 'n', None),
   (6624500, 1.0, 3.4, ["Et vous, vous pensez", "encore à lui chaque jour."], 'n', None),
   ('couture-machine', 1.0, 3.0, ["Cette année,", "gardez-le près de vous."], 'n', None),
   ('couture-gros-plan', 0.5, 3.6, ["Un coussin cousu", "dans sa chemise,", "à serrer le soir de Noël."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou souvenir 99 €", "Coussin souvenir 69 €", ""],
  appel="Délai confirmé sous 24 h",
 ),
 'derniermot': dict(
  titre='Une dernière chose',
  plans=[
   (5708391, 1.0, 3.4, ["Si vous pouviez lui dire", "une dernière chose,"], 'hook', None),
   (5708391, 19.5, 2.8, ["ce serait quoi ?"], 'n', None),
   ('photos-mains', 0.3, 3.2, ["Écrivez-le ici.", "Ça mérite d\u2019être dit."], 'n', None),
   ('brume-campagne', 0.5, 3.0, ["Les mots restent.", "Ses vêtements aussi."], 'n', None),
   ('couture-gros-plan', 0.5, 3.6, ["Dans sa chemise,", "un coussin pour garder", "un peu de lui."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin 69 €, cadre 69 €", "Doudou 99 €", ""],
  appel="Cousu à la main en France",
 ),
 'droit': dict(
  titre='Vous avez le droit',
  plans=[
   (10312216, 10.0, 3.2, ["Si Noël vous fait peur", "cette année,"], 'hook', None),
   ('rideaux-soleil', 0.4, 3.0, ["vous avez le droit", "de ne pas aller bien."], 'n', None),
   (6785798, 1.0, 2.8, ["Le droit de pleurer", "à table."], 'n', None),
   ('photos-boite', 1.0, 3.2, ["Le droit de mettre", "son assiette quand même."], 'n', None),
   (6624500, 1.0, 3.2, ["Et le droit de garder", "un morceau de lui", "tout près."], 'n', None),
   ('couture-gros-plan', 0.5, 3.4, ["Dans sa chemise ou son pull,", "un coussin, un doudou."], 'n', None),
   ('brume-campagne', 1.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou 99 €, coussin 69 €", "cousus dans ses vêtements", "Vous n\u2019êtes pas seuls"],
  appel="Abonnez-vous à Lignée",
 ),
 # Coussin souvenir (7 décembre)
 'canape': dict(
  titre='Sa place',
  plans=[
   ('rideaux-soleil', 0.4, 3.4, ["Sa place sur le canapé", "est restée vide."], 'hook', None),
   (5227354, 2.0, 2.8, ["Personne n\u2019ose", "s\u2019y asseoir."], 'n', None),
   ('photos-boite', 1.0, 3.2, ["Sa chemise préférée", "attend dans l\u2019armoire."], 'n', None),
   ('couture-machine', 1.0, 3.4, ["Une couturière partenaire", "en fait un coussin."], 'n', None),
   ('couture-gros-plan', 0.5, 3.2, ["Avec ses boutons,", "sa poche."], 'n', None),
   (6624500, 1.0, 3.2, ["Et il retrouve", "sa place."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin souvenir", "cousu dans sa chemise", "69 €"],
  appel="Cousu à la main en France",
 ),
 'fiche': dict(
  titre='Le coussin souvenir',
  plans=[
   ('couture-gros-plan', 0.3, 3.2, ["Le coussin souvenir,", "ce qu\u2019il faut savoir."], 'hook', None),
   ('photos-boite', 1.0, 3.0, ["Cousu dans sa chemise", "ou son pull."], 'n', None),
   ('couture-machine', 1.0, 3.0, ["Format 40 × 40 cm"], 'n', "69 €"),
   ('couture-gros-plan', 3.0, 3.0, ["Format 50 × 50 cm"], 'n', "79 €"),
   (6624500, 1.0, 3.2, ["Ses boutons et sa poche", "restent à leur place."], 'n', None),
   ('photos-mains', 0.3, 3.2, ["Vous recevez des photos", "pendant la confection."], 'n', None),
   (6785798, 1.0, 3.2, ["Et les tissus restants", "vous sont rendus."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Retour en point relais inclus", "Coussin souvenir 69 €", ""],
  appel="Rien à payer avant confirmation",
 ),
 'famille': dict(
  titre='Un pour chacun',
  plans=[
   ('photos-boite', 1.0, 3.6, ["Vous êtes trois enfants.", "Il reste ses chemises."], 'hook', None),
   (6785798, 1.0, 3.0, ["Personne n\u2019ose", "les partager."], 'n', None),
   ('couture-machine', 1.0, 3.2, ["Et si chacun", "gardait la sienne ?"], 'n', None),
   ('couture-gros-plan', 0.5, 3.0, ["Une chemise,", "un coussin."], 'n', None),
   (6624500, 1.0, 3.4, ["69 € le premier.", "55 € les suivants."], 'n', None),
   ('aube-champs', 8.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin souvenir 69 €", "les suivants 55 €", ""],
  appel="Rien à payer avant confirmation",
 ),
 # Nouveau décor (8 décembre) : promotion de maison-lignee.fr
 'laine': dict(
  titre='Son pull en laine',
  plans=[
   (7794088, 2.0, 3.2, ["Elle portait ce pull", "tous les hivers."], 'hook', None),
   (6646758, 0.0, 3.0, ["On y cherche encore", "son odeur."], 'n', None),
   (5900098, 3.0, 3.0, ["Chaque maille", "a son histoire."], 'n', None),
   (6459999, 8.0, 3.4, ["Une couturière partenaire", "en fait un doudou,", "à la main."], 'n', None),
   (7505275, 3.0, 3.4, ["Pour qu\u2019un enfant", "la garde contre lui."], 'n', None),
   (7794088, 12.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou souvenir", "cousu dans son pull", "99 €"],
  appel="Cousu à la main en France",
 ),
 'placard': dict(
  titre='Son placard',
  plans=[
   (9218096, 0.5, 3.2, ["Son placard", "est toujours plein."], 'hook', None),
   (12908968, 1.0, 3.2, ["Vous n\u2019arrivez", "ni à trier, ni à donner."], 'n', None),
   (7308220, 1.0, 3.2, ["Prenez votre temps.", "Gardez une ou deux pièces."], 'n', None),
   (6459999, 20.0, 3.2, ["Elles peuvent devenir", "un souvenir cousu main."], 'n', None),
   (8030204, 3.0, 3.0, ["Coussin, doudou, cadre."], 'n', None),
   (9218096, 6.0, 4.6, None, 'end', None),
  ],
  fin=["Guide gratuit : que faire", "de ses vêtements", "Souvenirs dès 69 €"],
  appel="Tout est sur notre site",
 ),
 'enfants': dict(
  titre='Les enfants aussi',
  plans=[
   (5894884, 14.0, 3.4, ["Le deuil,", "les enfants le vivent aussi."], 'hook', None),
   (5894884, 22.0, 3.4, ["Ils n\u2019ont pas toujours", "les mots."], 'n', None),
   (5894884, 37.0, 3.4, ["Alors ils serrent", "quelque chose."], 'n', None),
   (6459999, 14.0, 3.2, ["Un doudou cousu", "dans le pull de mamie."], 'n', None),
   (7505275, 6.0, 3.4, ["Pour qu\u2019elle reste", "tout près, la nuit."], 'n', None),
   (7794088, 20.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou souvenir", "cousu dans ses vêtements", "99 €"],
  appel="Cousu à la main en France",
 ),
 'marque': dict(
  titre='Lignée, c\u2019est quoi',
  plans=[
   (6271148, 2.0, 3.4, ["Lignée accompagne", "les familles en deuil."], 'hook', None),
   (9218096, 5.0, 3.2, ["Que faire de ses vêtements ?", "Nous vous guidons."], 'n', None),
   (6459999, 26.0, 3.2, ["Nous cousons ses vêtements", "en souvenirs."], 'n', None),
   (7308220, 4.0, 3.2, ["Doudou, coussin, cadre,", "boîte à souvenirs."], 'n', None),
   (6283473, 1.0, 3.6, ["Et pour préparer l\u2019avenir,", "le carnet « Mes volontés »."], 'n', None),
   (6283473, 4.0, 4.6, None, 'end', None),
  ],
  fin=["Le funéraire, enfin humain", "", ""],
  appel="Guides et carnet gratuits",
 ),
 # Émotion et promotion, décor neuf (7 décembre)
 'fauteuil': dict(
  titre='Son fauteuil',
  plans=[
   (7347890, 1.0, 3.2, ["Son fauteuil", "est resté là."], 'hook', None),
   (5197762, 5.0, 3.2, ["On le regarde", "sans oser s\u2019y asseoir."], 'n', None),
   (9559155, 0.5, 3.0, ["Sa chemise préférée", "attend toujours."], 'n', None),
   (5815279, 4.0, 3.4, ["Une couturière partenaire", "en fait un coussin,", "avec ses boutons."], 'n', None),
   (6343713, 2.0, 3.6, ["Et le fauteuil", "retrouve un peu de lui."], 'n', None),
   (6343713, 12.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin souvenir", "cousu dans sa chemise", "69 €"],
  appel="Cousu à la main en France",
 ),
 'nuit': dict(
  titre='Le soir',
  plans=[
   (7505273, 0.5, 3.4, ["Depuis que papi est parti,", "elle pleure le soir."], 'hook', None),
   (6684197, 13.0, 3.0, ["Elle demande", "où il est."], 'n', None),
   (7794088, 6.0, 3.0, ["Son pull était encore", "dans l\u2019armoire."], 'n', None),
   (6459999, 30.0, 3.2, ["Une couturière", "en a fait un doudou."], 'n', None),
   (6156507, 2.0, 3.8, ["Maintenant,", "elle s\u2019endort contre papi."], 'n', None),
   (6156497, 6.0, 4.6, None, 'end', None),
  ],
  fin=["Doudou souvenir", "cousu dans ses vêtements", "99 €"],
  appel="Cousu à la main en France",
 ),
 'album': dict(
  titre='Les photos',
  plans=[
   (8057772, 1.0, 3.4, ["Certains soirs,", "on ressort les photos."], 'hook', None),
   (11272050, 3.0, 3.0, ["Chaque visage", "serre le cœur."], 'n', None),
   (34393391, 2.0, 3.0, ["On voudrait les garder", "tout près."], 'n', None),
   (6459999, 34.0, 3.4, ["Un cadre en tissu", "cousu dans sa chemise,", "autour de sa photo."], 'n', None),
   (8848813, 3.0, 3.4, ["Pour le transmettre", "à ceux qui viennent."], 'n', None),
   (11272050, 12.0, 4.6, None, 'end', None),
  ],
  fin=["Cadre tissu et photo 69 €", "Boîte à souvenirs 149 €", ""],
  appel="Faits main en France",
 ),
 'table': dict(
  titre='À table',
  plans=[
   (3197793, 8.0, 3.4, ["L\u2019an dernier,", "c\u2019est elle qui servait."], 'hook', None),
   (6252535, 5.0, 3.2, ["Cette année,", "une bougie à sa place."], 'n', None),
   (5197762, 20.0, 3.0, ["Mais on peut garder", "un peu d\u2019elle à table."], 'n', None),
   (7794088, 14.0, 3.2, ["Son pull devient un coussin,", "un doudou, un cadre."], 'n', None),
   (6156497, 1.0, 3.4, ["Un souvenir à offrir", "à chacun pour Noël."], 'n', None),
   (6252535, 25.0, 4.6, None, 'end', None),
  ],
  fin=["Coussin 69 €, cadre 69 €", "Doudou 99 €", ""],
  appel="Cousu à la main en France",
 ),
 # Sur le deuil (7 décembre)
 'calendrier': dict(
  titre='Pas de date de fin',
  plans=[
   (5197762, 2.0, 3.4, ["Le deuil", "n\u2019a pas de date de fin."], 'hook', None),
   (6961946, 2.0, 3.0, ["On vous dira", "de tourner la page."], 'n', None),
   (8057772, 4.0, 2.6, ["Certains jours, ça va."], 'n', None),
   (11272050, 8.0, 3.2, ["D\u2019autres, une photo", "suffit à tout rouvrir."], 'n', None),
   (6252535, 10.0, 2.6, ["C\u2019est normal."], 'n', None),
   (6961946, 7.0, 3.6, ["Vous n\u2019avez pas à aller mieux", "pour rassurer les autres."], 'n', None),
   (5366344, 4.0, 4.6, None, 'end', None),
  ],
  fin=["Abonnez-vous", "pour parler du deuil avec douceur", ""],
  appel="Guides gratuits sur notre site",
 ),
 'quoidire': dict(
  titre='Quoi dire',
  plans=[
   (3197867, 2.0, 3.2, ["Quoi dire à quelqu\u2019un", "en deuil ?"], 'hook', None),
   (8848813, 10.0, 3.0, ["« Je pense à toi. »"], 'n', "1"),
   (34393391, 4.0, 3.2, ["« Tu veux me parler", "de lui ? »"], 'n', "2"),
   (3197793, 15.0, 3.2, ["« Je t\u2019apporte à manger", "mardi. »"], 'n', "3"),
   (5894884, 38.0, 3.6, ["Et parfois, rien.", "Juste être là."], 'n', "4"),
   (6283473, 3.0, 4.6, None, 'end', None),
  ],
  fin=["Abonnez-vous", "pour parler du deuil avec douceur", ""],
  appel="Envoyez-la à un proche",
 ),
 'habitudes': dict(
  titre='Les petites habitudes',
  plans=[
   (9559155, 0.5, 3.2, ["Le deuil, c\u2019est aussi", "les petites habitudes."], 'hook', None),
   (12908968, 2.0, 2.8, ["Laisser ses affaires", "à leur place."], 'n', None),
   (6646758, 0.0, 3.0, ["Dormir avec son pull."], 'n', None),
   (3197867, 8.0, 3.0, ["Mettre son assiette", "par habitude."], 'n', None),
   (6252535, 20.0, 3.2, ["Réécouter son message", "pour entendre sa voix."], 'n', None),
   (7347890, 4.0, 3.6, ["Et vous, quelle est", "votre petite habitude ?"], 'n', None),
   (5197762, 30.0, 4.6, None, 'end', None),
  ],
  fin=["Abonnez-vous", "pour parler du deuil avec douceur", ""],
  appel="Guides gratuits sur notre site",
 ),
 'fetes': dict(
  titre='Noël en deuil',
  plans=[
   (6283473, 1.0, 3.2, ["Noël en deuil :", "4 choses qui aident."], 'hook', None),
   (6271148, 4.0, 3.0, ["Allumer une bougie", "pour lui."], 'n', "1"),
   (3197867, 4.0, 3.0, ["Dire son prénom", "à table."], 'n', "2"),
   (5197762, 12.0, 3.0, ["S\u2019autoriser", "à partir plus tôt."], 'n', "3"),
   (6343713, 4.0, 3.4, ["Garder quelque chose", "à lui, près de vous."], 'n', "4"),
   (35076324, 1.0, 4.6, None, 'end', None),
  ],
  fin=["Abonnez-vous :", "on traverse ça ensemble", ""],
  appel="Souvenirs cousus main sur notre site",
 ),
}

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


def carte_fin(v, path):
    im = Image.new('RGBA', (W, H), (18, 14, 10, 160)); d = ImageDraw.Draw(im)
    logo = Image.open(R + 'images/monogramme-or.png').convert('RGBA'); logo.thumbnail((200, 200))
    im.alpha_composite(logo, ((W - logo.width) // 2, 420))
    f1 = ImageFont.truetype(SERIF, 130); f2 = ImageFont.truetype(ITAL, 66)
    f3 = ImageFont.truetype(SANS, 44); f4 = ImageFont.truetype(ITAL, 56); f5 = ImageFont.truetype(SANS, 28)
    centre(d, 'Lignée', f1, 660, (245, 236, 220, 255))
    y = 850
    for i, t in enumerate(l for l in v['fin'] if l):
        centre(d, t, f2, y, OR if i == len([l for l in v['fin'] if l]) - 1 else (235, 222, 200, 255)); y += 80
    centre(d, v['appel'], f4, y + 40, (235, 222, 200, 255))
    centre(d, 'maison-lignee.fr', f3, y + 150, (245, 236, 220, 235))
    centre(d, 'Images d’illustration', f5, 1560, (245, 236, 220, 150))
    im.save(path)


def carte(lines, style, sur, path):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    size = 104 if style == 'hook' else 84
    f = ImageFont.truetype(SERIF if style == 'hook' else ITAL, size)
    while max(d.textlength(t, font=f) for t in lines) > W - 140:
        size -= 4; f = ImageFont.truetype(SERIF if style == 'hook' else ITAL, size)
    lh = int(size * 1.18); total = lh * len(lines); y0 = (H - total) // 2 - 140
    top = y0 - (150 if sur else 110)
    band = Image.new('L', (W, H), 0); bd = ImageDraw.Draw(band)
    bd.rectangle((0, top, W, y0 + total + 90), fill=140)
    band = band.filter(ImageFilter.GaussianBlur(70))
    sh = Image.composite(Image.new('RGBA', (W, H), (12, 9, 6, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), band)
    sd = ImageDraw.Draw(sh)
    if sur:
        if len(sur) > 6:  # question en sur-titre, italique doré plus petit
            fn = ImageFont.truetype(ITAL, 76)
            while d.textlength(sur, font=fn) > W - 120: fn = ImageFont.truetype(ITAL, fn.size - 4)
            w = d.textlength(sur, font=fn); d.text(((W - w) / 2, y0 - 125), sur, font=fn, fill=OR)
        else:
            fn = ImageFont.truetype(SERIF, 120)
            w = d.textlength(sur, font=fn); d.text(((W - w) / 2, y0 - 175), sur, font=fn, fill=OR)
    for i, t in enumerate(lines):
        w = d.textlength(t, font=f); x = (W - w) / 2; y = y0 + i * lh
        sd.text((x, y + 4), t, font=f, fill=(0, 0, 0, 255))
        d.text((x, y), t, font=f, fill=CREME)
    sh = sh.filter(ImageFilter.GaussianBlur(10)); sh.alpha_composite(im); sh.save(path)


def construire(nom):
    v = V[nom]; tmp = tempfile.mkdtemp(prefix=f'tt-{nom}-'); segs = []
    for i, (clip, st, du, lines, style, sur) in enumerate(v['plans']):
        png = f'{tmp}/o{i}.png'
        carte_fin(v, png) if style == 'end' else carte(lines, style, sur, png)
        src = clip_path(clip)
        cx = {6918039: '1100', 6252535: '2000'}.get(clip, '(iw-ow)/2')  # recadrage horizontal particulier
        vf = (f"scale=w=1080:h=1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920:{cx}:0,"
              "zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,"
              "eq=saturation=0.78:brightness=-0.05:contrast=1.03,colorbalance=rm=0.04:bm=-0.04,vignette=PI/5")
        if style == 'end': vf += ",gblur=sigma=14"
        out = f'{tmp}/s{i}.mp4'
        fc = f"[0:v]{vf}[b];[1:v]format=rgba,fade=t=in:st=0.15:d=0.45:alpha=1[t];[b][t]overlay=0:0,format=yuv420p[v]"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(st), '-t', str(du), '-i', src,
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
    dest = OUT + f'lignee-tiktok-promo-{nom}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-f', 'lavfi', '-t', f'{total:.2f}',
                    '-i', 'anullsrc=r=44100:cl=stereo', '-filter_complex', fc, '-map', '[v]', '-map', f'{len(segs)}:a',
                    '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dest], check=True)
    print(f'{nom}: {total:.1f} s -> {dest}')


if __name__ == '__main__':
    for n in (sys.argv[1:] or list(V)):
        construire(n)
