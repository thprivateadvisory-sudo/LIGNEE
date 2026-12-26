/* Lignée · modèles d'e-mails « Écrire au client » de l'atelier.

   Dans la fiche d'une commande, l'atelier choisit un modèle : l'objet et le message se remplissent avec le prénom,
   le souvenir, le suivi du colis… Tout reste modifiable avant l'envoi. L'étape de la commande suit
   l'e-mail (« Vêtements bien reçus » la passe en confection, « Colis envoyé » en expédiée) ; ils s'ajoutent à l'historique et à la page de suivi du client.

   Pour ajouter un modèle : une entrée de plus dans MODELES. Champs :
     nom      libellé dans la liste
     etapes   étapes où le modèle est proposé (l'e-mail doit toujours dire la même chose que la page de suivi)
     vers     (facultatif) étape atteinte à l'envoi : la commande avance avec l'e-mail
     si       (facultatif) autre condition sur la commande
     objet    objet de l'e-mail
     texte    paragraphes du message (« Bonjour … » et la signature sont ajoutés seuls)
     colis    (facultatif) true : champs transporteur et numéro de suivi, encart « Suivre le colis » dans l'e-mail
     bouton   (facultatif) [lien, libellé] ; par défaut « Suivre ma commande »
     aide     (facultatif) rappel affiché à l'atelier, jamais envoyé
   Un texte entre [crochets] est à compléter : l'e-mail ne part pas tant qu'il en reste. */

import { prenom, lienSuivi, DELAIS, EMBALLAGE } from './mail.js';
import { lienAvis } from './avis.js';

const VETEMENTS = ['doudou', 'coussin', 'cadre'];

/* Accords : « votre doudou est terminé », « votre plaque est terminée », « vos doudous sont terminés ». */
const COURTS = {
  doudou: ['doudou', 'doudous', 0], coussin: ['coussin', 'coussins', 0], cadre: ['cadre', 'cadres', 0],
  boite: ['boîte à souvenirs', 'boîtes à souvenirs', 1], bijou: ['bijou', 'bijoux', 0], plaque: ['plaque', 'plaques', 1]
};
function mots(c) {
  const [un, des, fem] = COURTS[c.objet] || ['souvenir', 'souvenirs', 0];
  const pl = c.quantite > 1;
  return {
    votre: (pl ? 'vos ' : 'votre ') + (pl ? des : un), Votre: (pl ? 'Vos ' : 'Votre ') + (pl ? des : un),
    e: (fem ? 'e' : '') + (pl ? 's' : ''), est: pl ? 'sont' : 'est', a: pl ? 'ont' : 'a',
    Il: (fem ? 'Elle' : 'Il') + (pl ? 's' : ''), il: (fem ? 'elle' : 'il') + (pl ? 's' : ''),
    nt: pl ? 'nt' : '', part: pl ? 'partent' : 'part', livrer: `${pl ? 'les' : fem ? 'la' : 'le'} livrer`, retirer: `${pl ? 'les' : fem ? 'la' : 'le'} retirer`, attend: pl ? 'attendent' : 'attend'
  };
}
const point = c => c.livraison !== 'domicile' && c.destination && c.destination.point || null;

/* Le client n'a pas encore dit où recevoir son souvenir (question posée sur sa page de suivi, si Boxtal est actif). */
const sansAdresse = c => c.boxtal && !c.destination && !(c.envoi && c.envoi.statut !== 'annulee');

