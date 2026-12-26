# Lignée — site internet

Site statique de Lignée, maison funéraire au juste prix : cercueils et urnes à prix affichés (argument d'entrée), assurance obsèques, souvenirs confectionnés, puis succession et logement.

Un fichier HTML autonome par page (12 pages), tous au même niveau (styles et scripts inclus dans chaque page) :

| Fichier | Page |
|---|---|
| `index.html` | Accueil |
| `formules.html` | Nos formules (Essentiel, Complet, Sérénité) |
| `methode.html` | Comment ça marche |
| `souvenirs.html` | Confection souvenir (sur devis, formulaire de devis) |
| `cercueils.html` | Cercueils et urnes : gamme, prix TTC, comparaison avec le marché |
| `anticiper.html` | Assurance obsèques, coffret « Mes volontés », étude gratuite |
| `notaires.html` | Notaires et professionnels (formulaire pro) |
| `guide.html` | Guide gratuit : que faire après un décès |
| `a-propos.html` | À propos |
| `contact.html` | Contact et demande de visite gratuite |
| `mentions-legales.html` | Mentions légales |
| `cgv.html` | Conditions générales de vente |
| `confidentialite.html` | Politique de confidentialité |

Hébergement : GitHub Pages (aucune étape de build).

## Mettre le site en ligne

1. Sur GitHub : Settings → Pages.
2. Source : « Deploy from a branch », choisir la branche du site et le dossier `/ (root)`, puis Save.
3. Le site est en ligne en une ou deux minutes à l'adresse indiquée par GitHub.
4. Nom de domaine : dans Settings → Pages → Custom domain, saisir le domaine (ex. `maison-lignee.fr`), puis créer chez le registraire les enregistrements DNS indiqués par GitHub. Cocher ensuite « Enforce HTTPS ».

Polices : Cormorant Garamond et Inter sont hébergées avec le site dans `polices/` (licence SIL OFL), sans appel à Google Fonts. Les adresses canoniques et `sitemap.xml` utilisent les URL sans `.html` (ex. `https://maison-lignee.fr/contact`), que GitHub Pages sert directement. Les liens internes utilisent aussi ces adresses sans `.html` (ex. `href="contact"`, `href="./"` pour l'accueil) : une seule adresse par page pour Google. `404.html` est la page d'erreur servie par GitHub Pages (liens absolus en `/`, car elle s'affiche à n'importe quelle profondeur).

Le fichier `.nojekyll` indique à GitHub Pages de servir les fichiers tels quels.

## À compléter avant la mise en ligne

Rechercher et remplacer dans les 9 fichiers :

- Téléphone et WhatsApp : volontairement absents au lancement (pas encore de centre d'appels). Le contact passe par « Être rappelé » (formulaire de `contact.html#formulaire`) et par e-mail. À l'arrivée d'un numéro en 09 ou 03, le rajouter dans l'en-tête, le pied de page, la barre mobile, `contact.html`, le catalogue imprimé et les messages d'erreur des formulaires.
- Formulaires : clé Web3Forms installée (variable `CLE` dans chaque page). Les demandes arrivent sur l'adresse du compte Web3Forms.
- Mentions légales : seul le nom (LIGNÉE) et l'e-mail sont affichés. Les autres lignes (forme, capital, siège, SIREN/RCS, TVA, directeur de publication, habilitation, ORIAS) sont en commentaire HTML dans `mentions-legales.html` : les compléter puis les décommenter. Idem pour le médiateur (section « Médiation »). Le siège peut aussi être ajouté dans `confidentialite.html`.
- `contact@maison-lignee.fr` et `https://maison-lignee.fr` (balises canoniques, `sitemap.xml`, `robots.txt`) si le domaine final est différent.

À faire relire par un juriste : mentions légales, confidentialité, guide « que faire après un décès ». Les CGV (`cgv.html`, liées dans le pied de page) sont une première version à faire valider par le juriste, notamment les conditions des trois garanties et le droit de rétractation.

## Prix et engagements à valider avant la mise en ligne

Les prix de la gamme (cercueils 340 à 1 190 €, urnes 49 à 149 €), la livraison incluse et les descriptions des modèles sont des propositions à valider avec les coûts fournisseurs. Rechercher `340&nbsp;€`, `690&nbsp;€`, etc. dans `index.html` et `cercueils.html`.

## Catalogue imprimé

`catalogue/Lignee-catalogue-2026.pdf` : 8 pages A4 pour la boutique (couverture, pourquoi Lignée a été créée, comment choisir, modèles en stock, modèles sur commande, finitions, urnes et garanties, contact avec QR code et cachet du conseiller).

- Format fini A4 (210 × 297 mm), fonds perdus de 3 mm inclus (fichier en 216 × 303 mm), sans traits de coupe. Polices intégrées (TrueType). Couleurs en RVB : l'imprimeur les convertit en CMJN.
- Conseil d'impression : 8 pages, piqûre à cheval (2 agrafes), papier couché demi-mat 170 g.
- Régénérer après modification de `catalogue/catalogue.html` : `python3 catalogue/generer.py` (Playwright et Chromium).
- Avant impression, vérifier que `maison-lignee.fr` est en ligne (le QR code pointe vers la liste d'attente `https://maison-lignee.fr/cercueils.html#atelier`). Faire valider prix et engagements comme pour le site.
- Les photos viennent du PDF fournisseur (environ 180 ppi réels une fois imprimées) : avec les photos haute définition du fabricant, l'impression sera plus nette.

## Fiche produit et vue 3D

Un clic sur un cercueil (page `cercueils.html`, ou lien `cercueils.html#modele-heritage` depuis n'importe quelle page) ouvre sa fiche : vue 3D à faire tourner, photo réelle, choix de la teinte, des poignées, de l'emblème, du capiton et de la gravure de la plaque, caractéristiques, conformité, livraison. « Demander ce cercueil » ouvre `contact.html` avec la demande pré-remplie.

Fichiers dans `js/` : `fiche.js` (fiche, données des modèles), `cercueil3d.js` (modèles 3D construits en code d'après les photos), `three.module.min.js`, `OrbitControls.js`, `RoomEnvironment.js` (Three.js r160, licence MIT, hébergé avec le site). La 3D ne se charge qu'à l'ouverture d'une fiche ; sans WebGL, la fiche reste utilisable avec la photo.

À confirmer auprès du fournisseur : les cinq teintes (chêne clair, naturel, miel, acajou, noyer) et les trois capitons (blanc, ivoire, champagne) proposés pour chaque modèle, et la remise d'une attestation de conformité du fabricant (promise dans l'onglet Conformité).

## Souvenirs : forfaits à prix fixe

Page `souvenirs.html`, « Fait dans nos ateliers » (à n'afficher que pour ce qui est réellement confectionné par Lignée). Prix proposés, à valider avec les coûts réels :

| Forfait | Prix TTC |
|---|---|
| Coussin | 59 € |
| Doudou | 89 € |
| Cadre | 69 € |
| Boîte en bois | 149 € |
| Bijou empreinte digitale ou écriture | 129 € |
| Bijou mèche de cheveux | 149 € |

Offre affichée : à partir de trois objets, le quatrième est offert. Section « Votre idée, nous la fabriquons » : tout autre objet sur devis gratuit sous 48 heures. Aucun bijou contenant des cendres (interdit par la loi).

## Gamme photographiée (catalogue fournisseur)

Photos tirées du catalogue fournisseur, modèles de style européen uniquement, dans `images/catalogue/` :

| Modèle Lignée | Réf. fournisseur | Disponibilité | Prix proposé |
|---|---|---|---|
| Sobre | IT249 | En stock | 340 € |
| Tradition | IT266 | En stock | 690 € |
| Floral | IT277 | Sur commande | 890 € |
| Héritage | E666 | Sur commande | 1 190 € |

Finitions au choix (section « Personnaliser » de `cercueils.html`) : poignées H001, H005, H012, H032 ; emblèmes D051 (crucifix), D055 (croix latine), D010 (croix huguenote), D009 (étoile de David), D014 (rose) ; plaque DP011.

Engagements affichés à tenir réellement (sections « Notre contrôle qualité » et « Vérifiez ») : contrôle en quatre points de chaque cercueil (bois, finitions, intérieur, commande), devis signé avant toute commande, paiement après signature, adhésion à un médiateur de la consommation, numéro d'habilitation dans les mentions légales.

À confirmer auprès du fournisseur avant la mise en ligne : essence du bois (le site affirme « bois massif uniquement »), épaisseur réglementaire, compatibilité crémation des modèles Sobre, Tradition et Floral, délais réels des modèles sur commande.

Les trois garanties affichées (prix le plus bas garanti avec remboursement de la différence, bois massif contrôlé un par un avec remplacement en cas de défaut, livraison avant les obsèques ou remboursement) sont des engagements contractuels : à reprendre dans les CGV et à tenir dans la réalité, sinon ils deviennent une pratique commerciale trompeuse.

La vente de cercueils et d'urnes exige l'habilitation funéraire préfectorale, l'assurance obsèques l'inscription ORIAS : leurs numéros sont à renseigner dans `mentions-legales.html` avant toute vente.

## Vidéos

Les vidéos du dossier `videos/` viennent de Pexels (licence Pexels : utilisation libre, y compris commerciale, sans attribution obligatoire). Elles sont téléchargées et compressées par l'Action GitHub `.github/workflows/videos.yml` à partir de la liste `videos/sources.txt` (une ligne `final <id Pexels> <nom>` par vidéo). Pour en ajouter une, ajoutez une ligne et poussez : l'Action ajoute `videos/<nom>.mp4` et son image d'affiche `videos/<nom>.jpg`.

## Objection « pompe funèbre » (test persona, novembre 2026)

Sur 20 familles simulées, 20 refusent pour la même raison : leur pompe funèbre. Réponses ajoutées au site, à tenir dans la réalité :

- Lignée appelle elle-même la pompe funèbre et obtient son **accord écrit avant tout paiement** (copie au client). Sans accord, rien n'est dû (CGV art. 2 et 4).
- Garantie « Livré à temps » : créneau écrit, et en cas d'imprévu **un cercueil en stock de valeur égale ou supérieure livré sans supplément** (CGV art. 6). Obsèques dans les 7 jours : modèles en stock uniquement (CGV art. 5). Cela suppose un stock réel et un transporteur express.
- Calculateur d'économie (`cercueils.html#economie`) : prix du cercueil sur le devis de la pompe funèbre, comparé au modèle Lignée.
- Nouvelle page `pompes-funebres.html` : programme partenaire (charte de réception sans frais de manutention, familles adressées, tarifs pros sur demande). À créer réellement : la charte d'une page et la liste des partenaires.
- À faire valider par le juriste : la phrase de la FAQ sur le libre choix du prestataire et la ligne cercueil séparée sur le devis.

## Lancement (novembre 2026) : en attendant l'habilitation et l'ORIAS

- Le site ne mentionne plus l'habilitation préfectorale (encart remplacé par « Aucune pression »). **Aucune vente de cercueil ou d'urne avant l'habilitation** : on recueille des demandes et on rappelle, sans signer de devis.
- Assurance obsèques : Lignée n'est pas intermédiaire. Elle transmet la demande à un partenaire immatriculé à l'ORIAS (consentement dans le formulaire, mention dans `confidentialite.html`). Au rappel, ne pas présenter ni conseiller de contrat : passer la main au partenaire. Piste : se faire inscrire comme mandataire d'intermédiaire par ce partenaire.
- Quand les numéros arrivent : les renseigner dans `mentions-legales.html`, remettre la phrase d'habilitation dans les mentions du catalogue (`catalogue/catalogue.html`, page 8) et remettre l'encart « Habilitation préfectorale » (historique git).

## Nouvelle structure (7 novembre 2026) : trois univers

- Menu : Boutique souvenirs · Préparer ses obsèques · Après un décès · À propos · Contact.
- **Se souvenir** : `souvenirs.html` (boutique, 6 produits, formulaire de commande `#commande`, présélection par `#commande?produit=coussin`), `doudou.html` (fiche avec total calculé). Prix : doudou 99 € puis 79 €, coussin 69 € puis 55 €, grand format +10 €, retour à domicile +5 € (à confirmer avec la couturière). Paiement : la commande arrive par Web3Forms, on confirme sous 24 h avec un lien de paiement (Stripe dès que la société est créée).
- **Préparer** : `anticiper.html` (emplacement du partenaire assureur prêt en commentaire HTML, à décommenter une fois signé) ; `cercueils.html` en « Ouverture prochaine » avec liste d'attente (`#atelier`), aucune vente avant l'habilitation.
- **Traverser** : `guide.html`.
- **Le logement** (remis en ligne le 9 novembre 2026, rattaché à « Après un décès ») : `formules.html` (formules Essentiel, Complet, Sérénité), `methode.html`, `notaires.html`. Entrée « Le logement » dans le menu, liens dans le pied de page, section `guide.html#logement`, carte « Traverser » de l'accueil. Demandes par `contact.html#visite` (sujet « Le logement d'un proche »). Hors CGV : devis et mandat signés par intervention.
- Domaine : `maison-lignee.fr` (adresse `contact@maison-lignee.fr` à créer). Le fichier `CNAME` n'est ajouté qu'une fois les DNS configurés chez le registraire, sinon le site devient inaccessible.
- Catalogue PDF : à régénérer (`python3 catalogue/generer.py`) avant impression, le QR code pointe désormais vers maison-lignee.fr.

## Paiement en ligne du doudou et du coussin

Sur `doudou.html` et `coussin.html`, le client paie dans la page (carte, Apple Pay, Google Pay) sans quitter le site, puis arrive sur `merci.html`, qui vérifie le paiement.

- `js/paiement.js` : affichage du paiement (Stripe Elements). Repli si le serveur ne répond pas : la commande part en réservation par e-mail et Lignée envoie un lien de paiement.
- `api/worker.js` : serveur de paiement (Cloudflare Workers, `https://lignee-paiement.muddy-fog-dddb.workers.dev`). **Les prix y sont recalculés** : 1er objet 99 € (doudou) ou 69 € (coussin), suivants 79 € ou 55 €, +10 € par pièce en grande taille, +5 € retour à domicile. **Tout changement de prix se fait dans les pages ET dans `api/worker.js`.**
- `.github/workflows/api.yml` : met le serveur en ligne à chaque modification de `api/`, puis vérifie qu'il répond et que Stripe accepte la clé. Secrets GitHub : `CLOUDFLARE_API_TOKEN`, `STRIPE_SECRET_KEY` (clé limitée Stripe).
- Domaine `maison-lignee.fr` enregistré dans Stripe pour Apple Pay, Google Pay et Link.
- Chaque commande arrive aussi par e-mail (Web3Forms) avec son numéro `LS-…`, retrouvable dans Stripe.
- **E-mail « Merci pour votre commande »** envoyé automatiquement au client dès que le paiement est validé (logo, numéro de commande, récapitulatif, total payé, la suite, annulation possible avant la confection). Modèle : `api/mail.js`. Déclenché par le webhook Stripe `checkout.session.completed` vers `https://lignee-paiement.muddy-fog-dddb.workers.dev/stripe`, et en secours par l'arrivée du client sur `merci.html`. Jamais deux fois (clé d'idempotence par paiement). Le serveur relit toujours la commande chez Stripe : rien n'est envoyé pour une commande non payée ou hors Lignée (numéro `LS-…`).
  - Envoi par Resend (gratuit jusqu'à 3 000 e-mails par mois), expéditeur `Lignée <commande@maison-lignee.fr>`, réponses vers `contact@maison-lignee.fr` (adresse à créer si ce n'est pas fait).
  - Mise en route : 1) compte sur resend.com ; 2) Domains → Add domain → `maison-lignee.fr`, région Ireland (EU), puis copier chez le registraire les enregistrements DNS affichés (DKIM, SPF du sous-domaine `send`) et attendre « Verified » ; 3) API Keys → Create (permission « Sending access », domaine maison-lignee.fr) ; 4) GitHub → Settings → Secrets and variables → Actions → New secret `RESEND_API_KEY` ; 5) relancer l'Action « Serveur de paiement » (Actions → Run workflow).
  - Sans clé Resend, rien ne part (avertissement dans l'Action).
- À tenir : e-mail sous 24 h ouvrées après le paiement (adresse d'envoi des vêtements et délai) ; remboursement intégral en cas d'annulation avant le début de la confection (CGV art. 7).

## Avis clients vérifiés (décembre 2026)

Seuls les clients dont la commande est payée peuvent laisser un avis. Les avis s'affichent sur chaque fiche produit (note près du prix + bloc « Ce qu'en disent les familles »), sur `souvenirs.html`, sur l'accueil et sur la page `avis.html` (tous les avis, filtres, tri, règles de publication). **Tant qu'aucun avis n'est publié, rien ne s'affiche** (sauf un court message sur `avis.html`). La note est aussi ajoutée aux données structurées Google des fiches produit (étoiles dans les résultats de recherche).

- **Invitation automatique** : chaque jour à 8 h UTC, le serveur envoie un e-mail « Votre doudou vous plaît-il ? » aux clients payés il y a 30 jours (`DELAI_INVITATION_JOURS` dans `api/avis.js`). Une seule invitation par commande, sans relance. Le lien personnel est `https://maison-lignee.fr/avis?c=<id de session Stripe>` : on peut aussi l'envoyer à la main (l'id `cs_live_…` se trouve dans Stripe, paiement → Checkout Session).
- **Publication immédiate**, sans tri des notes (obligation légale de transparence, art. L111-7-2 du Code de la consommation : les règles sont affichées sur `avis.html#regles`).
- **Chaque nouvel avis arrive par e-mail sur contact@maison-lignee.fr**, avec un bouton « Répondre ou masquer » (lien privé, ne pas transférer) : réponse publique signée « La maison Lignée », ou retrait pour l'un des motifs affichés (injure, données d'un tiers, hors sujet, publicité, demande de l'auteur). **Une note basse n'est jamais un motif de retrait.** Le client est prévenu par e-mail du motif et peut publier un nouvel avis.
- Fichiers : `api/avis.js` (serveur, e-mails, page de gestion), routes dans `api/worker.js`, `js/avis.js` (affichage et formulaire), `avis.html`.
- Stockage : Cloudflare KV `lignee-avis` (liaison `AVIS` dans `api/wrangler.toml`). Les e-mails partent par Resend (même clé que la confirmation de commande).
- Aucun avis ne doit être rédigé par Lignée ou par un proche, ni acheté ou récompensé : c'est une pratique commerciale trompeuse.