export const MODELES = {
  envoye: {
    nom: 'Colis envoyé',
    etapes: ['payee', 'recus', 'proposition', 'confection', 'expediee'], vers: 'expediee',
    objet: (c, m) => `${m.Votre} ${m.a} été envoyé${m.e}`,
    texte: (c, m) => [
      `Bonne nouvelle : ${m.votre} ${m.a} été envoyé${m.e}. ${m.Il} ${m.est} en route vers ${c.livraison === 'domicile' ? 'votre domicile' : point(c) ? 'votre point relais « ' + point(c).nom + ' »' : 'votre point relais'}.`,
      `Nous ${m.nt ? 'les ' : 'l’'}avons préparé${m.e} avec beaucoup de soin. Nous espérons qu’${m.il} vous apporter${m.nt ? 'ont' : 'a'} un peu de douceur.`
    ],
    colis: true
  },
  relais: {
    nom: 'Colis arrivé au point relais',
    etapes: ['expediee'],
    si: c => c.livraison !== 'domicile',
    objet: (c, m) => `${m.Votre} vous ${m.attend} au point relais`,
    texte: (c, m) => [
      `${m.Votre} ${m.est} bien arrivé${m.e}${point(c) ? ` au point relais « ${point(c).nom} », ${point(c).adresse}` : ' à votre point relais'}.`,
      'Pour retirer votre colis, munissez-vous d’une pièce d’identité et du code de retrait envoyé par le transporteur. Pensez à y passer dans les prochains jours : au-delà du délai de garde, le colis nous est retourné.'
    ],
    colis: true
  },
  retardcolis: {
    nom: 'Colis retardé par le transporteur',
    etapes: ['expediee'],
    objet: () => 'Votre colis a un peu de retard',
    texte: () => [
      'Votre colis met plus de temps que prévu à vous parvenir. Nous le suivons de près et nous avons contacté le transporteur.',
      'Vous n’avez rien à faire : nous vous écrivons dès que nous avons du nouveau. Nous sommes désolés pour cette attente.'
    ],
    colis: true,
    aide: () => 'Ce message dit que vous avez contacté le transporteur : faites-le avant, ou modifiez la phrase.'
  },
  attente: {
    nom: 'Rappel : nous attendons les vêtements',
    etapes: ['payee'],
    si: c => VETEMENTS.includes(c.objet),
    objet: () => 'Vos vêtements : quand vous le souhaitez',
    texte: (c, m) => [
      `Nous n’avons pas encore reçu les vêtements pour ${m.votre}. Prenez le temps qu’il vous faut : votre commande vous attend, il n’y a aucune urgence.`,
      EMBALLAGE,
      'Si quelque chose vous bloque (le choix du vêtement, l’envoi, l’impression de l’étiquette), répondez à cet e-mail : nous trouvons une solution ensemble.'
    ]
  },
  recus: {
    nom: 'Vêtements bien reçus',
    etapes: ['payee', 'recus'], vers: 'confection', si: c => VETEMENTS.includes(c.objet),
    objet: () => 'Nous avons bien reçu vos vêtements',
    texte: (c, m) => [
      'Vos vêtements sont bien arrivés à l’atelier. Ils sont rangés à part et manipulés avec le plus grand soin.',
      `La confection de ${m.votre} commence, à la main.${DELAIS[c.objet] ? ` Comptez environ ${DELAIS[c.objet]}.` : ''} Nous vous prévenons dès qu’${m.il} ${m.part}.`,
      sansAdresse(c) ? (c.livraison === 'domicile' ? `Une seule chose à faire de votre côté : nous indiquer l’adresse où ${m.livrer}, avec le bouton ci-dessous.` : `Une seule chose à faire de votre côté : choisir le point relais où ${m.retirer}, avec le bouton ci-dessous.`) : ''
    ],
    bouton: c => sansAdresse(c) ? [lienSuivi(c.session) + '#retour', c.livraison === 'domicile' ? 'Indiquer mon adresse' : 'Choisir mon point relais'] : null
  },
  encours: {
    nom: 'Confection en cours',
    etapes: ['confection'],
    objet: (c, m) => `${m.Votre} ${m.est} en cours de confection`,
    texte: (c, m) => [
      `Un petit mot de l’atelier : ${m.votre} ${m.est} en cours de confection, à la main.${DELAIS[c.objet] ? ` Comptez environ ${DELAIS[c.objet]}.` : ''}`,
      `Nous vous prévenons dès qu’${m.il} ${m.part}.`
    ]
  },
  question: {
    nom: 'Une question avant de continuer',
    etapes: ['payee', 'recus', 'proposition', 'confection'],
    objet: (c, m) => `Une question pour ${m.votre}`,
    texte: (c, m) => [
      `Avant de continuer ${m.votre}, nous avons besoin de votre avis :`,
      '[votre question]',
      'Répondez simplement à cet e-mail. Nous reprenons dès votre réponse.'
    ]
  },
  retard: {
    nom: 'La confection prend du retard',
    etapes: ['confection'],
    objet: (c, m) => `${m.Votre} demande${m.nt} un peu plus de temps`,
    texte: (c, m) => [
      `La confection de ${m.votre} demande un peu plus de temps que prévu. Nous préférons prendre ce temps plutôt que de nous presser.`,
      'Nouvelle date d’envoi prévue : [date].',
      'Nous sommes désolés pour cette attente et vous remercions de votre patience.'
    ]
  },
  termine: {
    nom: 'Souvenir terminé, bientôt envoyé',
    etapes: ['confection', 'proposition'],
    objet: (c, m) => `${m.Votre} ${m.est} terminé${m.e}`,
    texte: (c, m) => [
      `${m.Votre} ${m.est} terminé${m.e}. ${m.Il} ${m.part} dans les prochains jours, et nous vous écrivons dès l’envoi.`
    ],
    si: c => !c.boxtal
  },
  recu: {
    nom: 'Après la livraison : tout va bien ?',
    etapes: ['expediee', 'livree'],
    objet: (c, m) => `${m.Votre} ${m.est}-${m.il} bien arrivé${m.e} ?`,
    texte: (c, m) => [
      `${m.Votre} ${m.a} dû vous parvenir. Nous espérons qu’${m.il} vous ${m.nt ? 'plaisent' : 'plaît'}.`,
      'Si le moindre détail ne va pas, répondez à cet e-mail : nous ferons le nécessaire.',
      'Merci de nous avoir confié ce qui compte pour vous.'
    ]
  },
  avis: {
    nom: 'Demander un avis',
    etapes: ['livree'],
    objet: () => 'Votre avis nous aiderait beaucoup',
    texte: (c, m) => [
      `Nous espérons que ${m.votre} vous apporte${m.nt} un peu de réconfort.`,
      'Si vous le souhaitez, vous pouvez partager votre avis, quel qu’il soit. Il aide d’autres familles à choisir, et cela ne prend qu’une minute.',
      'Merci de votre confiance.'
    ],
    bouton: c => [lienAvis(c.session), 'Donner mon avis'],
    aide: () => 'Une invitation à donner son avis part déjà seule quelques jours après la livraison.'
  },
  libre: {
    nom: 'Message libre', objet: () => 'Un mot de la maison Lignée', texte: () => ['[votre message]']
  }
};