## Parcours client du doudou, sans geste manuel (décembre 2026)

1. **Le client choisit sur `doudou.html`** : un des 6 modèles du carnet (L'Ours, Le Lapin, Le Chat, Le Doudou plat, Le Cœur, Votre idée), la taille, la quantité, et s'il le souhaite la personnalisation (prénom ou date brodés pour Le Cœur et Votre idée uniquement, vêtement pour le corps, pour les détails, ce qu'il veut garder). Tout est facultatif sauf le modèle, et modifiable jusqu'à la première coupe. Lien direct vers un modèle : `doudou?modele=lapin#commande` (`ours`, `lapin`, `chat`, `plat`, `coeur`, `idee`). Le choix se fait uniquement sur la page (plus de carnet PDF à renvoyer). Dessins : `images/souvenirs/modeles/`.
2. **Il paie** : le modèle figure dans le libellé Stripe et sur la facture ; la personnalisation est enregistrée dans la commande Stripe (métadonnées `perso_…`), y compris si elle est tapée juste avant de payer (`POST /session/perso`).
3. **Il reçoit aussitôt, sans rien faire de votre côté**, l'e-mail « Merci pour votre commande » avec : le récapitulatif, **sa facture Stripe en PDF jointe** + bouton « Voir ma facture en ligne », le bloc « Votre choix », et la suite en 5 étapes (nous vous écrivons, vous nous confiez ses vêtements, nous validons ensemble, nous cousons, vous le recevez).
4. **Lignée reçoit** l'avis de commande Web3Forms avec le modèle et la personnalisation. Tout est aussi dans Stripe (paiement → métadonnées).

Délai de confection du doudou : **une semaine** après réception des vêtements (`DELAIS` dans `api/mail.js`, et texte de `doudou.html`).

Seul geste restant : l'e-mail sous 24 h avec l'adresse d'envoi des vêtements. **Pour le supprimer**, remplir `ADRESSE_ENVOI` dans `api/mail.js` (une ligne par élément, ex. `['Lignée · Atelier', '12 rue …', '75000 Paris']`) : l'adresse, les consignes d'emballage et le numéro de commande sont alors donnés dès la confirmation, et l'étape « Nous vous écrivons » disparaît.

**À régler dans Stripe** : la facture affiche le nom public et l'adresse du compte Stripe (actuellement ceux d'une autre activité). Stripe → Paramètres → Informations publiques sur l'entreprise / Factures : mettre « Lignée » ; idéalement un compte Stripe dédié à Lignée une fois la société créée, avec SIREN et mention TVA.

## Suivi de commande et atelier (décembre 2026)

Chaque commande payée est enregistrée automatiquement (webhook Stripe) et suit six étapes : **commande confirmée → vêtements reçus → votre accord → en confection → expédiée → reçue** (ou annulée). Le client reçoit un e-mail à chaque étape et suit tout sur sa page personnelle.

**Côté client : `suivi.html`** (lien `https://maison-lignee.fr/suivi?c=<id de session Stripe>`, dans l'e-mail de confirmation et sur `merci.html`) :
- l'étape en cours, les nouvelles et les photos de l'atelier ;
- **la proposition à valider en un clic** (« Je valide, vous pouvez commencer ») ou un changement à demander : rien n'est coupé avant son accord ;
- **l'annulation en ligne tant que la confection n'a pas commencé**, avec remboursement intégral automatique par Stripe (CGV art. 7) ;
- le numéro et le lien de suivi du colis, puis « Je l'ai bien reçu ».

**Côté Lignée : l'atelier**, `https://lignee-paiement.muddy-fog-dddb.workers.dev/atelier` (à mettre en favori, fonctionne sur téléphone) :
- Connexion sans mot de passe : saisir son adresse, un lien valable 15 minutes arrive par e-mail. Session de 30 jours. Adresses autorisées : `ATELIER` dans `api/commandes.js` (aujourd'hui `contact@maison-lignee.fr`). **Pour donner accès à la couturière**, y ajouter son adresse et pousser.
- Liste des commandes par étape. Une commande est signalée « à surveiller » quand elle reste trop longtemps dans une étape (vêtements attendus 21 j, proposition à faire 3 j, attente du client 5 j, confection 14 j, expédiée 10 j : `ALERTES`).
- Fiche de commande : informations client et personnalisation, historique, et un bouton par action : **Vêtements reçus**, **Envoyer la proposition**, **Le client a donné son accord** (s'il a répondu par téléphone), **Envoyer des nouvelles**, **Marquer expédiée** (Colissimo, Chronopost, Mondial Relay : le lien de suivi se fait tout seul), **Marquer livrée**, **Annuler et rembourser**. Photos prises au téléphone, réduites automatiquement. Notes privées (jamais montrées au client). Correction d'étape sans e-mail.
- **Écrire au client** : modèles d'e-mails (colis envoyé, arrivé au point relais, retard, vêtements attendus ou reçus, confection en cours, question, terminé, après la livraison, avis, message libre) remplis avec le prénom, le souvenir et le suivi du colis, modifiables avant l'envoi, avec photos. Pour un colis : transporteur et numéro de suivi à saisir, l'e-mail affiche le numéro et un bouton « Suivre le colis », et la commande passe en « Expédiée ». « Vêtements bien reçus » la passe en confection (plus d'étiquette à créer pour le client) et lui demande son point relais s'il manque. Seuls les modèles qui conviennent à l'étape sont proposés. Le message s'ajoute à l'historique et à la page de suivi du client. Textes dans `api/modeles.js`.
- L'atelier reçoit un e-mail à chaque nouvelle commande et à chaque réponse du client (accord, demande de changement, annulation, réception), avec un bouton vers la fiche.
- « Récupérer les commandes Stripe » ajoute les commandes payées des 90 derniers jours absentes de l'atelier (commandes passées avant cette mise à jour, webhook manqué), sans e-mail au client : régler ensuite leur étape avec « Corriger l'étape ».

Invitation à donner son avis : pour une commande suivie, elle part 4 jours après la réception confirmée (ou 10 jours après l'expédition), et non plus 30 jours après le paiement.

- **Marquer livrée** : bouton sur la liste (commandes expédiées) et sur la fiche, avec la date réelle ; « Remis en main propre » si le souvenir n'est pas passé par un transporteur. La fiche affiche alors « Travail terminé ». Avec une étiquette Boxtal, la livraison se marque seule.

**Comptes** (`/atelier/comptes`, onglet « Comptes ») : chiffre d'affaires, dépenses, bénéfice, commandes livrées, par mois, par an, par souvenir et par commande, avec export pour Excel.
- Comptés seuls : ventes, remboursements et vrais frais Stripe (relevé chaque heure et à l'ouverture d'une fiche), étiquettes Boxtal créées par l'atelier ou le client. Une étiquette achetée directement sur boxtal.com est comptée en collant son numéro de commande sur la fiche (l'API Boxtal n'a pas de liste des commandes).
- **À saisir** : le coût habituel par pièce (Réglages, en bas de page), le coût réel d'une commande si besoin (sur sa fiche), les autres dépenses (publicité, matériel…). Le prix de la couturière se saisit à part. S'il manque, la page prévient que le bénéfice est surestimé.
- TVA : « pas de TVA » par défaut, à changer dans les réglages si la société la facture. Bénéfice avant impôts et cotisations. Tout ce qui touche une commande compte au mois de son paiement.
- Réservés à `contact@maison-lignee.fr` et au président via l'Espace : une adresse ajoutée pour la couturière voit les commandes et leur prix, sans les coûts ni le bénéfice.
- Fichier : `api/comptes.js` (clés KV `dep:` et `compta:reglages`).

Fichiers : `api/commandes.js` (données, e-mails, atelier), routes dans `api/worker.js`, `suivi.html` et `js/suivi.js`. Stockage : même espace Cloudflare KV que les avis (clés `cmd:`, `photo:`). Aucun nouveau secret.

## Étiquette d'envoi prépayée (Boxtal, Mondial Relay)

La famille n'a plus d'adresse à attendre ni d'envoi à payer. Sur sa page de suivi, quand elle est prête, elle confirme son adresse et son portable (obligatoires pour le transporteur) et choisit le poids du colis (1, 2 ou 5 kg). L'étiquette est commandée chez Boxtal en **Mondial Relay, de point relais à point relais** (offre `MONR-CpourToi`). Elle s'affiche sur la page, part par e-mail en PDF joint, et la famille dépose le colis dans **n'importe quel point Mondial Relay**.

- **Point de réception** : consigne Mondial Relay du Lidl, 2 rue Hélène Boucher, 54300 Moncel-lès-Lunéville (`RECEPTION_POINT` dans `api/etiquette.js`). Son code Boxtal est cherché automatiquement puis gardé 30 jours. Pour changer de point, modifier `RECEPTION_POINT` (ou y mettre directement `code`).
- **Suivi du colis** relevé chaque heure : la famille voit « Colis déposé », « En chemin vers l'atelier »… et **l'atelier reçoit l'e-mail « Colis arrivé au point de réception »** dès qu'il est à retirer (code de retrait envoyé par SMS par Mondial Relay au téléphone de réception). Une fois retiré, cliquer sur « Vêtements reçus » avec une photo, comme avant.
- **Seules les étiquettes demandées sont payées** (prélèvement sur le compte Boxtal). Dans l'atelier, « Annuler l'étiquette » la fait rembourser par Boxtal tant que le colis n'est pas déposé et permet à la famille d'en créer une autre. Boxtal annule d'elle-même une étiquette inutilisée après 30 jours.
- Si Boxtal refuse une étiquette (adresse, téléphone), la famille voit un message clair et l'atelier reçoit un e-mail avec la raison.

**Mise en route** :
1. Compte pro sur boxtal.com, moyen de paiement enregistré.
2. Boxtal → espace développeur → créer une application **API v3** → noter la clé d'accès et la clé secrète.
3. GitHub → Settings → Secrets and variables → Actions, créer : `BOXTAL_ACCESS_KEY`, `BOXTAL_SECRET_KEY`, `RECEPTION_PRENOM`, `RECEPTION_NOM` (la personne qui retire les colis, pièce d'identité au nom), `RECEPTION_TELEPHONE` (son portable). Ces données restent secrètes, hors du code public.
4. Actions → « Serveur de paiement » → Run workflow.
5. Atelier → bouton **« Tester Boxtal »** : il doit afficher le point Lidl trouvé et la catégorie « vêtements ». Puis faire une vraie commande test et créer l'étiquette.

Tant qu'un de ces secrets manque, rien ne change : la page de suivi et l'e-mail de confirmation gardent « nous vous écrivons sous 24 h avec l'adresse ». Option test : secret `BOXTAL_SANDBOX` = `1` avec les clés d'un compte de test Boxtal (non poussé par l'Action : à ajouter avec `wrangler secret put`).

Fichiers : `api/etiquette.js` (Boxtal), intégration dans `api/commandes.js`, formulaire dans `js/suivi.js`. La tâche planifiée du Worker tourne désormais toutes les heures (`wrangler.toml`), les invitations à donner son avis restant à 8 h UTC.