const PAR_ETAPE = { payee: 'attente', recus: 'recus', proposition: 'question', confection: 'encours', expediee: 'envoye', livree: 'recu', annulee: 'libre' };

/* Modèles proposés pour une commande, déjà remplis. Le premier choisi correspond à son étape. */
/* boxtal : étiquettes de retour actives (la page de suivi demande alors où recevoir le souvenir). */
export function modelesPour(commande, boxtal) {
  const c = { ...commande, boxtal };
  const m = mots(c), pr = prenom(c.nom);
  const liste = Object.entries(MODELES).filter(([, x]) => (!x.etapes || x.etapes.includes(c.etape)) && (!x.si || x.si(c))).map(([cle, x]) => ({
    cle, nom: x.nom, objet: x.objet(c, m),
    texte: [`Bonjour${pr ? ' ' + pr : ''},`, ...x.texte(c, m)].filter(Boolean).join('\n\n'),
    aide: x.aide ? x.aide(c) : '', colis: !!x.colis,
    vers: x.vers && x.vers !== c.etape ? x.vers : ''
  }));
  // Colis de vêtements arrivé : le client attend « bien reçus », pas un rappel.
  const voulu = c.etape === 'payee' && c.etiquette && c.etiquette.arrivee ? 'recus' : PAR_ETAPE[c.etape];
  const defaut = liste.some(x => x.cle === voulu) ? voulu : 'libre';
  return { liste, defaut };
}
export const avecColis = cle => Object.prototype.hasOwnProperty.call(MODELES, cle) && !!MODELES[cle].colis;
export const boutonModele = (commande, cle, boxtal) => {
  const c = { ...commande, boxtal };
  const x = Object.prototype.hasOwnProperty.call(MODELES, cle) ? MODELES[cle] : null;
  return (x && x.bouton && x.bouton(c)) || [lienSuivi(c.session), 'Suivre ma commande'];
};
export const aCompleter = t => (String(t).match(/\[[^\]\n]{1,60}\]/) || [''])[0];
