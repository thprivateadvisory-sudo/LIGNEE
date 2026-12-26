/* Lignée · suivi des commandes souvenirs et atelier privé.

   Chaque commande payée est enregistrée ici (création au webhook Stripe, ou par « Récupérer les commandes
   Stripe » dans l'atelier). Elle suit un parcours en étapes ; à chaque étape, le client reçoit un e-mail et
   sa page de suivi (https://maison-lignee.fr/suivi?c=<session Stripe>) se met à jour.

     payee → recus → confection → expediee → livree      (ou annulee, avec remboursement)

   Le modèle est choisi sur le site au moment de la commande : pas de proposition à valider. Dès que l'atelier
   marque « Vêtements reçus » (avec une photo), la confection commence. Quand le souvenir est terminé, un bouton
   crée l'étiquette de retour chez Boxtal (vers le point relais ou le domicile choisi par le client) ; le passage
   à « Expédiée » puis « Livrée » se fait seul, d'après le suivi du transporteur (tâche horaire).
   Une validation reste possible au cas par cas (gravure, doute) : étape « proposition », hors frise.

   Côté client (page suivi.html, données servies par GET /suivi) :
     - voir l'étape, les nouvelles et les photos de l'atelier ;
     - créer son étiquette d'envoi des vêtements, et choisir où recevoir son souvenir (point relais ou domicile) ;
     - valider une proposition quand l'atelier en demande une ;
     - annuler tant que la confection n'a pas commencé (remboursement intégral automatique, CGV art. 7) ;
     - confirmer la réception.

   Côté Lignée (pages /atelier servies par le Worker) : liste des commandes par étape, fiche de commande,
   un bouton par action (vêtements reçus, proposition, nouvelles, expédition…), photos, notes privées.
   « Écrire au client » : modèles d'e-mails modifiables avant l'envoi (api/modeles.js), à toutes les étapes.
   Connexion sans mot de passe : un lien valable 15 minutes est envoyé aux adresses de ATELIER.

   Comptes (chiffre d'affaires, dépenses, bénéfice) : /atelier/comptes, voir api/comptes.js. Réservés à la direction.

   Stockage : Cloudflare KV (même espace que les avis, liaison AVIS). Clés :
     cmd:<session Stripe>         la commande (résumé dans les métadonnées de la clé, pour la liste)
     photo:<session>:<id>         une photo (JPEG), servie par GET /suivi/photo
     etiquette:<session>          l'étiquette prépayée (PDF), servie par GET /suivi/etiquette (voir api/etiquette.js)
     retour:<session>             l'étiquette du souvenir vers le client (PDF), servie à l'atelier par GET /atelier/retour
     points:<cp>                  points relais proches d'un code postal (1 jour)
     connexion:<jeton>            lien de connexion à l'atelier (15 minutes)
     atelier:<jeton>              session ouverte dans l'atelier (30 jours, cookie) */

import { prenom, euros, commande, lienSuivi, DELAIS, ADRESSE_ENVOI, EMBALLAGE, REPONSE } from './mail.js';
import { gabarit, p, surtitre, titre, bouton, signature, echap, envoyerMail, NOMS, lienAvis } from './avis.js';
import * as etiquette from './etiquette.js';
import { memeJeton } from './espace.js';
import * as comptes from './comptes.js';
import { modelesPour, boutonModele, avecColis, aCompleter } from './modeles.js';

const SITE = 'https://maison-lignee.fr';
const API = 'https://lignee-paiement.muddy-fog-dddb.workers.dev';

/* Adresses qui peuvent ouvrir l'atelier (lien de connexion envoyé par e-mail). Pour ajouter la couturière :
   ajoutez son adresse ici, ou dans la variable ATELIER_EMAILS du Worker (séparées par des virgules).
   Les alertes de l'atelier (nouvelle commande, accord du client…) partent vers la première adresse. */
export const ATELIER = ['contact@maison-lignee.fr'];
const adressesAtelier = env => [...ATELIER, ...String((env && env.ATELIER_EMAILS) || '').split(',')]
  .map(a => a.trim().toLowerCase()).filter(Boolean);

/* Qui voit les comptes : l'adresse principale de l'atelier et le président (via l'Espace du groupe). */
const estDirection = moi => !!moi && (moi.espace === true || moi.email === ATELIER[0]);

const ID_SESSION = /^cs_(live|test)_[A-Za-z0-9]+$/;
const JOUR = 86400000;

/* Étapes. client : ce que voit la famille ; atelier : nom de l'onglet dans l'atelier. */
export const ETAPES = {
  payee:       { client: 'Commande confirmée', atelier: 'Vêtements attendus' },
  recus:       { client: 'Vêtements reçus', atelier: 'Reçus' },
  proposition: { client: 'Votre validation', atelier: 'Validation demandée' },
  confection:  { client: 'En confection', atelier: 'En confection' },
  expediee:    { client: 'Expédiée', atelier: 'Expédiées' },
  livree:      { client: 'Reçue', atelier: 'Livrées' },
  annulee:     { client: 'Annulée', atelier: 'Annulées' }
};
/* Frise montrée au client et à l'atelier. « recus » est franchie aussitôt (la confection commence à réception). */
export const PARCOURS = ['payee', 'recus', 'confection', 'expediee', 'livree'];
const SUR_FRISE = e => e === 'proposition' ? 'confection' : e;
/* Le client peut annuler seul tant que la confection n'a pas commencé (CGV art. 7). */
export const ANNULABLE_CLIENT = ['payee', 'recus', 'proposition'];
const ANNULABLE_ATELIER = ['payee', 'recus', 'proposition', 'confection'];
/* Souvenirs faits avec des vêtements : étiquette d'envoi des vêtements proposée au client. */
export const AVEC_VETEMENTS = o => ['doudou', 'coussin', 'cadre'].includes(o);

/* Délais au-delà desquels une commande est signalée « à surveiller » dans l'atelier (jours dans l'étape). */
const ALERTES = { payee: 21, recus: 1, proposition: 5, confection: 14, expediee: 10 };

export const TRANSPORTEURS = {
  colissimo: ['Colissimo', n => 'https://www.laposte.fr/outils/suivre-vos-envois?code=' + encodeURIComponent(n)],
  chronopost: ['Chronopost', n => 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=' + encodeURIComponent(n)],
  mondialrelay: ['Mondial Relay', n => 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=' + encodeURIComponent(n)],
  autre: ['Autre transporteur', () => '']
};

const propre = (s, n) => String(s == null ? '' : s).replace(/\r/g, '').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const aleatoire = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const dateFr = (d, heure) => new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric', ...(heure ? { hour: '2-digit', minute: '2-digit' } : {}) });
const jours = d => Math.floor((Date.now() - new Date(d).getTime()) / JOUR);

/* ---------- Données ---------- */

export const cle = id => 'cmd:' + id;

/* Résumé gardé dans les métadonnées de la clé KV : la liste de l'atelier se lit sans ouvrir chaque commande. */
export function resume(c) {
  const fr = frais(c);
  return { n: c.numero, e: c.etape, o: c.objet, q: c.quantite, nom: String(c.nom || c.email || '').slice(0, 60), d: c.date, m: c.depuis, t: c.total, x: c.expedition ? c.expedition.date : '',
    l: c.etiquette && c.etiquette.statut !== 'annulee' && !c.etiquette.arrivee ? 1 : 0,
    r: c.envoi && c.envoi.statut !== 'annulee' && !c.envoi.fini ? 1 : 0,
    f: fr.cout, s: fr.paye, k: fr.complet ? 1 : 0,
    // Comptes : z version, fs frais Stripe réels, rb remboursé, cc confection saisie, ca autres frais, lv livrée le.
    z: 1, fs: c.stripe && c.stripe.frais != null ? c.stripe.frais : null, rb: Math.max((c.stripe && c.stripe.rembourse) || 0, (c.remboursement && c.remboursement.montant) || 0),
    cc: c.couts && c.couts.confection != null ? c.couts.confection : null, ca: (c.couts && c.couts.autres) || 0, lv: c.etape === 'livree' ? c.livreeLe || c.depuis : '' };
}

/* Frais d'envoi d'une commande, en centimes : coût Boxtal HT (aller + retour) et part payée par le client. */
export const SUPPLEMENT_DOMICILE = 500; // « Retour à domicile » facturé au client (api/worker.js, RETOUR_DOMICILE)
export function frais(c) {
  const ok = x => x && x.statut !== 'annulee' && x.prixHT != null;
  const aller = ok(c.etiquette) ? Math.round(c.etiquette.prixHT * 100) : 0;
  const retour = ok(c.envoi) ? Math.round(c.envoi.prixHT * 100) : 0;
  // Étiquettes achetées directement sur le site de Boxtal, reliées par leur numéro (carte « Ce que rapporte cette commande »).
  const main = (c.boxtalMain || []).reduce((t, x) => t + (x.prixHT != null ? Math.round(x.prixHT * 100) : 0), 0);
  const paye = c.livraison === 'domicile' ? ((c.lignes || []).find(l => /domicile/i.test(l.libelle)) || {}).montant || SUPPLEMENT_DOMICILE : 0;
  return { aller, retour, main, cout: aller + retour + main, paye, complet: !!(ok(c.envoi) && (ok(c.etiquette) || !AVEC_VETEMENTS(c.objet))) };
}

export async function lire(env, id) {
  if (!ID_SESSION.test(id || '')) return null;
  return env.AVIS.get(cle(id), 'json');
}
export async function ecrire(env, c) {
  c.maj = new Date().toISOString();
  await env.AVIS.put(cle(c.session), JSON.stringify(c), { metadata: resume(c) });
  return c;
}

/* Fiche de commande à partir d'une session Stripe payée (avec line_items si possible). */
export function depuisSession(s) {
  const m = s.metadata || {};
  const base = commande(s);
  const d = s.customer_details || {};
  const maintenant = new Date().toISOString();
  const date = new Date((s.created || Date.now() / 1000) * 1000).toISOString();
  return {
    v: 1,
    session: s.id,
    numero: base.numero,
    objet: m.objet || '',
    objetNom: NOMS[m.objet] || 'Souvenir',
    quantite: Number(m.quantite) || 1,
    options: m.options || '',
    choix: base.choix,
    lignes: base.lignes,
    livraison: m.livraison === 'domicile' ? 'domicile' : 'relais',
    total: s.amount_total || 0,
    nom: d.name || '',
    email: base.email,
    telephone: d.phone || '',
    adresse: d.address ? [d.address.line1, d.address.line2, [d.address.postal_code, d.address.city].filter(Boolean).join(' '), d.address.country && d.address.country !== 'FR' ? d.address.country : ''].filter(Boolean).join(', ') : '',
    adresseDetail: d.address ? { rue: [d.address.line1, d.address.line2].filter(Boolean).join(', '), cp: d.address.postal_code || '', ville: d.address.city || '', pays: d.address.country || '' } : null,
    paiement: typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id) || '',
    date,
    etape: 'payee',
    depuis: date,
    journal: [{ date: maintenant, type: 'etape', etape: 'payee', par: 'systeme', texte: 'Commande payée.' }],
    expedition: null,
    remboursement: null,
    notes: []
  };
}

/* Enregistre la commande si elle ne l'est pas encore. Renvoie { commande, nouvelle }. */
export async function creer(env, s) {
  const existante = await lire(env, s.id);
  if (existante) return { commande: existante, nouvelle: false };
  return { commande: await ecrire(env, depuisSession(s)), nouvelle: true };
}

export async function lister(env) {
  const res = [];
  let curseur;
  do {
    const r = await env.AVIS.list({ prefix: 'cmd:', cursor: curseur });
    for (const k of r.keys) res.push({ session: k.name.slice(4), ...(k.metadata || {}) });
    curseur = r.list_complete ? null : r.cursor;
  } while (curseur);
  return res;
}

/* Passe à une étape et l'inscrit au journal. */
function passer(c, etape, entree) {
  const maintenant = new Date().toISOString();
  if (etape && etape !== c.etape) { c.etape = etape; c.depuis = maintenant; delete c.livreeLe; }
  c.journal.push({ date: maintenant, ...(etape ? { type: 'etape', etape } : {}), ...entree });
  return c;
}

/* ---------- Photos ---------- */

/* Accepte une image en data URL (réduite par la page de l'atelier) ou un fichier brut. */
export async function enregistrerPhoto(env, session, source) {
  let octets, type;
  if (typeof source === 'string') {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(source.trim());
    if (!m) return null;
    type = m[1];
    const bin = atob(m[2]);
    octets = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  } else if (source && typeof source.arrayBuffer === 'function' && source.size > 0) {
    if (!/^image\/(jpeg|png|webp)$/.test(source.type || '')) return null;
    type = source.type;
    octets = new Uint8Array(await source.arrayBuffer());
  } else return null;
  if (octets.length < 100 || octets.length > 8e6) return null;
  const id = aleatoire(6);
  await env.AVIS.put(`photo:${session}:${id}`, octets, { metadata: { type } });
  return id;
}
export const lienPhoto = (session, id) => `${API}/suivi/photo?c=${encodeURIComponent(session)}&p=${id}`;

/* ---------- Ce que voit le client ---------- */

export const lienEtiquette = session => `${API}/suivi/etiquette?c=${encodeURIComponent(session)}`;

/* Étiquette prépayée, vue du client : possible (formulaire), en préparation, prête (PDF, suivi), arrivée. */
function vueEtiquette(c, env) {
  const e = c.etiquette && c.etiquette.statut !== 'annulee' ? c.etiquette : null;
  if (!e) {
    if (c.etape !== 'payee' || !AVEC_VETEMENTS(c.objet) || !etiquette.configuree(env)) return null;
    const [prenomC, ...reste] = String(c.nom || '').trim().split(/\s+/);
    const a = c.adresseDetail || {};
    return { possible: true, offre: etiquette.NOM_OFFRE, trouver: etiquette.TROUVER_POINT,
      poids: Object.entries(etiquette.POIDS).map(([k, v]) => ({ valeur: k, libelle: v.libelle })),
      saisie: { prenom: prenomC || '', nom: reste.join(' '), telephone: c.telephone || '', rue: a.rue || '', cp: !a.pays || a.pays === 'FR' ? a.cp || '' : '', ville: a.ville || '' } };
  }
  return { possible: false, statut: e.statut, date: e.date, offre: etiquette.NOM_OFFRE, trouver: etiquette.TROUVER_POINT,
    pdf: e.statut === 'prete' ? lienEtiquette(c.session) : '',
    colis: e.suivi ? { etat: etiquette.ETATS_COLIS[e.suivi.statut] || e.suivi.message || '', numero: e.suivi.numero, lien: e.suivi.lien } : null,
    arrivee: e.arrivee || null };
}

/* Où le client reçoit son souvenir : choix (point relais ou domicile, selon ce qu'il a payé), puis suivi du colis. */
const ETAPES_RETOUR_OUVERTES = ['payee', 'recus', 'proposition', 'confection'];
function saisieClient(c) {
  const d = c.destination && c.destination.adresse, x = c.expediteur;
  if (d) return { ...d };
  if (x) return { prenom: x.prenom, nom: x.nom, telephone: x.telephone, rue: x.rue, complement: x.complement || '', cp: x.cp, ville: x.ville };
  const [prenomC, ...reste] = String(c.nom || '').trim().split(/\s+/);
  const a = c.adresseDetail || {};
  return { prenom: prenomC || '', nom: reste.join(' '), telephone: c.telephone || '', rue: a.rue || '', complement: '', cp: !a.pays || a.pays === 'FR' ? a.cp || '' : '', ville: a.ville || '' };
}
function vueRetour(c, env) {
  if (c.etape === 'annulee' || !etiquette.configuree(env)) return null;
  const x = c.envoi && c.envoi.statut !== 'annulee' ? c.envoi : null;
  const dest = c.destination || null;
  return {
    mode: c.livraison,
    modifiable: !x && ETAPES_RETOUR_OUVERTES.includes(c.etape),
    destination: dest ? { mode: dest.mode, point: dest.point || null, adresse: dest.adresse ? { ...dest.adresse, telephone: undefined } : null, date: dest.date } : null,
    saisie: saisieClient(c),
    attendu: !!c.termine && !dest,
    colis: x ? { statut: x.suivi ? x.suivi.statut : '', etat: x.suivi ? etiquette.ETATS_RETOUR[x.suivi.statut] || x.suivi.message || '' : 'Étiquette créée, colis bientôt déposé', numero: x.suivi && x.suivi.numero || '', lien: x.suivi && x.suivi.lien || '', transporteur: x.nomOffre, vers: x.vers } : null
  };
}

export function vueClient(c, env) {
  // Mentions internes (ajout depuis Stripe, étape corrigée) : jamais montrées au client.
  const texteClient = t => /^Étape corrigée dans l’atelier/.test(t) ? '' : t.replace(/ \(ajoutée depuis Stripe[^)]*\)/, '');
  const dateDe = e => e.etape === 'payee' && /^Commande payée/.test(e.texte || '') ? c.date : e.date;
  const journal = c.journal.filter(e => e.type !== 'note').map(e => ({
    date: dateDe(e), etape: e.etape || null, type: e.type, par: e.par,
    titre: e.titre || '', texte: texteClient(e.texte || ''),
    photos: (e.photos || []).map(id => lienPhoto(c.session, id))
  }));
  const derniereProposition = [...c.journal].reverse().find(e => e.etape === 'proposition');
  return {
    numero: c.numero, objet: c.objet, objetNom: c.objetNom, quantite: c.quantite, options: c.options,
    choix: c.choix, lignes: c.lignes, livraison: c.livraison, total: c.total, date: c.date,
    prenom: prenom(c.nom), etape: c.etape, depuis: c.depuis,
    etapes: PARCOURS.map(e => ({ cle: e, nom: ETAPES[e].client, date: e === 'payee' ? c.date : (c.journal.find(j => j.etape === e) || {}).date || null })),
    etapeFrise: SUR_FRISE(c.etape),
    avecVetements: AVEC_VETEMENTS(c.objet),
    termine: c.termine || null,
    proposition: c.etape === 'proposition' && derniereProposition ? { texte: derniereProposition.texte || '', photos: (derniereProposition.photos || []).map(id => lienPhoto(c.session, id)), date: derniereProposition.date } : null,
    expedition: c.expedition,
    remboursement: c.remboursement ? { montant: c.remboursement.montant, date: c.remboursement.date } : null,
    delai: DELAIS[c.objet] || '',
    adresseEnvoi: ADRESSE_ENVOI, emballage: EMBALLAGE,
    peutAnnuler: ANNULABLE_CLIENT.includes(c.etape),
    etiquette: vueEtiquette(c, env),
    retour: vueRetour(c, env),
    avis: c.etape === 'livree' ? lienAvis(c.session) : '',
    journal: journal.reverse()
  };
}

/* ---------- E-mails au client ---------- */

const photosHtml = (c, ids) => (ids || []).length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 22px;"><tr><td>${ids.map(id => `<a href="${lienSuivi(c.session)}" style="display:inline-block;margin:0 8px 8px 0;"><img src="${lienPhoto(c.session, id)}" width="250" alt="Photo de l’atelier" style="display:block;width:250px;max-width:100%;height:auto;border:1px solid #D9D0BE;border-radius:4px;"></a>`).join('')}</td></tr></table>` : '';
const citation = t => t ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 22px;background:#F5F1E8;border-left:3px solid #B89B5E;"><tr><td style="padding:16px 20px;font-family:Inter,'Helvetica Neue',Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#1B2A41;">${echap(t).replace(/\n/g, '<br>')}</td></tr></table>` : '';
const pied = c => p(`<span style="font-size:13px;">Commande ${echap(c.numero)} · ${echap(c.objetNom)}${c.quantite > 1 ? ' × ' + c.quantite : ''}. Une question&nbsp;? Répondez simplement à cet e-mail, une personne de la maison vous répond.</span>`, 0) + signature;

/* type : recus, proposition, confection, nouvelles, expediee, annulee. e : entrée du journal (texte, photos). */
export function mailClient(c, type, e = {}) {
  const pr = prenom(c.nom);
  const bonjour = `Bonjour${pr ? ' ' + pr : ''},`;
  const objet = c.objetNom.toLowerCase();
  const suivi = lienSuivi(c.session);
  const textePhotos = (e.photos || []).length ? [`Photos : ${suivi}`, ''] : [];
  const msg = e.texte ? [e.texte, ''] : [];
  let sujet, pre, corps, texte;
  if (type === 'recus') {
    const delai = DELAIS[c.objet];
    const vet = AVEC_VETEMENTS(c.objet);
    const demander = !c.destination && !c.envoi;
    sujet = vet ? 'Nous avons bien reçu ses vêtements' : `La confection de votre ${objet} commence`;
    pre = vet ? 'Ses vêtements sont arrivés à l’atelier. La confection commence.' : 'Nous nous mettons au travail.';
    corps = surtitre(vet ? 'Vêtements reçus' : 'En confection') + titre(vet ? `${echap(bonjour)}<br>ses vêtements sont bien arrivés.` : `${echap(bonjour)}<br>nous commençons.`) +
      p(vet ? 'Ils sont à l’atelier, rangés à part et manipulés avec soin. Voici une photo à leur arrivée.' : 'Votre commande est entre les mains de l’atelier.') +
      citation(e.texte) + photosHtml(c, e.photos) +
      p(`<strong style="color:#1B2A41;">La confection de votre ${echap(objet)} commence</strong>, à la main, selon le modèle que vous avez choisi${delai ? `&nbsp;: comptez ${echap(delai)}` : ''}. Nous vous prévenons dès qu’il part.`) +
      (demander ? p(`Dernière chose&nbsp;: dites-nous ${c.livraison === 'domicile' ? 'à quelle adresse le livrer' : 'dans quel point relais le recevoir'}, en une minute sur votre page.`) + bouton(suivi + '#retour', c.livraison === 'domicile' ? 'Indiquer mon adresse' : 'Choisir mon point relais') : bouton(suivi, 'Suivre ma commande')) + pied(c);
    texte = [bonjour, '', vet ? 'Ses vêtements sont bien arrivés à l’atelier.' : '', `La confection de votre ${objet} commence${delai ? ' (comptez ' + delai + ')' : ''}. Nous vous prévenons dès qu’il part.`, '', ...msg, ...textePhotos,
      ...(demander ? [`${c.livraison === 'domicile' ? 'Indiquez votre adresse de livraison' : 'Choisissez votre point relais'} : ${suivi}#retour`] : [`Suivre votre commande : ${suivi}`])];
  } else if (type === 'termine') {
    sujet = `Votre ${objet} est terminé`;
    pre = 'Il part dans les prochains jours. Voici une photo.';
    corps = surtitre('Terminé') + titre(`${echap(bonjour)}<br>votre ${echap(objet)} est terminé.`) +
      citation(e.texte) + photosHtml(c, e.photos) +
      p(`Nous le préparons avec les tissus restants et une carte signée. Il part dans les prochains jours ${c.envoi && c.envoi.vers ? `vers <strong style="color:#1B2A41;">${echap(c.envoi.vers)}</strong>` : ''}&nbsp;: vous recevez le numéro de suivi dès qu’il est déposé.`) +
      bouton(suivi, 'Suivre ma commande') + pied(c);
    texte = [bonjour, '', `Votre ${objet} est terminé. Il part dans les prochains jours${c.envoi && c.envoi.vers ? ' vers ' + c.envoi.vers : ''} : vous recevez le numéro de suivi dès qu’il est déposé.`, '', ...msg, ...textePhotos, `Suivre votre commande : ${suivi}`];
  } else if (type === 'destination') {
    const dom = c.livraison === 'domicile';
    sujet = dom ? `Votre ${objet} est prêt : votre adresse de livraison` : `Votre ${objet} est prêt : choisissez votre point relais`;
    pre = 'Une minute suffit, il part dès que c’est fait.';
    corps = surtitre('Presque fini') + titre(`${echap(bonjour)}<br>votre ${echap(objet)} est prêt à partir.`) +
      citation(e.texte) + photosHtml(c, e.photos) +
      p(dom ? 'Il ne nous manque que votre adresse de livraison. Indiquez-la sur votre page : il part aussitôt.' : 'Il ne nous manque que le point relais où vous souhaitez le retirer. Choisissez-le sur votre page, près de chez vous : il part aussitôt.') +
      bouton(suivi + '#retour', dom ? 'Indiquer mon adresse' : 'Choisir mon point relais') + pied(c);
    texte = [bonjour, '', `Votre ${objet} est prêt à partir.`, dom ? 'Indiquez votre adresse de livraison :' : 'Choisissez votre point relais :', `${suivi}#retour`, '', ...msg];
  } else if (type === 'disponible') {
    sujet = `Votre ${objet} vous attend au point relais`;
    pre = 'Il est arrivé : pensez à le retirer avec une pièce d’identité.';
    corps = surtitre('Disponible') + titre(`${echap(bonjour)}<br>votre ${echap(objet)} est arrivé.`) +
      p(`Il vous attend${c.destination && c.destination.point ? ` au point relais <strong style="color:#1B2A41;">${echap(c.destination.point.nom)}</strong>, ${echap(c.destination.point.adresse)}` : ' à votre point relais'}. Mondial Relay vous envoie aussi un avis avec le code de retrait. Munissez-vous d’une pièce d’identité&nbsp;; il est gardé environ 14 jours.`) +
      (c.envoi && c.envoi.suivi && c.envoi.suivi.lien ? bouton(c.envoi.suivi.lien, 'Suivre le colis') : bouton(suivi, 'Ma commande')) + pied(c);
    texte = [bonjour, '', `Votre ${objet} vous attend${c.destination && c.destination.point ? ' au point relais ' + c.destination.point.nom + ', ' + c.destination.point.adresse : ' à votre point relais'}.`, 'Munissez-vous d’une pièce d’identité. Il est gardé environ 14 jours.', '', `Votre commande : ${suivi}`];
  } else if (type === 'proposition') {
    sujet = `Notre proposition pour votre ${objet}`;
    pre = 'Votre accord avant la première coupe : un clic suffit.';
    corps = surtitre('Votre accord') + titre(`${echap(bonjour)}<br>voici ce que nous vous proposons.`) +
      citation(e.texte) + photosHtml(c, e.photos) +
      p('Si cela vous convient, donnez votre accord en un clic&nbsp;: nous commençons la confection. Vous souhaitez changer quelque chose&nbsp;? Dites-le-nous sur la même page, ou répondez à cet e-mail.') +
      bouton(suivi + '#proposition', 'Voir et valider la proposition') +
      p('<span style="font-size:13px;">Tant que vous n’avez pas validé, rien n’est coupé et vous pouvez encore annuler&nbsp;: vous êtes remboursé intégralement.</span>') + pied(c);
    texte = [bonjour, '', 'Voici ce que nous vous proposons :', '', ...msg, ...textePhotos, `Valider ou demander un changement : ${suivi}#proposition`, '', 'Rien n’est coupé avant votre accord.'];
  } else if (type === 'confection') {
    const delai = DELAIS[c.objet];
    sujet = `La confection de votre ${objet} commence`;
    pre = 'Merci pour votre accord. Nous nous mettons au travail.';
    corps = surtitre('En confection') + titre(`Merci${pr ? ', ' + echap(pr) : ''}.<br>Nous commençons.`) +
      p(`Votre accord est bien enregistré. Votre ${echap(objet)} est maintenant entre les mains de l’atelier, cousu à la main${delai ? `&nbsp;: comptez <strong style="color:#1B2A41;">${echap(delai)}</strong>` : ''}.`) +
      citation(e.texte) + photosHtml(c, e.photos) +
      p('Nous vous envoyons des photos en cours de route, puis le numéro de suivi dès l’expédition.') +
      bouton(suivi, 'Suivre ma commande') + pied(c);
    texte = [bonjour, '', `Votre accord est bien enregistré : la confection de votre ${objet} commence${delai ? ' (comptez ' + delai + ')' : ''}.`, '', ...msg, ...textePhotos, `Suivre votre commande : ${suivi}`];
  } else if (type === 'nouvelles') {
    sujet = `Des nouvelles de votre ${objet}`;
    pre = (e.texte || 'Quelques photos de l’atelier.').slice(0, 90);
    corps = surtitre('Des nouvelles de l’atelier') + titre(echap(bonjour)) +
      (e.texte ? citation(e.texte) : p('Voici où en est votre souvenir.')) + photosHtml(c, e.photos) +
      bouton(suivi, 'Suivre ma commande') + pied(c);
    texte = [bonjour, '', ...(msg.length ? msg : ['Voici où en est votre souvenir.', '']), ...textePhotos, `Suivre votre commande : ${suivi}`];
  } else if (type === 'expediee') {
    const x = c.expedition || {};
    const tr = (TRANSPORTEURS[x.transporteur] || [x.transporteur || ''])[0];
    sujet = `Votre ${objet} est en route`;
    pre = `Expédié${tr ? ' par ' + tr : ''}${x.numero ? ', suivi ' + x.numero : ''}.`;
    corps = surtitre('Expédiée') + titre(`${echap(bonjour)}<br>votre ${echap(objet)} est en route.`) +
      p(`Il voyage avec les tissus restants et une carte signée${c.destination && c.destination.point && c.destination.mode === 'relais' ? `, jusqu’au point relais <strong style="color:#1B2A41;">${echap(c.destination.point.nom)}</strong>` : c.livraison === 'domicile' ? ', jusqu’à votre domicile' : ', jusqu’à votre point relais'}.`) +
      (x.numero ? p(`${tr ? echap(tr) + ' · ' : ''}numéro de suivi <strong style="color:#1B2A41;">${echap(x.numero)}</strong>`) : '') +
      (x.lien ? bouton(x.lien, 'Suivre le colis') : bouton(suivi, 'Suivre ma commande')) +
      citation(e.texte) + photosHtml(c, e.photos) +
      p('Quand vous l’aurez reçu, un clic sur votre page de suivi nous le confirme.') + pied(c);
    texte = [bonjour, '', `Votre ${objet} est en route${tr ? ' (' + tr + ')' : ''}.`, ...(x.numero ? [`Numéro de suivi : ${x.numero}`] : []), ...(x.lien ? [`Suivre le colis : ${x.lien}`] : []), '', ...msg, `Votre commande : ${suivi}`];
  } else if (type === 'annulee') {
    const r = c.remboursement;
    const recus = c.journal.some(j => j.etape === 'recus');
    sujet = 'Votre commande est annulée';
    pre = r ? `Remboursement de ${euros(r.montant)} en cours.` : 'Votre commande est annulée.';
    corps = surtitre('Commande annulée') + titre(echap(bonjour)) +
      p(`Votre commande ${echap(c.numero)} est annulée.${r ? ` Le remboursement intégral de <strong style="color:#1B2A41;">${euros(r.montant)}</strong> est lancé sur votre moyen de paiement&nbsp;: il apparaît sous 5 à 10 jours selon votre banque.` : ''}`) +
      (recus ? p('Ses vêtements vous sont renvoyés avec soin, à nos frais. Vous recevez le numéro de suivi par e-mail.') : '') +
      citation(e.texte) +
      p('Si vous souhaitez reprendre plus tard, nous serons là.') + pied(c);
    texte = [bonjour, '', `Votre commande ${c.numero} est annulée.`, ...(r ? [`Remboursement intégral de ${euros(r.montant)} lancé : il apparaît sous 5 à 10 jours.`] : []), ...(recus ? ['Ses vêtements vous sont renvoyés, à nos frais.'] : []), '', ...msg];
  } else if (type === 'etiquette') {
    sujet = 'Votre étiquette d’envoi prépayée';
    pre = 'Imprimez-la, collez-la, déposez le colis dans un point Mondial Relay. L’envoi est offert.';
    corps = surtitre('Étiquette prépayée') + titre(`${echap(bonjour)}<br>voici votre étiquette.`) +
      p('L’envoi est offert. Votre étiquette est jointe à cet e-mail (PDF), et reste disponible sur votre page de suivi.') +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 22px;">${[
        ['Préparez le colis', EMBALLAGE],
        ['Imprimez et collez l’étiquette', 'Bien à plat sur le dessus du colis, sans scotch sur le code-barres.'],
        ['Déposez-le dans un point Mondial Relay', 'N’importe lequel, près de chez vous. Gardez le reçu de dépôt.']
      ].map((x, i) => `<tr><td valign="top" width="36" style="padding:0 0 16px 0;"><div style="width:26px;height:26px;border:1px solid #B89B5E;border-radius:13px;text-align:center;font-family:Georgia,serif;font-size:15px;line-height:26px;color:#7D6431;">${i + 1}</div></td><td valign="top" style="padding:2px 0 16px 8px;font-family:Inter,Arial,sans-serif;font-size:14px;line-height:21px;color:#5B6472;"><strong style="color:#1B2A41;">${x[0]}</strong><br>${echap(x[1])}</td></tr>`).join('')}</table>` +
      bouton(lienEtiquette(c.session), 'Télécharger mon étiquette') +
      p(`<a href="${etiquette.TROUVER_POINT}" style="color:#1B2A41;">Trouver un point Mondial Relay près de chez moi</a>. Pas d’imprimante&nbsp;? Répondez à cet e-mail, nous trouvons une solution.`) +
      p('Vous suivez le trajet du colis sur votre page, et nous vous envoyons une photo dès son arrivée à l’atelier.') + pied(c);
    texte = [bonjour, '', 'Votre étiquette d’envoi prépayée est jointe à cet e-mail (PDF). L’envoi est offert.', '', `1. Préparez le colis. ${EMBALLAGE}`, '2. Imprimez et collez l’étiquette sur le dessus du colis.', '3. Déposez-le dans n’importe quel point Mondial Relay. Gardez le reçu.', '', `Télécharger l’étiquette : ${lienEtiquette(c.session)}`, `Trouver un point Mondial Relay : ${etiquette.TROUVER_POINT}`, `Suivre votre commande : ${suivi}`];
  } else throw new Error('E-mail inconnu : ' + type);
  texte.push('', `Commande ${c.numero}. Une question ? Répondez simplement à cet e-mail.`, '', 'Avec toute notre attention,', 'La maison Lignée', `${SITE} · ${REPONSE}`);
  return { to: [c.email], subject: `${sujet} · ${c.numero} · Lignée`, html: gabarit(sujet + ' · Lignée', pre, corps), text: texte.join('\n'), tag: 'suivi_' + type };
}

/* E-mail écrit depuis « Écrire au client » : objet et message tels que relus par l'atelier, photos, un bouton. */
const nomTransporteur = x => x && x.transporteur && x.transporteur !== 'autre' ? (TRANSPORTEURS[x.transporteur] || [x.transporteur])[0] : '';
/* Encart du colis : transporteur, numéro et gros bouton « Suivre le colis ». */
const encartColis = x => {
  const sans = "font-family:Inter,'Helvetica Neue',Helvetica,Arial,sans-serif;", nom = nomTransporteur(x);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 26px;background:#F5F1E8;border:1px solid #D9D0BE;border-radius:6px;"><tr><td align="center" style="padding:26px 22px;">
<p style="margin:0 0 6px;${sans}font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#7D6431;">Votre colis${nom ? ' · ' + echap(nom) : ''}</p>
${x.numero ? `<p style="margin:0 0 4px;${sans}font-size:13px;color:#5B6472;">Numéro de suivi</p><p style="margin:0;${sans}font-size:20px;line-height:28px;font-weight:600;letter-spacing:1px;color:#1B2A41;word-break:break-all;">${echap(x.numero)}</p>` : ''}
${x.lien ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px auto 0;"><tr><td style="background:#1B2A41;border-radius:999px;"><a href="${echap(x.lien)}" style="display:inline-block;padding:14px 34px;${sans}font-size:15px;font-weight:600;color:#F5F1E8;text-decoration:none;border-radius:999px;">Suivre le colis</a></td></tr></table>` : ''}
</td></tr></table>`;
};
/* Transporteur, numéro et lien saisis dans l'atelier. Le lien se fait seul pour les transporteurs connus. */
function lireColis(champs) {
  const transporteur = Object.prototype.hasOwnProperty.call(TRANSPORTEURS, champs.transporteur) ? champs.transporteur : 'autre';
  const numero = propre(champs.suivi, 60).replace(/\s+/g, '');
  let lien = transporteur === 'autre' ? propre(champs.lien, 400) : '';
  if (numero && !/^[A-Za-z0-9-]{4,60}$/.test(numero)) throw new Error('E-mail non envoyé : le numéro de suivi ne doit contenir que des lettres et des chiffres.');
  if (lien && !/^https:\/\/[^\s"<>]+$/.test(lien)) throw new Error('E-mail non envoyé : le lien de suivi doit commencer par https://');
  if (!lien && numero) lien = TRANSPORTEURS[transporteur][1](numero);
  return numero || lien ? { transporteur, numero, lien } : null;
}

export function mailCourrier(c, { modele, objet, message, photos, colis, boxtal }) {
  const [lien, libelle] = boutonModele(c, modele, boxtal);
  const paragraphes = message.split(/\n{2,}/).map(t => p(echap(t).replace(/https:\/\/[^\s<]+[^\s<.,;:!?)]/g, u => `<a href="${u}" style="color:#1B2A41;">${u}</a>`).replace(/\n/g, '<br>'))).join('');
  return {
    to: [c.email], subject: `${objet} · ${c.numero} · Lignée`,
    html: gabarit(objet + ' · Lignée', message.replace(/^Bonjour[^\n]*\n+/, '').replace(/\s+/g, ' ').slice(0, 110),
      surtitre('La maison Lignée') + titre(echap(objet)) + paragraphes + (colis ? encartColis(colis) : '') + photosHtml(c, photos) +
      (colis ? p(`<a href="${echap(lien)}" style="color:#1B2A41;">Voir ma commande et les photos de l’atelier</a>`) : bouton(echap(lien), echap(libelle))) + pied(c)),
    text: [message, '', ...(colis ? [`Votre colis${nomTransporteur(colis) ? ' · ' + nomTransporteur(colis) : ''}`, ...(colis.numero ? [`Numéro de suivi : ${colis.numero}`] : []), ...(colis.lien ? [`Suivre le colis : ${colis.lien}`] : []), ''] : []), ...((photos || []).length ? [`Photos : ${lienSuivi(c.session)}`, ''] : []), `${libelle} : ${lien}`, '',
      `Commande ${c.numero}. Une question ? Répondez simplement à cet e-mail.`, '', 'Avec toute notre attention,', 'La maison Lignée', `${SITE} · ${REPONSE}`].join('\n'),
    tag: 'courrier'
  };
}

/* ---------- E-mails à l'atelier ---------- */

const lienAtelier = c => `${API}/atelier/commande?c=${encodeURIComponent(c.session)}`;

export function mailAtelier(env, c, type, e = {}) {
  const sujets = {
    nouvelle: `Nouvelle commande ${c.numero} · ${c.objetNom}${c.quantite > 1 ? ' × ' + c.quantite : ''} · ${euros(c.total)}`,
    accord: `Accord du client ${c.numero} : la confection peut commencer`,
    changement: `Demande de changement ${c.numero}`,
    annulation: `Annulation par le client ${c.numero}`,
    recue: `Commande reçue par le client ${c.numero}`,
    colis: `Colis arrivé au point de réception ${c.numero}`,
    etiquette: `Étiquette impossible à créer ${c.numero}`,
    retour: `Étiquette de retour prête ${c.numero} : à imprimer`,
    retourErreur: `Étiquette de retour impossible ${c.numero}`,
    incident: `Incident sur le colis envoyé ${c.numero}`
  };
  const intro = {
    nouvelle: 'Nouvelle commande payée.',
    accord: 'Le client a validé la proposition. La commande est passée « En confection » et le client est prévenu.',
    changement: 'Le client demande un changement à la proposition :',
    annulation: `Le client a annulé sa commande.${c.remboursement ? ' Remboursement de ' + euros(c.remboursement.montant) + ' lancé chez Stripe.' : ' Remboursement à faire dans Stripe.'}${c.journal.some(j => j.etape === 'recus') ? ' Ses vêtements sont à lui renvoyer.' : ''}`,
    recue: 'Le client confirme avoir reçu son souvenir.',
    colis: `Le colis de vêtements est arrivé${c.etiquette && c.etiquette.point ? ' au point « ' + c.etiquette.point + ' »' : ''} : il est à retirer${c.etiquette && c.etiquette.suivi && c.etiquette.suivi.numero ? ' (suivi ' + c.etiquette.suivi.numero + ')' : ''}. Le code de retrait arrive par SMS de Mondial Relay. Une fois retiré, cliquez sur « Vêtements reçus » avec une photo.`,
    etiquette: 'Le client a demandé son étiquette prépayée, mais Boxtal l’a refusée. Le client voit un message d’erreur ; voici la raison :',
    retour: `L’étiquette du souvenir est jointe (PDF) : imprimez-la, collez-la sur le colis et déposez-le ${c.envoi && c.envoi.transporteur === 'mondialrelay' ? 'au Lidl ou dans n’importe quel point Mondial Relay' : c.envoi && c.envoi.transporteur === 'colissimo' ? 'dans un bureau de poste ou un point La Poste' : 'chez le transporteur indiqué'}. Le client est prévenu automatiquement dès le dépôt.${c.envoi ? ' Vers : ' + c.envoi.vers + ' · ' + c.envoi.nomOffre + (c.envoi.prixHT != null ? ' · ' + euros(Math.round(c.envoi.prixHT * 100)) + ' HT' : '') + '.' : ''}`,
    retourErreur: 'L’étiquette de retour n’a pas pu être créée chez Boxtal. Voici la raison ; corrigez dans l’atelier ou expédiez autrement :',
    incident: 'Le transporteur signale un problème sur le colis envoyé au client :'
  }[type];
  const infos = [
    `${c.objetNom}${c.quantite > 1 ? ' × ' + c.quantite : ''}${c.options ? ' · ' + c.options : ''}`,
    ...c.choix.map(x => `${x[0]} : ${x[1]}`),
    `${c.nom || '(nom non donné)'} · ${c.email}${c.telephone ? ' · ' + c.telephone : ''}`,
    `${euros(c.total)} · retour ${c.livraison === 'domicile' ? 'à domicile' : 'en point relais'}`
  ];
  const html = gabarit(sujets[type], intro, surtitre('Atelier Lignée') + titre(echap(sujets[type])) + p(echap(intro)) + citation(e.texte) +
    p(infos.map(echap).join('<br>')) + bouton(lienAtelier(c), 'Ouvrir dans l’atelier') +
    p('<span style="font-size:13px;">Le lien demande une connexion à l’atelier (lien envoyé par e-mail aux adresses autorisées).</span>', 0));
  const text = [intro, '', ...(e.texte ? [e.texte, ''] : []), ...infos, '', `Atelier : ${lienAtelier(c)}`].join('\n');
  return { to: [adressesAtelier(env)[0]], reply_to: c.email || undefined, subject: sujets[type] + ' · Lignée', html, text, tag: 'atelier_' + type };
}

const envoyerSansBloquer = (env, ctx, m, idem) => {
  const t = envoyerMail(env, m, idem).catch(err => console.error('e-mail', idem, err.message));
  if (ctx && ctx.waitUntil) ctx.waitUntil(t); else return t;
};

/* ---------- Remboursement ---------- */

async function rembourser(env, stripe, c) {
  if (c.remboursement) return c.remboursement;
  if (!c.paiement) throw new Error('Paiement introuvable : remboursez depuis Stripe.');
  const r = await stripe(env, 'POST', 'refunds', { payment_intent: c.paiement, reason: 'requested_by_customer', metadata: { numero: c.numero } }, 'remboursement-' + c.session);
  c.remboursement = { id: r.id, montant: r.amount, date: new Date().toISOString(), statut: r.status };
  return c.remboursement;
}

/* ---------- Étiquette prépayée ---------- */

/* Récupère le PDF chez Boxtal s'il est prêt, le garde, et l'envoie au client (une seule fois). */
export async function preparerEtiquette(env, c) {
  const e = c.etiquette;
  if (!e || e.statut !== 'attente') return c;
  const pdf = await etiquette.telechargerEtiquette(env, e.id);
  if (!pdf) return c;
  await env.AVIS.put('etiquette:' + c.session, pdf, { metadata: { type: 'application/pdf', id: e.id } });
  e.statut = 'prete'; e.prete = new Date().toISOString();
  passer(c, null, { type: 'etiquette', par: 'systeme', titre: 'Étiquette prépayée prête', texte: 'Imprimez-la, collez-la sur le colis et déposez-le dans un point Mondial Relay.' });
  await ecrire(env, c);
  let bin = '';
  for (let i = 0; i < pdf.length; i += 0x8000) bin += String.fromCharCode.apply(null, pdf.subarray(i, i + 0x8000));
  const m = mailClient(c, 'etiquette');
  m.attachments = [{ filename: `Etiquette-Lignee-${c.numero}.pdf`, content: btoa(bin) }];
  await envoyerMail(env, m, 'etiquette-' + e.id).catch(err => console.error('e-mail étiquette', c.numero, err.message));
  return c;
}

/* Relève le suivi du colis (au plus toutes les 30 minutes) ; prévient l'atelier à l'arrivée. */
export async function actualiserColis(env, c, forcer) {
  const e = c.etiquette;
  if (!e || e.statut === 'annulee' || e.arrivee || c.etape !== 'payee') return c;
  if (!forcer && e.releve && Date.now() - new Date(e.releve).getTime() < 30 * 60000) return c;
  if (e.statut === 'attente') await preparerEtiquette(env, c);
  const t = await etiquette.suiviColis(env, e.id);
  e.releve = new Date().toISOString();
  if (t) {
    const avant = e.suivi && e.suivi.statut;
    e.suivi = t;
    if (t.statut !== avant && etiquette.DEPOSE.includes(t.statut) && !e.depose) {
      e.depose = new Date().toISOString();
      passer(c, null, { type: 'colis', par: 'systeme', titre: 'Colis déposé', texte: 'Le colis est en route vers l’atelier.' + (t.numero ? ' Suivi ' + t.numero + '.' : '') });
    }
    if (etiquette.ARRIVE.includes(t.statut)) {
      e.arrivee = new Date().toISOString();
      passer(c, null, { type: 'colis', par: 'systeme', titre: 'Colis arrivé', texte: 'Le colis est arrivé à notre point de réception. Nous allons le chercher et vous envoyons une photo des vêtements.' });
      await ecrire(env, c);
      await envoyerMail(env, mailAtelier(env, c, 'colis'), 'atelier-colis-' + e.id).catch(err => console.error('alerte colis', c.numero, err.message));
      return c;
    }
  }
  await ecrire(env, c);
  return c;
}

/* ---------- Retour du souvenir vers le client ---------- */

const base64 = octets => { let bin = ''; for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000)); return btoa(bin); };
export const lienRetourAtelier = session => `${API}/atelier/retour?c=${encodeURIComponent(session)}`;

/* Crée l'étiquette de retour chez Boxtal, si le souvenir est terminé et que le client a dit où le recevoir.
   Renvoie un message pour l'atelier. En cas de refus Boxtal, l'atelier est prévenu par e-mail. */
export async function creerRetour(env, c) {
  if (c.envoi && c.envoi.statut !== 'annulee') return 'L’étiquette de retour existe déjà.';
  if (!c.destination) return '';
  if (await env.AVIS.get('verrou-retour:' + c.session)) return 'Étiquette de retour en cours de création.';
  await env.AVIS.put('verrou-retour:' + c.session, '1', { expirationTtl: 60 });
  try {
    c.envoi = await etiquette.commanderRetour(env, c, c.destination);
  } catch (e) {
    await env.AVIS.delete('verrou-retour:' + c.session);
    console.error('retour', c.numero, e.message);
    await envoyerMail(env, mailAtelier(env, c, 'retourErreur', { texte: e.message }), `atelier-retour-erreur-${c.session}-${Date.now()}`).catch(() => {});
    throw new Error('Étiquette de retour refusée par Boxtal : ' + e.message);
  }
  passer(c, null, { type: 'envoi', par: 'systeme', titre: 'Étiquette de retour créée', texte: `${c.envoi.nomOffre}, vers ${c.envoi.vers}.` });
  await ecrire(env, c);
  for (let i = 0; i < 3 && c.envoi.statut === 'attente'; i++) {
    await new Promise(r => setTimeout(r, 2500));
    await preparerRetour(env, c).catch(e => console.error('retour', c.numero, e.message));
  }
  return c.envoi.statut === 'prete' ? 'Étiquette de retour prête : imprimez-la ci-dessous (elle vous est aussi envoyée par e-mail).' : 'Étiquette de retour commandée : le PDF arrive dans quelques instants (actualisez la page, il vous est aussi envoyé par e-mail).';
}

/* Récupère le PDF du retour, le garde et l'envoie à l'atelier (une seule fois). */
export async function preparerRetour(env, c) {
  const x = c.envoi;
  if (!x || x.statut !== 'attente') return c;
  const pdf = await etiquette.telechargerEtiquette(env, x.id);
  if (!pdf) return c;
  await env.AVIS.put('retour:' + c.session, pdf, { metadata: { type: 'application/pdf', id: x.id } });
  x.statut = 'prete'; x.prete = new Date().toISOString();
  await ecrire(env, c);
  const m = mailAtelier(env, c, 'retour');
  m.attachments = [{ filename: `Retour-Lignee-${c.numero}.pdf`, content: base64(pdf) }];
  await envoyerMail(env, m, 'atelier-retour-' + x.id).catch(err => console.error('e-mail retour', c.numero, err.message));
  return c;
}

/* Suit le colis du souvenir : « Expédiée » au dépôt, avis « disponible » au point relais, « Livrée » à la remise. */
export async function actualiserRetour(env, c, forcer) {
  const x = c.envoi;
  if (!x || x.statut === 'annulee' || x.fini || !['confection', 'proposition', 'expediee'].includes(c.etape)) return c;
  if (!forcer && x.releve && Date.now() - new Date(x.releve).getTime() < 30 * 60000) return c;
  if (x.statut === 'attente') await preparerRetour(env, c);
  const t = await etiquette.suiviColis(env, x.id);
  x.releve = new Date().toISOString();
  const mails = [];
  if (t) {
    x.suivi = t;
    if (etiquette.DEPOSE.includes(t.statut) && c.etape !== 'expediee') {
      c.expedition = { transporteur: x.transporteur, numero: t.numero || '', lien: t.lien || (t.numero && TRANSPORTEURS[x.transporteur] ? TRANSPORTEURS[x.transporteur][1](t.numero) : ''), date: new Date().toISOString(), auto: true };
      passer(c, 'expediee', { par: 'systeme', texte: `Colis déposé${t.numero ? ', suivi ' + t.numero : ''} (${x.nomOffre}).` });
      mails.push(['expediee', 'suivi-expediee-' + c.session]);
    }
    if (t.statut === 'REACHED_DELIVERY_PICKUP_POINT' && !x.disponible) {
      x.disponible = new Date().toISOString();
      passer(c, null, { type: 'envoi', par: 'systeme', titre: 'Arrivé au point relais', texte: 'Le colis attend le client au point relais.' });
      mails.push(['disponible', 'suivi-disponible-' + c.session]);
    }
    if (t.statut === 'DELIVERED') {
      x.fini = new Date().toISOString();
      passer(c, 'livree', { par: 'systeme', texte: 'Colis remis au client (suivi du transporteur).' });
    }
    if (['RETURNED', 'EXCEPTION'].includes(t.statut) && x.incident !== t.statut) {
      x.incident = t.statut;
      await envoyerMail(env, mailAtelier(env, c, 'incident', { texte: `${etiquette.ETATS_RETOUR[t.statut]}${t.message ? ' : ' + t.message : ''}` }), `atelier-incident-${c.session}-${t.statut}`).catch(() => {});
    }
  }
  await ecrire(env, c);
  for (const [type, idem] of mails) if (c.email) await envoyerMail(env, mailClient(c, type), idem).catch(err => console.error('e-mail', idem, err.message));
  return c;
}

/* Chaque heure (cron) : étiquettes en préparation, colis de vêtements en route, souvenirs en route. */
export async function tacheHoraire(env) {
  if (!env.AVIS || !etiquette.configuree(env)) return 0;
  let n = 0;
  for (const r of await lister(env)) {
    const aller = r.e === 'payee' && r.l, retour = r.r && ['confection', 'proposition', 'expediee'].includes(r.e);
    if (!aller && !retour) continue;
    const c = await lire(env, r.session);
    try { if (aller) await actualiserColis(env, c); else await actualiserRetour(env, c); n++; } catch (err) { console.error('colis', r.n, err.message); }
  }
  return n;
}

/* Le client indique où recevoir son souvenir. Contrôle l'adresse ; pour un point relais, le code doit venir de la
   liste proposée près de chez lui. */
export async function pointsProches(env, cp, ville, rue) {
  const k = 'points:' + cp;
  const g = await env.AVIS.get(k, 'json');
  if (g && g.length) return g;
  const l = await etiquette.pointsRelais(env, cp, ville, rue);
  if (l.length) await env.AVIS.put(k, JSON.stringify(l), { expirationTtl: 86400 });
  return l;
}

/* ---------- Routes client : /suivi ---------- */

async function routeSuivi(req, env, ctx, url, outils) {
  const { reponse, origine, origineAdmise, stripe } = outils;
  if (url.pathname === '/suivi/photo' && req.method === 'GET') {
    const id = url.searchParams.get('c') || '', pid = url.searchParams.get('p') || '';
    if (!ID_SESSION.test(id) || !/^[a-f0-9]{12}$/.test(pid)) return new Response('Introuvable', { status: 404 });
    const r = await env.AVIS.getWithMetadata(`photo:${id}:${pid}`, 'arrayBuffer');
    if (!r.value) return new Response('Introuvable', { status: 404 });
    return new Response(r.value, { headers: { 'Content-Type': (r.metadata && r.metadata.type) || 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Robots-Tag': 'noindex' } });
  }
  if (url.pathname === '/suivi' && req.method === 'GET') {
    let c = await lire(env, url.searchParams.get('c'));
    if (!c) return reponse({ erreur: 'Commande introuvable. Vérifiez le lien de votre e-mail de confirmation.' }, 404, origine);
    // Étiquette en préparation : on la redemande à Boxtal (la page client interroge toutes les quelques secondes).
    if (c.etiquette && c.etiquette.statut === 'attente' && etiquette.configuree(env)) c = await preparerEtiquette(env, c).catch(e => { console.error('étiquette', c.numero, e.message); return c; });
    else if (c.etiquette && etiquette.configuree(env) && ctx && ctx.waitUntil) ctx.waitUntil(actualiserColis(env, c).catch(e => console.error('colis', c.numero, e.message)));
    if (c.envoi && etiquette.configuree(env) && ctx && ctx.waitUntil) ctx.waitUntil(actualiserRetour(env, c).catch(e => console.error('retour', c.numero, e.message)));
    return reponse(vueClient(c, env), 200, origine);
  }
  if (url.pathname === '/suivi/points' && req.method === 'GET') {
    const c = await lire(env, url.searchParams.get('c'));
    if (!c) return reponse({ erreur: 'Commande introuvable.' }, 404, origine);
    if (!etiquette.configuree(env)) return reponse({ erreur: 'Recherche indisponible pour le moment.' }, 503, origine);
    const cp = String(url.searchParams.get('cp') || '').trim();
    if (!/^\d{5}$/.test(cp)) return reponse({ erreur: 'Le code postal doit compter 5 chiffres.' }, 400, origine);
    try {
      const points = await pointsProches(env, cp, url.searchParams.get('ville') || '', url.searchParams.get('rue') || '');
      return reponse({ points }, 200, origine);
    } catch (e) {
      console.error('points relais', cp, e.message);
      return reponse({ erreur: 'La recherche des points relais n’a pas abouti. Réessayez dans un instant.' }, 502, origine);
    }
  }
  if (url.pathname === '/suivi/destination' && req.method === 'POST') {
    if (!origineAdmise(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
    const d = await req.json().catch(() => ({}));
    const c = await lire(env, d.c);
    if (!c) return reponse({ erreur: 'Commande introuvable.' }, 404, origine);
    if (!ETAPES_RETOUR_OUVERTES.includes(c.etape) || (c.envoi && c.envoi.statut !== 'annulee')) return reponse({ erreur: 'Votre souvenir est déjà en route : écrivez-nous à ' + REPONSE + ' pour changer l’adresse.', suivi: vueClient(c, env) }, 409, origine);
    let a;
    try { a = etiquette.verifierExpediteur(d); } catch (e) { return reponse({ erreur: e.message }, 400, origine); }
    delete a.poids;
    let point = null;
    if (c.livraison !== 'domicile') {
      const liste = await pointsProches(env, a.cp, a.ville, a.rue).catch(() => []);
      point = liste.find(x => x.code === String(d.point || ''));
      if (!point) return reponse({ erreur: 'Choisissez un point relais dans la liste.' }, 400, origine);
    }
    c.destination = { mode: c.livraison === 'domicile' ? 'domicile' : 'relais', point, adresse: a, date: new Date().toISOString() };
    if (!c.telephone) c.telephone = a.telephone;
    passer(c, null, { type: 'envoi', par: 'client', titre: point ? 'Point relais choisi' : 'Adresse de livraison indiquée', texte: point ? `${point.nom}, ${point.adresse}` : `${a.rue}${a.complement ? ', ' + a.complement : ''}, ${a.cp} ${a.ville}` });
    await ecrire(env, c);
    let message = point ? 'Merci, votre point relais est enregistré.' : 'Merci, votre adresse est enregistrée.';
    // Le souvenir attendait cette information : l'étiquette part tout de suite.
    if (c.termine && ['confection', 'proposition'].includes(c.etape)) {
      try { await creerRetour(env, c); message += ' Votre souvenir part dans les prochains jours.'; }
      catch (e) { message += ' Nous préparons l’envoi et vous prévenons dès son départ.'; }
    }
    return reponse({ ok: true, message, suivi: vueClient(c, env) }, 200, origine);
  }
  if (url.pathname === '/suivi/etiquette' && req.method === 'GET') {
    const id = url.searchParams.get('c') || '';
    if (!ID_SESSION.test(id)) return new Response('Introuvable', { status: 404 });
    const r = await env.AVIS.getWithMetadata('etiquette:' + id, 'arrayBuffer');
    if (!r.value) return new Response('Étiquette introuvable ou pas encore prête.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const c = await lire(env, id);
    return new Response(r.value, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="Etiquette-Lignee-${(c && c.numero) || 'commande'}.pdf"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });
  }
  if (url.pathname === '/suivi/etiquette' && req.method === 'POST') {
    if (!origineAdmise(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
    if (!etiquette.configuree(env)) return reponse({ erreur: 'L’étiquette prépayée n’est pas disponible pour le moment : nous vous écrivons avec l’adresse d’envoi.' }, 503, origine);
    const d = await req.json().catch(() => ({}));
    const c = await lire(env, d.c);
    if (!c) return reponse({ erreur: 'Commande introuvable.' }, 404, origine);
    if (c.etape !== 'payee') return reponse({ erreur: 'Vos vêtements sont déjà à l’atelier.', suivi: vueClient(c, env) }, 409, origine);
    if (c.etiquette && c.etiquette.statut !== 'annulee') return reponse({ erreur: 'Votre étiquette est déjà créée.', suivi: vueClient(c, env) }, 409, origine);
    let exp;
    try { exp = etiquette.verifierExpediteur(d); } catch (e) { return reponse({ erreur: e.message }, 400, origine); }
    // Verrou court : deux clics rapprochés ne commandent pas deux étiquettes.
    if (await env.AVIS.get('verrou-etiquette:' + c.session)) return reponse({ erreur: 'Votre étiquette est en cours de création, un instant…' }, 409, origine);
    await env.AVIS.put('verrou-etiquette:' + c.session, '1', { expirationTtl: 60 });
    try {
      c.etiquette = await etiquette.commander(env, c, exp);
    } catch (e) {
      await env.AVIS.delete('verrou-etiquette:' + c.session);
      console.error('étiquette', c.numero, e.message);
      envoyerSansBloquer(env, ctx, mailAtelier(env, c, 'etiquette', { texte: e.message }), `atelier-etiquette-${c.session}-${Date.now()}`);
      return reponse({ erreur: e instanceof etiquette.ErreurBoxtal && e.statut < 500 && /phone|t[ée]l[ée]phone|postal|city|street|address/i.test(e.message)
        ? 'L’adresse ou le téléphone n’a pas été accepté par le transporteur. Vérifiez-les et réessayez.'
        : 'La création de l’étiquette n’a pas abouti. Nous sommes prévenus et revenons vers vous très vite.' }, 502, origine);
    }
    c.expediteur = { ...exp };
    if (!c.telephone) c.telephone = exp.telephone;
    if (c.livraison === 'domicile' && !c.destination) {
      const { poids, ...adr } = exp;
      c.destination = { mode: 'domicile', point: null, adresse: adr, date: new Date().toISOString(), auto: true };
    }
    passer(c, null, { type: 'etiquette', par: 'client', titre: 'Étiquette prépayée demandée', texte: `Envoi depuis ${exp.cp} ${exp.ville}, ${etiquette.POIDS[exp.poids].libelle.toLowerCase()}.` });
    await ecrire(env, c);
    // Le PDF arrive en général en quelques secondes.
    for (let i = 0; i < 3 && c.etiquette.statut === 'attente'; i++) {
      await new Promise(r => setTimeout(r, 2500));
      await preparerEtiquette(env, c).catch(e => console.error('étiquette', c.numero, e.message));
    }
    return reponse({ ok: true, suivi: vueClient(c, env) }, 200, origine);
  }
  if (url.pathname === '/suivi/action' && req.method === 'POST') {
    if (!origineAdmise(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
    const d = await req.json().catch(() => ({}));
    const c = await lire(env, d.c);
    if (!c) return reponse({ erreur: 'Commande introuvable.' }, 404, origine);
    const message = propre(d.message, 2000);
    if (d.action === 'valider') {
      if (c.etape !== 'proposition') return reponse({ erreur: 'Cette proposition a déjà reçu une réponse.', suivi: vueClient(c, env) }, 409, origine);
      passer(c, 'confection', { par: 'client', texte: 'Proposition validée en ligne. La confection commence.' + (message ? '\n' + message : '') });
      await ecrire(env, c);
      envoyerSansBloquer(env, ctx, mailClient(c, 'confection'), 'suivi-confection-' + c.session);
      envoyerSansBloquer(env, ctx, mailAtelier(env, c, 'accord', { texte: message }), 'atelier-accord-' + c.session);
    } else if (d.action === 'modifier') {
      if (c.etape !== 'proposition') return reponse({ erreur: 'La proposition n’attend plus de réponse : écrivez-nous à ' + REPONSE + '.' }, 409, origine);
      if (message.length < 3) return reponse({ erreur: 'Dites-nous ce que vous souhaitez changer.' }, 400, origine);
      const n = c.journal.filter(j => j.type === 'client').length;
      if (n >= 30) return reponse({ erreur: 'Écrivez-nous directement à ' + REPONSE + '.' }, 429, origine);
      passer(c, null, { type: 'client', par: 'client', titre: 'Demande de changement', texte: message });
      await ecrire(env, c);
      envoyerSansBloquer(env, ctx, mailAtelier(env, c, 'changement', { texte: message }), `atelier-changement-${c.session}-${c.journal.length}`);
    } else if (d.action === 'annuler') {
      if (!ANNULABLE_CLIENT.includes(c.etape)) return reponse({ erreur: 'La confection a commencé : la commande ne peut plus être annulée en ligne. Écrivez-nous à ' + REPONSE + '.' }, 409, origine);
      try { await rembourser(env, stripe, c); } catch (e) { console.error('remboursement', c.numero, e.message); }
      passer(c, 'annulee', { par: 'client', texte: 'Commande annulée en ligne.' + (c.remboursement ? ` Remboursement intégral de ${euros(c.remboursement.montant)} lancé.` : ' Nous procédons au remboursement intégral.') + (message ? '\n' + message : '') });
      await ecrire(env, c);
      envoyerSansBloquer(env, ctx, mailClient(c, 'annulee'), 'suivi-annulee-' + c.session);
      envoyerSansBloquer(env, ctx, mailAtelier(env, c, 'annulation', { texte: message }), 'atelier-annulation-' + c.session);
    } else if (d.action === 'recu') {
      if (c.etape !== 'expediee') return reponse({ erreur: 'Action indisponible.' }, 409, origine);
      passer(c, 'livree', { par: 'client', texte: 'Souvenir bien reçu, confirmé en ligne.' });
      if (c.envoi) c.envoi.fini = new Date().toISOString();
      await ecrire(env, c);
      envoyerSansBloquer(env, ctx, mailAtelier(env, c, 'recue'), 'atelier-recue-' + c.session);
    } else return reponse({ erreur: 'Action inconnue.' }, 400, origine);
    return reponse({ ok: true, suivi: vueClient(c, env) }, 200, origine);
  }
  return null;
}

/* ---------- Atelier : connexion ---------- */

const COOKIE = 'lignee_atelier';
function lireCookie(req) {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([a-f0-9]{48})').exec(req.headers.get('Cookie') || '');
  return m ? m[1] : '';
}
async function connecte(req, env) {
  // L'Espace du groupe ouvre l'atelier pour le président, sans lien par e-mail : il prouve qui il est
  // avec le secret partagé ESPACE_TOKEN et dit qui agit (pour l'historique des commandes).
  const esp = req.headers.get('X-Espace-Jeton');
  if (esp) {
    const qui = String(req.headers.get('X-Espace-Qui') || '').trim().toLowerCase().slice(0, 120);
    return memeJeton(esp, env.ESPACE_TOKEN) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(qui) ? { email: qui, espace: true } : null;
  }
  const jeton = lireCookie(req);
  return jeton ? env.AVIS.get('atelier:' + jeton, 'json') : null;
}

/* ---------- Atelier : pages ---------- */

const STYLE = `
@font-face{font-family:'Cormorant Garamond';font-style:normal;font-weight:300 600;font-display:swap;src:url(${SITE}/polices/cormorant-garamond.woff2) format('woff2')}
@font-face{font-family:'Inter';font-style:normal;font-weight:300 500;font-display:swap;src:url(${SITE}/polices/inter.woff2) format('woff2')}
:root{--nuit:#1B2A41;--or:#B89B5E;--or-t:#7D6431;--ivoire:#F5F1E8;--blanc:#FBF9F4;--pierre:#ECE6DA;--ligne:#D9D0BE;--ardoise:#5B6472;--vert:#2F6B3F;--rouge:#9B3B2E;--serif:'Cormorant Garamond',Garamond,Georgia,serif}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ivoire);color:var(--nuit);font:15px/1.5 Inter,-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif;overflow-wrap:break-word}
a{color:var(--nuit)}
button,a,summary,label{touch-action:manipulation}
header{position:sticky;top:0;z-index:5;background:var(--nuit);color:var(--ivoire);padding:12px 16px;padding-top:max(12px,env(safe-area-inset-top));display:flex;align-items:center;gap:10px}
header a{color:var(--ivoire);text-decoration:none}
header .marque{display:inline-flex;align-items:center;gap:10px;font:600 20px/1 var(--serif);letter-spacing:.22em}
header .marque img{width:30px;height:auto;display:block}
header .sous{font-size:13px;opacity:.75;border-left:1px solid rgba(245,241,232,.3);padding-left:10px}
header .qui{margin-left:auto;display:flex;align-items:center;gap:10px;font-size:13px;min-width:0}
header .qui span{opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
header .qui button{background:transparent;border:1px solid rgba(245,241,232,.5);color:var(--ivoire);font-size:13px;font-weight:500;padding:6px 12px;min-height:0;width:auto}
@media(max-width:640px){header .qui span{display:none}}
main{max-width:1000px;margin:0 auto;padding:20px 16px calc(60px + env(safe-area-inset-bottom));display:grid;gap:16px}
main>*{min-width:0}
h1{font:500 30px/1.1 var(--serif);margin:0}
h2{font:500 21px/1.2 var(--serif);margin:0}
.carte{background:var(--blanc);border:1px solid var(--ligne);border-radius:10px;padding:18px;display:grid;gap:12px;min-width:0}
.carte.or{border-top:3px solid var(--or)}
.m{color:var(--ardoise);font-size:13px}
.msg,.err{padding:12px 14px;border-radius:8px;margin:0}
.msg{background:#E7EFE5;border-left:3px solid var(--vert)}
.err{background:#F7E6E2;border-left:3px solid var(--rouge)}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;line-height:1.4;background:var(--ivoire);border:1px solid var(--ligne);white-space:nowrap;font-weight:500}
.badge.alerte{background:#F7E6E2;border-color:#E2B9AF;color:var(--rouge)}
.badge.ok{background:#E7EFE5;border-color:#BBD2B7;color:var(--vert)}
.badge.nuit{background:var(--nuit);border-color:var(--nuit);color:var(--ivoire)}
/* Formulaires : 16 px pour que l'iPhone ne zoome pas en tapant */
form{display:grid;gap:12px;margin:0}
label{display:grid;gap:6px;font-size:14px;font-weight:500}
input[type=text],input[type=email],input[type=date],input[type=file],textarea,select{font:inherit;font-size:16px;font-weight:400;width:100%;max-width:100%;border:1px solid #CFC5B1;border-radius:8px;padding:11px 12px;background:var(--ivoire);color:var(--nuit)}
input[type=file]{padding:9px;background:var(--blanc)}
textarea{min-height:110px;resize:vertical}
input:focus,textarea:focus,select:focus{outline:2px solid var(--or);outline-offset:1px;border-color:var(--or)}
.case{display:flex;gap:10px;align-items:flex-start;font-weight:400}
.case input{width:20px;height:20px;margin:1px 0 0;flex:none;accent-color:var(--nuit)}
button,.bouton{font:inherit;font-weight:600;font-size:15px;border-radius:999px;min-height:46px;padding:11px 22px;border:1px solid var(--nuit);background:var(--nuit);color:var(--ivoire);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;text-align:center;justify-self:start}
button:active,.bouton:active{transform:scale(.98)}
button:disabled{opacity:.6}
button.sec,.bouton.sec{background:transparent;color:var(--nuit)}
button.danger{background:var(--rouge);border-color:var(--rouge)}
@media(max-width:640px){.carte button,.carte .bouton{width:100%;justify-self:stretch}}
.boutons{display:flex;gap:8px;flex-wrap:wrap}
@media(max-width:640px){.boutons{display:grid}}
details.carte>summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:12px}
details.carte>summary::-webkit-details-marker{display:none}
details.carte>summary::after{content:"+";font-size:22px;line-height:1;color:var(--or-t)}
details.carte[open]>summary::after{content:"–"}
/* Liste : une carte par commande */
.entete-liste{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.onglets{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -16px;padding:2px 16px;scroll-snap-type:x proximity}
.onglets::-webkit-scrollbar{display:none}
.onglets a{flex:none;scroll-snap-align:start;padding:9px 14px;border:1px solid var(--ligne);border-radius:999px;text-decoration:none;font-size:14px;background:var(--blanc);white-space:nowrap}
.onglets a.actif{background:var(--nuit);color:var(--ivoire);border-color:var(--nuit)}
.onglets b{font-weight:600;margin-left:6px;opacity:.8}
.cmds{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.cmd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:center;background:var(--blanc);border:1px solid var(--ligne);border-radius:10px;padding:14px 16px;text-decoration:none;color:var(--nuit);transition:border-color .15s,box-shadow .15s}
.cmd:hover{border-color:var(--or);box-shadow:0 2px 10px rgba(27,42,65,.06)}
.cmd:active{background:#F3EEE4}
.cmd.alerte{border-left:3px solid var(--rouge)}
.cmd .num{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.01em}
.cmd .quoi{grid-column:1/-1;font:500 19px/1.2 var(--serif)}
.cmd .qui2{grid-column:1/-1;color:var(--ardoise);font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cmd .quand{grid-column:1/-1;font-size:13px;color:var(--ardoise);display:flex;gap:6px;flex-wrap:wrap}
.cmd .quand .rouge{color:var(--rouge);font-weight:600}
.vide{text-align:center;padding:32px 18px}
.outils{display:grid;gap:12px}
.outil{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.outil p{margin:0;flex:1 1 220px}
@media(max-width:640px){.outil{display:grid}}
/* Fiche */
.retour{display:inline-flex;align-items:center;gap:6px;text-decoration:none;font-size:14px;font-weight:500;padding:6px 0}
.titre-fiche{display:grid;gap:8px}
.titre-fiche h1{font-size:28px}
.titre-fiche .num{font-size:13px;color:var(--ardoise);letter-spacing:.04em}
@media(max-width:640px){.titre-fiche h1{font-size:25px}}
.frise{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
.frise span{padding:9px 4px;text-align:center;font-size:12px;border-radius:6px;background:var(--blanc);border:1px solid var(--ligne);color:var(--ardoise);line-height:1.25}
.frise span.fait{background:var(--pierre);color:var(--nuit)}
.frise span.ici{background:var(--nuit);color:var(--ivoire);border-color:var(--nuit);font-weight:600}
.frise-mobile{display:none}
@media(max-width:640px){.frise{display:none}.frise-mobile{display:grid;gap:8px}
.frise-mobile .barre{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}.frise-mobile .barre i{height:6px;border-radius:3px;background:var(--ligne)}
.frise-mobile .barre i.fait{background:var(--or)}.frise-mobile .barre i.ici{background:var(--nuit)}}
.grille{display:grid;gap:16px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
.colonne{display:grid;gap:16px;min-width:0}
@media(max-width:760px){.grille{grid-template-columns:minmax(0,1fr)}.colonne.actions{order:-1}}
dl{display:grid;grid-template-columns:minmax(90px,32%) minmax(0,1fr);gap:8px 14px;margin:0}
dt{color:var(--ardoise);font-size:13px;padding-top:1px}
dd{margin:0;min-width:0;overflow-wrap:anywhere}
.journal{display:grid;gap:14px;margin:0;padding:0;list-style:none}
.journal li{border-left:2px solid var(--ligne);padding:2px 0 2px 12px;display:grid;gap:4px;min-width:0}
.journal li.client{border-color:var(--or)}
.journal li.note{border-color:var(--ardoise);background:#EEF0F2;padding:8px 12px;border-radius:0 8px 8px 0}
.photos,.apercu{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px}
.photos a{display:block;aspect-ratio:1;overflow:hidden;border-radius:8px;border:1px solid var(--ligne)}
.photos img,.apercu img{width:100%;height:100%;aspect-ratio:1;object-fit:cover;display:block;border-radius:8px}
.photo-champ{display:grid;gap:8px}
.ajout-photo{position:relative;overflow:hidden;font-weight:600;gap:8px}
.ajout-photo::before{content:"";width:18px;height:18px;background:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8'%3E%3Cpath d='M4 8h3l2-3h6l2 3h3v11H4z'/%3E%3Ccircle cx='12' cy='13' r='3.5'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8'%3E%3Cpath d='M4 8h3l2-3h6l2 3h3v11H4z'/%3E%3Ccircle cx='12' cy='13' r='3.5'/%3E%3C/svg%3E") center/contain no-repeat}
.ajout-photo input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
.ajout-photo:focus-within{outline:2px solid var(--or);outline-offset:2px}
@media(max-width:640px){.ajout-photo{width:100%}}
details.carte:not([open]){gap:0}
.connexion-logo{text-align:center;padding:18px 0 4px}
.connexion-logo img{width:190px;height:auto}
.connexion-logo p{margin:8px 0 0;font-size:12px;letter-spacing:.32em;text-transform:uppercase;color:var(--or-t)}
main:has(.connexion-logo){max-width:480px;justify-items:stretch}
fieldset.colis{border:1px solid var(--or);border-radius:8px;padding:14px;margin:0;display:grid;gap:12px;min-width:0}
fieldset.colis legend{font-weight:600;font-size:14px;padding:0 6px;color:var(--or-t)}
fieldset.colis [hidden],fieldset.colis[hidden]{display:none}
.liens{display:flex;gap:6px 16px;flex-wrap:wrap;font-size:14px}
/* Comptes */
.sections{display:flex;gap:22px;border-bottom:1px solid var(--ligne)}
.sections a{padding:6px 0 10px;text-decoration:none;font-weight:600;color:var(--ardoise);border-bottom:3px solid transparent;margin-bottom:-1px}
.sections a.actif{color:var(--nuit);border-color:var(--or)}
.chiffres{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 18px;text-decoration:none;color:var(--nuit)}
.chiffres.quatre{grid-template-columns:repeat(4,minmax(0,1fr))}
.chiffres>div{display:flex;flex-direction:column;justify-content:space-between;gap:4px;min-width:0}
.chiffres b{font:500 28px/1.1 var(--serif);white-space:nowrap}
.lien-chiffres:hover{border-color:var(--or)}
@media(max-width:640px){.chiffres.quatre{grid-template-columns:repeat(2,minmax(0,1fr))}.chiffres:not(.quatre){grid-template-columns:repeat(2,minmax(0,1fr))}.chiffres:not(.quatre)>div:last-child{grid-column:1/-1;flex-direction:row;align-items:baseline;justify-content:space-between}.chiffres b{font-size:25px}}
.neg{color:var(--rouge)}
dl.compte{grid-template-columns:minmax(0,1fr) auto;gap:9px 14px}
dl.compte dt{font-size:14px}
dl.compte dd{text-align:right;white-space:nowrap}
dl.compte .total{border-top:1px solid var(--ligne);padding-top:9px;color:var(--nuit)}
.rappels{border-left:3px solid var(--or)}
.rappels ul{margin:0;padding-left:18px;display:grid;gap:6px;font-size:14px}
.tableau{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{border-collapse:collapse;width:100%;font-size:14px}
th{font-size:12px;font-weight:500;color:var(--ardoise);text-align:left;white-space:nowrap}
th,td{padding:9px 12px 9px 0;border-bottom:1px solid var(--ligne);vertical-align:top}
tr>:last-child{padding-right:0}
tbody tr:last-child td{border-bottom:0}
td.n,th.n{text-align:right;white-space:nowrap}
tr.ici td{font-weight:600}
@media(max-width:640px){.large{display:none}}
.carte button.mini{width:auto;min-height:0;padding:5px 10px;font-size:12px;font-weight:500;background:transparent;color:var(--rouge);border-color:#E2B9AF}
.lien-resume{cursor:pointer;font-weight:600;font-size:14px;padding:4px 0}
.deux{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));align-items:end}
.rapide{margin-top:6px}
.rapide button{min-height:40px;padding:8px 18px;font-size:14px}
@media(max-width:640px){.rapide button{width:100%}}
.fini{background:#E7EFE5;border-color:#BBD2B7}
`;
/* Onglets Commandes / Comptes, affichés à la direction seulement. */
export const navigation = ici => `<nav class="sections" aria-label="Atelier">${[['commandes', '/atelier', 'Commandes'], ['comptes', '/atelier/comptes', 'Comptes']].map(([k, u, n]) => `<a href="${u}"${k === ici ? ' class="actif" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
export function page(titrePage, corps, qui) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#1B2A41">
<link rel="icon" type="image/png" sizes="32x32" href="${SITE}/images/favicon-32.png"><link rel="apple-touch-icon" href="${SITE}/images/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="Atelier Lignée"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<title>${echap(titrePage)} · Atelier Lignée</title><style>${STYLE}</style></head><body>
<header><a class="marque" href="/atelier" aria-label="Lignée, atelier"><img src="${SITE}/images/monogramme-entete.png" width="96" height="89" alt="">LIGNÉE</a><span class="sous">Atelier</span>${qui ? `<div class="qui"><span>${echap(qui)}</span><form method="post" action="/atelier/sortir"><button>Sortir</button></form></div>` : ''}</header>
<main>${corps}</main>
<script>
/* Un bouton envoyé une fois : pas de double clic, et l'on voit que ça travaille. */
document.querySelectorAll('form').forEach(function(f){f.addEventListener('submit',function(){var b=f.querySelector('button:not([type=button])');if(b&&!b.disabled){setTimeout(function(){b.disabled=true;b.textContent='Un instant…';},0);}});});
</script></body></html>`;
}

function pageConnexion(message, erreur) {
  return page('Connexion', `<div class="connexion-logo"><img src="${SITE}/images/logo-lignee.png" width="900" height="569" alt="Lignée"><p>Atelier</p></div>
${message ? `<p class="${erreur ? 'err' : 'msg'}">${echap(message)}</p>` : ''}
<form method="post" action="/atelier/connexion" class="carte or" style="max-width:460px;width:100%">
<p style="margin:0">Saisissez votre adresse : si elle est autorisée, vous recevez un lien de connexion, valable 15 minutes.</p>
<label>Adresse e-mail<input type="email" name="email" required autocomplete="email" inputmode="email" autocapitalize="off"></label>
<button>Recevoir mon lien</button>
</form>`);
}

const ONGLETS = [['encours', 'En cours'], ...Object.keys(ETAPES).map(e => [e, ETAPES[e].atelier]), ['toutes', 'Toutes']];
const EN_COURS = ['payee', 'recus', 'proposition', 'confection', 'expediee'];
export const enAlerte = r => ALERTES[r.e] !== undefined && jours(r.m || r.d) >= ALERTES[r.e];

/* Ce que coûtent les envois, sur les commandes dont l'aller et le retour sont passés par Boxtal. */
export function bilanFrais(liste) {
  const faites = liste.filter(r => r.k && r.e !== 'annulee');
  if (!faites.length) return `<div class="carte outil"><p><b>Frais d’envoi</b><br><span class="m">Le coût réel des étiquettes (aller et retour) s’affichera ici dès la première commande envoyée, pour vérifier que le prix couvre les envois.</span></p></div>`;
  const moy = l => l.length ? Math.round(l.reduce((t, r) => t + (r.f || 0), 0) * 1.2 / l.length) : 0;
  const rel = faites.filter(r => !r.s), dom = faites.filter(r => r.s);
  const ligne = (nom, l, paye) => l.length ? `<br>${nom} : <b>${euros(moy(l))}</b> TTC en moyenne par commande${paye ? `, dont ${euros(paye)} payés par le client` : ''} (${l.length} commande${l.length > 1 ? 's' : ''})` : '';
  const domMoy = dom.length ? Math.round(dom.reduce((t, r) => t + (r.s || 0), 0) / dom.length) : 0;
  const alerte = dom.length && moy(dom) - domMoy > moy(rel) + 100 ? `<br><span class="rouge">Le retour à domicile coûte plus que ce qu’il rapporte : pensez à augmenter le supplément.</span>` : '';
  return `<div class="carte outil"><p><b>Frais d’envoi</b> <span class="m">(étiquettes Boxtal, aller + retour, ≈ TTC)</span><span class="m">${ligne('Point relais', rel, 0)}${ligne('Domicile', dom, domMoy)}${alerte}</span></p></div>`;
}

export function pageListe(liste, onglet, qui, message, config = { active: false, manque: [] }) {
  const compte = k => k === 'toutes' ? liste.length : k === 'encours' ? liste.filter(r => EN_COURS.includes(r.e)).length : liste.filter(r => r.e === k).length;
  const filtre = onglet === 'toutes' ? liste : onglet === 'encours' ? liste.filter(r => EN_COURS.includes(r.e)) : liste.filter(r => r.e === onglet);
  // En cours : les plus anciennes dans leur étape d'abord ; sinon les plus récentes d'abord.
  filtre.sort((a, b) => onglet === 'encours' ? String(a.m || a.d).localeCompare(String(b.m || b.d)) : String(b.d).localeCompare(String(a.d)));
  const alertes = liste.filter(r => enAlerte(r)).length;
  const cartes = filtre.map(r => {
    const al = enAlerte(r), j = jours(r.m || r.d);
    return `<li><a class="cmd${al ? ' alerte' : ''}" href="/atelier/commande?c=${encodeURIComponent(r.session)}">
<span class="num">${echap(r.n)}</span><span class="badge${al ? ' alerte' : r.e === 'livree' ? ' ok' : r.e === 'annulee' ? '' : ' nuit'}">${echap((ETAPES[r.e] || {}).atelier || r.e)}</span>
<span class="quoi">${echap(NOMS[r.o] || 'Souvenir')}${r.q > 1 ? ' × ' + r.q : ''} <span class="m" style="font-family:inherit">· ${euros(r.t)}</span></span>
<span class="qui2">${echap(r.nom || '—')}</span>
<span class="quand"><span>${echap(new Date(r.d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' }))}</span><span>·</span><span class="${al ? 'rouge' : ''}">${r.e === 'livree' && r.lv ? 'livrée le ' + echap(dateFr(r.lv)) : j === 0 ? 'aujourd’hui dans cette étape' : `depuis ${j} jour${j > 1 ? 's' : ''}`}${al ? ' · à surveiller' : ''}</span></span>
</a>${r.e === 'expediee' ? `<form class="rapide" method="post" action="/atelier/action" enctype="multipart/form-data" onsubmit="return confirm('Marquer la commande ${echap(r.n)} comme livrée ?')"><input type="hidden" name="c" value="${echap(r.session)}"><input type="hidden" name="action" value="livrer"><button class="sec">Marquer livrée</button></form>` : ''}</li>`;
  }).join('');
  const titreVide = onglet === 'encours' ? 'Aucune commande en cours.' : 'Aucune commande ici.';
  return page('Commandes', `${config.mois ? navigation('commandes') + comptes.bandeauMois(config.mois) : ''}<div class="entete-liste"><h1>Commandes</h1>${alertes ? `<span class="badge alerte">${alertes} à surveiller</span>` : ''}</div>
${message ? `<p class="msg">${echap(message)}</p>` : ''}
<nav class="onglets" aria-label="Étapes">${ONGLETS.filter(([k]) => ['encours', 'toutes'].includes(k) || compte(k)).map(([k, n]) => `<a href="/atelier?vue=${k}" class="${k === onglet ? 'actif' : ''}"${k === onglet ? ' aria-current="page"' : ''}>${echap(n)}<b>${compte(k)}</b></a>`).join('')}</nav>
${filtre.length ? `<ul class="cmds">${cartes}</ul>` : `<div class="carte vide"><h2>${titreVide}</h2><p class="m" style="margin:0">Les nouvelles commandes payées arrivent ici automatiquement, et vous êtes prévenu par e-mail.</p></div>`}
<div class="outils">
<div class="carte outil"><p><b>Commandes manquantes&nbsp;?</b><br><span class="m">Ajoute les commandes payées des 90 derniers jours qui ne sont pas encore ici. Aucun e-mail n’est envoyé.</span></p><form method="post" action="/atelier/synchro"><button class="sec">Récupérer les commandes Stripe</button></form></div>
${bilanFrais(liste)}
<div class="carte outil"><p><b>Étiquettes prépayées Mondial Relay</b><br><span class="m">${config.active ? `<b style="color:var(--vert)">Actives</b>${config.test ? ' · environnement de test' : ''}` : `Pas encore actives. Il manque&nbsp;: ${config.manque.map(echap).join(', ')}.`}</span></p><form method="post" action="/atelier/boxtal"><button class="sec">Tester Boxtal</button></form></div>
<p class="m" style="margin:0">Une commande passe « à surveiller » quand elle reste trop longtemps dans une étape&nbsp;: ${Object.entries(ALERTES).map(([e, j]) => `${ETAPES[e].atelier.toLowerCase()} ${j} j`).join(' · ')}.</p>
</div>`, qui);
}

/* Formulaire d'action avec message, photos et choix de prévenir le client. */
function formAction(c, action, libelle, opts = {}) {
  return `<form method="post" action="/atelier/action" enctype="multipart/form-data" class="carte${opts.or ? ' or' : ''}" data-photos>
<input type="hidden" name="c" value="${echap(c.session)}"><input type="hidden" name="action" value="${action}">
<h2>${echap(opts.titre || libelle)}</h2>${opts.aide ? `<p class="m" style="margin:0">${opts.aide}</p>` : ''}
${opts.avant || ''}
${opts.message === false ? '' : `<label>${echap(opts.labelMessage || 'Message au client (facultatif)')}<textarea name="message" ${opts.requis ? 'required' : ''} placeholder="${echap(opts.placeholder || '')}"></textarea></label>`}
${opts.photos === false ? '' : `<div class="photo-champ"><label class="bouton sec ajout-photo"><input type="file" name="photo" accept="image/*" multiple>Ajouter des photos</label><span class="m">Facultatif, 6 au plus. Prises au téléphone, elles sont allégées automatiquement.</span><div class="apercu"></div></div>`}
${opts.prevenir === false ? '' : `<label class="case"><input type="checkbox" name="prevenir" value="oui"${opts.dejaPrevenu ? '' : ' checked'}> Envoyer l'e-mail au client${opts.dejaPrevenu ? ' (déjà prévenu : laissez décoché)' : ''}</label>`}
<button${opts.danger ? ' class="danger"' : ''}>${echap(libelle)}</button></form>`;
}

/* « Écrire au client » : un modèle remplit l'objet et le message, à relire et modifier avant l'envoi. */
function carteCourrier(c, config) {
  if (!c.email) return '';
  const { liste, defaut } = modelesPour(c, config.active);
  const effet = v => v ? `La commande passera en « ${ETAPES[v].client} » : sa page de suivi dira la même chose que l’e-mail.` : '';
  const d = liste.find(x => x.cle === defaut);
  const auto = c.envoi && c.envoi.statut !== 'annulee' ? { transporteur: c.envoi.transporteur, numero: (c.envoi.suivi || {}).numero, lien: (c.envoi.suivi || {}).lien } : null;
  const x0 = c.expedition || auto || { transporteur: c.livraison === 'domicile' ? 'colissimo' : 'mondialrelay' };
  return `<details class="carte" id="ecrire"><summary>Écrire au client (modèles d’e-mails)</summary><form method="post" action="/atelier/action" enctype="multipart/form-data" data-photos data-courrier>
<input type="hidden" name="c" value="${echap(c.session)}"><input type="hidden" name="action" value="courrier">
<label>Modèle<select name="modele">${liste.map(x => `<option value="${x.cle}" data-objet="${echap(x.objet)}" data-texte="${echap(x.texte)}" data-aide="${echap(x.aide)}" data-effet="${echap(effet(x.vers))}" data-colis="${x.colis ? 1 : ''}"${x.cle === defaut ? ' selected' : ''}>${echap(x.nom)}</option>`).join('')}</select></label>
<p class="m aide-modele" style="margin:0"${d.aide ? '' : ' hidden'}>${echap(d.aide)}</p>
<fieldset class="colis"${d.colis ? '' : ' hidden disabled'}><legend>Suivi du colis</legend>
<label>Transporteur<select name="transporteur">${Object.entries(TRANSPORTEURS).map(([k, v]) => `<option value="${k}"${k === x0.transporteur ? ' selected' : ''}>${echap(v[0])}</option>`).join('')}</select></label>
<label>Numéro de suivi<input type="text" name="suivi" autocomplete="off" autocapitalize="characters" maxlength="60" pattern="[A-Za-z0-9 \\-]{4,60}" title="Des lettres et des chiffres seulement" value="${echap(x0.numero || '')}" placeholder="Collez le numéro ici"></label>
<label class="lien-colis">Lien de suivi<input type="text" name="lien" inputmode="url" autocapitalize="off" pattern="https://.+" title="Le lien commence par https://" value="${echap(x0.transporteur === 'autre' ? x0.lien || '' : '')}" placeholder="https://…"></label>
<p class="m" style="margin:0">L’e-mail affiche le numéro et un bouton « Suivre le colis ».</p></fieldset>
<label>Objet<input type="text" name="objet" required maxlength="120" autocomplete="off" value="${echap(d.objet)}"></label>
<label>Message, à modifier comme vous voulez<textarea name="message" required maxlength="3000" style="min-height:260px">${echap(d.texte)}</textarea></label>
<div class="photo-champ"><label class="bouton sec ajout-photo"><input type="file" name="photo" accept="image/*" multiple>Ajouter des photos</label><span class="m">Facultatif, 6 au plus.</span><div class="apercu"></div></div>
<p class="m" style="margin:0">Envoyé à <b>${echap(c.email)}</b>, avec la signature de la maison. Le message s’affiche aussi sur sa page de suivi.</p>
<p class="msg effet"${d.vers ? '' : ' hidden'}>${echap(effet(d.vers))}</p>
<button>Envoyer l’e-mail</button></form></details>`;
}

function carteEtiquette(c, config) {
  const e = c.etiquette;
  if (!e && !config.active) return `<div class="carte"><h2>Étiquette prépayée</h2><p class="m" style="margin:0">Non configurée (il manque : ${echap(config.manque.join(', '))}). Le client voit « nous vous écrivons avec l’adresse ».</p></div>`;
  if (!e) return `<div class="carte"><h2>Étiquette prépayée</h2><p class="m" style="margin:0">${c.etape === 'payee' ? 'Pas encore demandée : le client la crée depuis sa page de suivi quand il est prêt.' : 'Non utilisée.'}</p></div>`;
  const etat = e.statut === 'annulee' ? 'Annulée' : e.arrivee ? 'Colis arrivé, à retirer' : e.suivi ? (etiquette.ETATS_COLIS[e.suivi.statut] || e.suivi.message || e.suivi.statut) : e.statut === 'prete' ? 'Étiquette prête, colis pas encore déposé' : 'En préparation chez Boxtal';
  const form = (action, libelle, cls) => `<form method="post" action="/atelier/action" enctype="multipart/form-data" ><input type="hidden" name="c" value="${echap(c.session)}"><input type="hidden" name="action" value="${action}"><button class="${cls || 'sec'}">${libelle}</button></form>`;
  return `<div class="carte"><h2>Étiquette prépayée</h2><dl>
<dt>État</dt><dd><span class="badge${e.arrivee ? ' alerte' : ''}">${echap(etat)}</span></dd>
<dt>Créée le</dt><dd>${echap(dateFr(e.date, true))} · ${echap(etiquette.NOM_OFFRE)}${e.prixHT != null ? ' · ' + euros(Math.round(e.prixHT * 100)) + ' HT' : ''}</dd>
<dt>Vers</dt><dd>${echap(e.point || '')}</dd>
${c.expediteur ? `<dt>Expéditeur</dt><dd>${echap(`${c.expediteur.prenom} ${c.expediteur.nom}, ${c.expediteur.rue}, ${c.expediteur.cp} ${c.expediteur.ville} · ${c.expediteur.telephone}`)}</dd>` : ''}
${e.suivi && e.suivi.numero ? `<dt>Suivi</dt><dd>${echap(e.suivi.numero)}${e.suivi.lien ? ` · <a href="${echap(e.suivi.lien)}" target="_blank">suivre</a>` : ''}</dd>` : ''}
<dt>Boxtal</dt><dd class="m">commande ${echap(e.id)}</dd></dl>
<div class="boutons">${e.statut === 'prete' ? `<a class="bouton sec" href="${lienEtiquette(c.session)}" target="_blank">Voir l’étiquette</a>` : ''}${e.statut !== 'annulee' && !e.arrivee ? form('etiquette-relire', 'Actualiser le suivi') : ''}${e.statut !== 'annulee' && !e.depose ? form('etiquette-annuler', 'Annuler l’étiquette') : ''}</div>
${e.statut !== 'annulee' && !e.depose ? '<p class="m" style="margin:0">Annuler rembourse l’étiquette chez Boxtal tant que le colis n’est pas déposé, et permet au client d’en créer une nouvelle (autre adresse, autre poids).</p>' : ''}</div>`;
}

/* Envoi du souvenir au client : où, étiquette à imprimer, suivi, et ce que coûtent les envois. */
function carteEnvoi(c, config) {
  const d = c.destination, x = c.envoi && c.envoi.statut !== 'annulee' ? c.envoi : null;
  const form = (action, libelle, cls) => `<form method="post" action="/atelier/action" enctype="multipart/form-data"><input type="hidden" name="c" value="${echap(c.session)}"><input type="hidden" name="action" value="${action}"><button class="${cls || 'sec'}">${libelle}</button></form>`;
  const ou = d ? (d.mode === 'relais' && d.point ? `Point relais ${d.point.nom}, ${d.point.adresse} (${d.point.code})` : `${d.adresse.rue}${d.adresse.complement ? ', ' + d.adresse.complement : ''}, ${d.adresse.cp} ${d.adresse.ville}`) : '';
  const fr = frais(c);
  const lignesFrais = [fr.aller ? `Envoi des vêtements · ${euros(fr.aller)} HT` : '', fr.retour ? `Retour du souvenir · ${euros(fr.retour)} HT` : '', fr.main ? `Achetée sur Boxtal · ${euros(fr.main)} HT` : '', fr.paye ? `Payé par le client (retour à domicile) · ${euros(fr.paye)} TTC` : ''].filter(Boolean);
  const bilan = fr.cout ? `<dt>Frais d’envoi</dt><dd>${lignesFrais.map(echap).join('<br>')}<br><b>Coût pour Lignée · ≈ ${euros(Math.max(0, Math.round(fr.cout * 1.2) - fr.paye))} TTC</b></dd>` : '';
  if (!config.active && !d && !x) return '';
  return `<div class="carte${x && x.statut === 'prete' && c.etape !== 'expediee' && c.etape !== 'livree' ? ' or' : ''}"><h2>Envoi au client</h2><dl>
<dt>Retour</dt><dd>${c.livraison === 'domicile' ? 'à domicile (option payée)' : 'en point relais (inclus)'}</dd>
<dt>Où</dt><dd>${d ? echap(ou) + `<br><span class="m">${echap(d.adresse.prenom + ' ' + d.adresse.nom)} · ${echap(d.adresse.telephone || '')}</span>` : `<span class="badge alerte">pas encore indiqué par le client</span>`}</dd>
${x ? `<dt>Étiquette</dt><dd>${echap(x.nomOffre)} · ${echap(dateFr(x.date, true))}${x.prixHT != null ? ' · ' + euros(Math.round(x.prixHT * 100)) + ' HT' : ''}</dd>
<dt>État</dt><dd><span class="badge${x.incident ? ' alerte' : ''}">${echap(x.suivi ? etiquette.ETATS_RETOUR[x.suivi.statut] || x.suivi.statut : x.statut === 'prete' ? 'À imprimer et déposer' : 'En préparation chez Boxtal')}</span>${x.suivi && x.suivi.numero ? ` · ${echap(x.suivi.numero)}${x.suivi.lien ? ` · <a href="${echap(x.suivi.lien)}" target="_blank">suivre</a>` : ''}` : ''}</dd>` : ''}
${bilan}</dl>
${x ? `<div class="boutons">${x.statut === 'prete' ? `<a class="bouton" href="${lienRetourAtelier(c.session)}" target="_blank">Imprimer l’étiquette de retour</a>` : ''}${form('retour-relire', 'Actualiser le suivi')}${!x.suivi || x.suivi.statut === 'ANNOUNCED' ? form('retour-annuler', 'Annuler l’étiquette') : ''}</div>
${x.statut === 'prete' && (!x.suivi || x.suivi.statut === 'ANNOUNCED') ? `<p class="m" style="margin:0">Déposez le colis ${x.transporteur === 'mondialrelay' ? 'au Lidl ou dans n’importe quel point Mondial Relay' : x.transporteur === 'colissimo' ? 'dans un bureau de poste' : 'chez le transporteur'} : le client est prévenu seul au dépôt, puis à l’arrivée.</p>` : ''}` : !d && ETAPES_RETOUR_OUVERTES.includes(c.etape) ? `<div class="boutons">${form('relancer', c.livraison === 'domicile' ? 'Redemander son adresse' : 'Redemander son point relais')}</div>` : ''}</div>`;
}

export function pageCommande(c, qui, message, erreur, config = { active: false, manque: [] }) {
  const idx = PARCOURS.indexOf(SUR_FRISE(c.etape));
  const nomEtape = e => e === 'payee' ? 'Payée' : ETAPES[e].client;
  const frise = c.etape === 'annulee' ? ''
    : `<div class="frise" aria-hidden="true">${PARCOURS.map((e, i) => `<span class="${i < idx ? 'fait' : i === idx ? 'ici' : ''}">${echap(nomEtape(e))}</span>`).join('')}</div>
<div class="frise-mobile"><div class="barre">${PARCOURS.map((e, i) => `<i class="${i < idx ? 'fait' : i === idx ? 'ici' : ''}"></i>`).join('')}</div><span class="m">Étape ${idx + 1} sur ${PARCOURS.length}${idx + 1 < PARCOURS.length ? ` · ensuite&nbsp;: ${echap(nomEtape(PARCOURS[idx + 1]).toLowerCase())}` : ''}</span></div>`;
  const lignes = c.lignes.map(l => `${echap(l.libelle)}${l.quantite > 1 ? ' × ' + l.quantite : ''} · ${euros(l.montant)}`).join('<br>');
  const actions = [];
  const vet = AVEC_VETEMENTS(c.objet);
  const dest = c.destination;
  const envoiActif = c.envoi && c.envoi.statut !== 'annulee';
  if (['payee', 'recus'].includes(c.etape)) actions.push(formAction(c, 'recus', vet ? 'Vêtements reçus : démarrer la confection' : 'Démarrer la confection', { or: true,
    aide: vet ? 'Le client reçoit « Nous avons bien reçu ses vêtements » avec vos photos, et la commande passe en confection.' + (dest ? '' : ' Il lui est aussi demandé où recevoir son souvenir.') : 'Le client est prévenu que la confection commence.',
    dejaPrevenu: c.journal.some(e => e.type === 'courrier' && /bien reçu vos vêtements/.test(e.titre || '')),
    placeholder: 'Le pull bleu et la chemise à carreaux sont bien arrivés, en parfait état.' }));
  if (['confection', 'proposition'].includes(c.etape) && !envoiActif) {
    const sans = !config.active;
    actions.push(formAction(c, 'termine', sans ? 'Terminé' : 'Terminé : créer l’étiquette de retour', { or: true,
      aide: sans ? 'Étiquettes Boxtal non configurées : utilisez « Expédier autrement » ci-dessous.'
        : dest ? `L’étiquette est créée chez Boxtal vers ${dest.mode === 'relais' && dest.point ? 'le point relais « ' + echap(dest.point.nom) + ' »' : 'son domicile'}, et vous arrive par e-mail à imprimer. Le client reçoit vos photos ; il est prévenu seul au dépôt, puis à la livraison.`
        : `Le client n’a pas encore indiqué ${c.livraison === 'domicile' ? 'son adresse' : 'son point relais'} : il reçoit vos photos et le lui est demandé. L’étiquette se crée seule dès qu’il répond.`,
      labelMessage: 'Un mot au client (facultatif)', placeholder: 'Le voici terminé, avec la poche de sa chemise sur le ventre.' }));
  }
  if (envoiActif && ['confection', 'proposition'].includes(c.etape)) {
    const x = c.envoi;
    actions.push(`<div class="carte or"><h2>${x.statut === 'prete' ? 'Imprimez l’étiquette et déposez le colis' : 'Étiquette de retour en préparation'}</h2>
<p class="m" style="margin:0">${x.statut === 'prete' ? `${echap(x.nomOffre)}, vers ${echap(x.vers)}. Déposez-le ${x.transporteur === 'mondialrelay' ? 'au Lidl ou dans n’importe quel point Mondial Relay' : x.transporteur === 'colissimo' ? 'dans un bureau de poste' : 'chez le transporteur'}&nbsp;: la suite se fait seule (client prévenu au dépôt, puis « Livrée » à la remise).` : 'Boxtal prépare le PDF, il arrive aussi par e-mail. Actualisez dans un instant.'}</p>
${x.statut === 'prete' ? `<a class="bouton" href="${lienRetourAtelier(c.session)}" target="_blank">Imprimer l’étiquette de retour</a>` : `<a class="bouton sec" href="/atelier/commande?c=${encodeURIComponent(c.session)}">Actualiser</a>`}</div>`);
  }
  if (c.etape === 'expediee' && envoiActif) actions.push(`<div class="carte"><h2>Rien à faire</h2><p class="m" style="margin:0">Le colis est en route${c.envoi.suivi ? ' (' + echap(etiquette.ETATS_RETOUR[c.envoi.suivi.statut] || c.envoi.suivi.statut).toLowerCase() + ')' : ''}. La commande passe seule en « Livrée » quand le client le reçoit.</p></div>`);
  if (['recus', 'proposition', 'confection'].includes(c.etape)) actions.push(`<details class="carte"><summary>Envoyer des nouvelles (photos en cours)</summary>${formAction(c, 'nouvelles', 'Envoyer des nouvelles', { aide: 'Photos de la confection, sans changer d’étape.', placeholder: 'Le corps est assemblé, voici les premières photos.' }).replace('class="carte" data-photos', 'data-photos')}</details>`);
  if (['confection', 'proposition'].includes(c.etape)) actions.push(`<details class="carte"><summary>Demander une validation au client (gravure, doute)</summary>${formAction(c, 'proposition', 'Demander la validation', { requis: true, labelMessage: 'Ce que vous lui proposez (obligatoire)', aide: 'Facultatif. Le client voit votre message et vos photos avec « Je valide » ou « Je souhaite changer quelque chose » ; vous êtes prévenu de sa réponse.', placeholder: 'Voici l’épreuve de la gravure : « Papi · 1938-2026 ». Elle vous convient ?' }).replace('class="carte" data-photos', 'data-photos')}</details>`);
  if (c.etape === 'proposition') actions.push(formAction(c, 'valider', 'Le client a donné son accord', { aide: 'S’il a validé par téléphone ou par e-mail.', photos: false, labelMessage: 'Note ajoutée à l’e-mail (facultatif)' }));
  if (['confection', 'proposition'].includes(c.etape)) actions.push(`<details class="carte"><summary>Expédier autrement (sans étiquette automatique)</summary>${formAction(c, 'expedier', 'Marquer expédiée', {
    avant: `<label>Transporteur<select name="transporteur">${Object.entries(TRANSPORTEURS).map(([k, v]) => `<option value="${k}">${echap(v[0])}</option>`).join('')}</select></label>
<label>Numéro de suivi<input type="text" name="suivi" autocomplete="off"></label>
<label>Lien de suivi (seulement pour « Autre transporteur »)<input type="text" name="lien" placeholder="https://…"></label>`,
    aide: 'Si vous déposez le colis vous-même, sans l’étiquette Boxtal. Le client reçoit le numéro et le lien de suivi.' }).replace('class="carte" data-photos', 'data-photos')}</details>`);
  if (c.etape === 'expediee' || (['confection', 'proposition'].includes(c.etape) && !envoiActif)) {
    const enRoute = c.etape === 'expediee', aujourdhui = comptes.jourParis();
    const f = formAction(c, 'livrer', 'Livrée : travail terminé', { or: enRoute && !envoiActif, titre: 'La commande est bien livrée', message: false, photos: false, prevenir: false,
      avant: `<label>Livrée le<input type="date" name="date" required min="${comptes.jourParis(c.date)}" max="${aujourdhui}" value="${aujourdhui}"></label>`,
      aide: (envoiActif ? 'Seulement si le transporteur ne le signale pas. ' : enRoute ? 'Le client peut aussi le confirmer lui-même depuis sa page. ' : 'Si vous avez remis le souvenir au client vous-même. ') + 'Aucun e-mail ne part maintenant ; l’invitation à donner son avis suit quelques jours après.' });
    actions.push(enRoute && !envoiActif ? f : `<details class="carte"><summary>${enRoute ? 'Marquer livrée à la main' : 'Remis en main propre'}</summary>${f.replace('class="carte" data-photos', 'data-photos')}</details>`);
  }
  actions.push(carteCourrier(c, config));
  if (ANNULABLE_ATELIER.includes(c.etape)) actions.push(`<details class="carte"><summary>Annuler la commande</summary>${formAction(c, 'annuler', 'Annuler la commande', {
    danger: true, photos: false, titre: 'Annuler',
    avant: `<label class="case"><input type="checkbox" name="rembourser" value="oui" checked> Rembourser intégralement (${euros(c.total)}) par Stripe</label><label class="case"><input type="checkbox" name="confirmer" value="oui" required> Je confirme l’annulation</label>`,
    aide: 'Le client est prévenu par e-mail. Si ses vêtements sont à l’atelier, pensez à les lui renvoyer.' })}</details>`);
  actions.push(`<details class="carte"><summary>Note privée ou correction d’étape</summary>
<form method="post" action="/atelier/action" enctype="multipart/form-data"><input type="hidden" name="c" value="${echap(c.session)}"><input type="hidden" name="action" value="note">
<label>Note privée (jamais montrée au client)<textarea name="message" required></textarea></label><button class="sec">Ajouter la note</button></form>
<form method="post" action="/atelier/action" enctype="multipart/form-data"><input type="hidden" name="c" value="${echap(c.session)}"><input type="hidden" name="action" value="corriger">
<label>Corriger l’étape, sans e-mail (commande ancienne, erreur de clic)<select name="etape">${[...PARCOURS, 'annulee'].map(e => `<option value="${e}"${e === c.etape ? ' selected' : ''}>${echap(ETAPES[e].client)}</option>`).join('')}</select></label><button class="sec">Corriger</button></form></details>`);

  const journal = [...c.journal].reverse().map(e => `<li class="${e.type === 'note' ? 'note' : e.par === 'client' ? 'client' : ''}">
<div class="m">${echap(dateFr(e.date, true))} · ${e.type === 'note' ? 'note privée' : e.type === 'colis' ? 'suivi du colis' : e.par === 'client' ? 'le client' : e.par === 'systeme' ? 'automatique' : echap(e.par || 'atelier')}${e.etape ? ` · <b>${echap(ETAPES[e.etape].client)}</b>` : ''}${e.mail === false ? ' · sans e-mail' : ''}</div>
${e.titre ? `<strong>${echap(e.titre)}</strong>` : ''}${e.texte ? `<div style="white-space:pre-line">${echap(e.texte)}</div>` : ''}
${(e.photos || []).length ? `<div class="photos">${e.photos.map(id => `<a href="${lienPhoto(c.session, id)}" target="_blank"><img src="${lienPhoto(c.session, id)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}</li>`).join('');

  const jEtape = jours(c.depuis);
  return page(c.numero, `<a class="retour" href="/atelier">← Commandes</a>
<div class="titre-fiche"><span class="num">${echap(c.numero)} · ${echap(c.nom || c.email)}</span><h1>${echap(c.objetNom)}${c.quantite > 1 ? ' × ' + c.quantite : ''}</h1>
<div><span class="badge${c.etape === 'annulee' ? ' alerte' : ' nuit'}">${echap(c.etape === 'payee' ? 'Vêtements attendus' : ETAPES[c.etape].client)}</span> <span class="m">${jEtape === 0 ? 'depuis aujourd’hui' : `depuis ${jEtape} jour${jEtape > 1 ? 's' : ''}`}</span></div></div>
${message ? `<p class="${erreur ? 'err' : 'msg'}" role="status">${echap(message)}</p>` : ''}
${c.etape === 'livree' ? `<div class="carte fini"><h2>✓ Travail terminé</h2><p style="margin:0">Livrée le ${echap(dateFr(c.livreeLe || c.depuis))}. Rien d’autre à faire sur cette commande.</p></div>` : ''}
${frise}
<div class="grille"><div class="colonne">
<div class="carte"><h2>Commande</h2><dl>
<dt>Payée le</dt><dd>${echap(dateFr(c.date, true))}</dd>
<dt>Articles</dt><dd>${lignes}</dd>
<dt>Total</dt><dd><b>${euros(c.total)}</b>${c.remboursement ? ` · <span class="badge alerte">remboursé ${euros(c.remboursement.montant)}</span>` : ''}</dd>
<dt>Retour</dt><dd>${c.livraison === 'domicile' ? 'à domicile' : 'en point relais'}</dd>
${c.choix.map(x => `<dt>${echap(x[0])}</dt><dd style="white-space:pre-line">${echap(x[1])}</dd>`).join('')}
${c.expedition ? `<dt>Expédition</dt><dd>${echap((TRANSPORTEURS[c.expedition.transporteur] || [c.expedition.transporteur])[0])} ${echap(c.expedition.numero || '')}${c.expedition.lien ? ` · <a href="${echap(c.expedition.lien)}" target="_blank">suivre</a>` : ''}</dd>` : ''}
</dl></div>
<div class="carte"><h2>Client</h2><dl>
<dt>Nom</dt><dd>${echap(c.nom || '—')}</dd>
<dt>E-mail</dt><dd><a href="mailto:${echap(c.email)}?subject=${encodeURIComponent('Votre commande ' + c.numero)}">${echap(c.email)}</a></dd>
${c.telephone ? `<dt>Téléphone</dt><dd><a href="tel:${echap(c.telephone)}">${echap(c.telephone)}</a></dd>` : ''}
${c.adresse ? `<dt>Adresse</dt><dd>${echap(c.adresse)}</dd>` : ''}
</dl><p class="liens" style="margin:0"><a href="${lienSuivi(c.session)}" target="_blank">Voir sa page de suivi ↗</a><a href="https://dashboard.stripe.com/${c.session.startsWith('cs_test_') ? 'test/' : ''}payments/${echap(c.paiement)}" target="_blank">Paiement dans Stripe ↗</a></p></div>
${c.etiquette || (AVEC_VETEMENTS(c.objet) && c.etape === 'payee') ? carteEtiquette(c, config) : ''}
${carteEnvoi(c, config)}
${config.reglages ? comptes.carteRentabilite(c, config.reglages) : ''}
<div class="carte"><h2>Historique</h2><ul class="journal">${journal}</ul></div>
</div><div class="colonne actions">${!['livree', 'annulee'].includes(c.etape) ? '<h2 class="m" style="font:600 12px/1 Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--or-t);margin:4px 0 -4px">À faire</h2>' : ''}${actions.join('')}</div></div>
<script>
/* Photos réduites dans le navigateur (1600 px, JPEG) avant l'envoi : rapide même en 4G. */
document.querySelectorAll('form[data-photos]').forEach(function(f){
  var champ=f.querySelector('input[type=file]'),apercu=f.querySelector('.apercu');if(!champ)return;
  champ.addEventListener('change',function(){
    f.querySelectorAll('input[name=photo_data]').forEach(function(x){x.remove();});apercu.innerHTML='';
    var lb=champ.parentNode,n=Math.min(champ.files.length,6);if(lb&&lb.lastChild&&lb.lastChild.nodeType===3)lb.lastChild.textContent=n?n+' photo'+(n>1?'s':'')+' · changer':'Ajouter des photos';
    [].slice.call(champ.files,0,6).forEach(function(fi){
      var img=new Image(),u=URL.createObjectURL(fi);
      img.onload=function(){var k=Math.min(1,1600/Math.max(img.width,img.height)),cv=document.createElement('canvas');cv.width=Math.round(img.width*k);cv.height=Math.round(img.height*k);
        cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);var dURL=cv.toDataURL('image/jpeg',.82),h=document.createElement('input');h.type='hidden';h.name='photo_data';h.value=dURL;f.appendChild(h);
        var v=new Image();v.src=dURL;apercu.appendChild(v);URL.revokeObjectURL(u);};
      img.src=u;});
  });
  f.addEventListener('submit',function(){if(f.querySelector('input[name=photo_data]'))champ.disabled=true;});
});
/* Écrire au client : le modèle choisi remplit l'objet et le message (demande avant d'effacer un texte modifié). */
document.querySelectorAll('form[data-courrier]').forEach(function(f){
  var s=f.elements.modele,o=f.elements.objet,t=f.elements.message,a=f.querySelector('.aide-modele'),avant=s.value;
  var z=f.querySelector('.colis'),tr=f.elements.transporteur,li=f.querySelector('.lien-colis'),ef=f.querySelector('.effet');
  var colis=function(){var oui=!!op(s.value).dataset.colis;z.hidden=z.disabled=!oui;li.hidden=f.elements.lien.disabled=tr.value!=='autre';var v=op(s.value).dataset.effet;ef.textContent=v;ef.hidden=!v;};
  var op=function(v){return [].slice.call(s.options).filter(function(x){return x.value===v;})[0];};
  tr.addEventListener('change',colis);colis();
  f.querySelector('button:not([type=button])').addEventListener('click',function(ev){
    if(s.value==='envoye'&&!f.elements.suivi.value.trim()&&!(tr.value==='autre'&&f.elements.lien.value.trim())&&!confirm('Aucun numéro de suivi : envoyer quand même ?'))ev.preventDefault();
  });
  var verif=function(){[o,t].forEach(function(z){var k=z.value.match(/\\[[^\\]\\n]{1,60}\\]/);z.setCustomValidity(k?'À compléter avant l’envoi : '+k[0]:'');});};
  o.addEventListener('input',verif);t.addEventListener('input',verif);verif();
  s.addEventListener('change',function(){
    var x=op(avant),n=op(s.value);
    if((o.value!==x.dataset.objet||t.value!==x.dataset.texte)&&!confirm('Remplacer votre texte par ce modèle ?')){s.value=avant;return;}
    avant=s.value;o.value=n.dataset.objet;t.value=n.dataset.texte;a.textContent=n.dataset.aide;a.hidden=!n.dataset.aide;verif();colis();
  });
});
</script>`, qui);
}

/* ---------- Atelier : actions ---------- */

export async function actionAtelier(env, ctx, stripe, c, champs, photos, qui) {
  const action = champs.action;
  const message = propre(champs.message, 3000);
  const prevenir = champs.prevenir === 'oui';
  // Contrôles avant d'enregistrer les photos : un e-mail incomplet ne laisse rien derrière lui.
  const objet = propre(champs.objet, 120).replace(/\n+/g, ' ');
  if (action === 'courrier') {
    if (!c.email) throw new Error('Cette commande n’a pas d’adresse e-mail.');
    if (!objet || !message) throw new Error('L’objet et le message sont obligatoires.');
    const trou = aCompleter(objet) || aCompleter(message);
    if (trou) throw new Error(`E-mail non envoyé : complétez d’abord ${trou} dans le message.`);
    if (!env.RESEND_API_KEY) throw new Error('E-mail non envoyé : clé Resend absente.');
  }
  const boxtal = etiquette.configuree(env);
  // Modèle choisi, tel que proposé à l'étape actuelle : une page restée ouverte n'envoie pas un message dépassé.
  const modele = action === 'courrier' ? modelesPour(c, boxtal).liste.find(x => x.cle === champs.modele) : null;
  if (action === 'courrier' && !modele) throw new Error(`E-mail non envoyé : la commande est maintenant à l’étape « ${ETAPES[c.etape].client} », ce modèle ne convient plus.`);
  const colis = modele && avecColis(champs.modele) ? lireColis(champs) : null;
  const ids = [];
  for (const ph of photos.slice(0, 6)) { const id = await enregistrerPhoto(env, c.session, ph); if (id) ids.push(id); }
  const entree = { par: qui, texte: message, photos: ids, mail: prevenir };
  let mail = null, retour = '';
  const exiger = (etapes, nom) => { if (!etapes.includes(c.etape)) throw new Error(`Action « ${nom} » impossible à l’étape « ${ETAPES[c.etape].client} ».`); };
  if (action === 'recus') {
    exiger(['payee', 'recus'], 'Vêtements reçus');
    if (c.etape === 'payee') passer(c, 'recus', entree);
    passer(c, 'confection', { par: 'systeme', texte: 'La confection commence.', mail: prevenir });
    mail = 'recus'; retour = 'C’est noté : la commande est en confection' + (prevenir ? ', le client a reçu vos photos.' : '.');
  } else if (action === 'termine') {
    exiger(['confection', 'proposition'], 'Terminé');
    if (!etiquette.configuree(env)) throw new Error('Étiquettes Boxtal non configurées : utilisez « Expédier autrement ».');
    c.termine = new Date().toISOString();
    passer(c, null, { type: 'nouvelles', ...entree, titre: 'Souvenir terminé' });
    await ecrire(env, c);
    if (c.destination) {
      retour = await creerRetour(env, c);
      mail = 'termine';
    } else {
      mail = 'destination';
      retour = `Bravo. Le client n’a pas encore indiqué ${c.livraison === 'domicile' ? 'son adresse' : 'son point relais'} : il vient de recevoir la demande avec vos photos, et l’étiquette se créera seule dès qu’il répond (vous la recevrez par e-mail).`;
      if (!prevenir) retour += ' Attention : « Envoyer l’e-mail » n’était pas coché, il n’est pas prévenu.';
    }
  } else if (action === 'relancer') {
    if (c.destination) throw new Error('Le client a déjà indiqué où recevoir son souvenir.');
    await envoyerMail(env, mailClient(c, c.termine ? 'destination' : 'recus'), `suivi-relance-${c.session}-${c.journal.length}`);
    passer(c, null, { type: 'note', par: qui, texte: 'Client relancé pour son adresse de retour.' });
    retour = 'Demande renvoyée au client.';
  } else if (action === 'retour-relire') {
    if (!c.envoi) throw new Error('Aucune étiquette de retour.');
    await actualiserRetour(env, c, true);
    const t = c.envoi.suivi;
    retour = 'Suivi actualisé : ' + (t ? etiquette.ETATS_RETOUR[t.statut] || t.statut : c.envoi.statut === 'prete' ? 'étiquette prête, colis pas encore déposé' : 'étiquette en préparation') + '.';
  } else if (action === 'retour-annuler') {
    const x = c.envoi;
    if (!x || x.statut === 'annulee') throw new Error('Aucune étiquette de retour à annuler.');
    if (x.suivi && x.suivi.statut !== 'ANNOUNCED') throw new Error('Le colis est déjà déposé : l’étiquette ne peut plus être annulée.');
    await etiquette.annulerEtiquette(env, x.id);
    x.statut = 'annulee';
    await env.AVIS.delete('retour:' + c.session);
    passer(c, null, { type: 'note', par: qui, texte: 'Étiquette de retour annulée chez Boxtal. Le client peut corriger son adresse ; « Terminé » en recrée une.' });
    retour = 'Étiquette de retour annulée (remboursée par Boxtal). Le client peut modifier son adresse depuis sa page.';
  } else if (action === 'proposition') {
    exiger(['recus', 'confection', 'proposition'], 'Validation');
    if (message.length < 10) throw new Error('Écrivez ce que vous proposez (quelques lignes).');
    passer(c, 'proposition', entree); mail = 'proposition'; retour = 'Demande de validation envoyée. Vous serez prévenu de la réponse du client.';
  } else if (action === 'valider') {
    exiger(['proposition'], 'Accord du client');
    passer(c, 'confection', { ...entree, texte: 'Accord du client enregistré par l’atelier.' + (message ? '\n' + message : '') }); mail = 'confection'; retour = 'Commande passée en confection.';
  } else if (action === 'nouvelles') {
    exiger(['recus', 'proposition', 'confection'], 'Nouvelles');
    if (!message && !ids.length) throw new Error('Ajoutez un message ou une photo.');
    passer(c, null, { type: 'nouvelles', ...entree }); mail = 'nouvelles'; retour = 'Nouvelles envoyées.';
  } else if (action === 'courrier') {
    // L'e-mail part d'abord : s'il échoue, rien n'est noté dans l'historique. La clé (contenu + rang) évite le doublon d'un double clic.
    const empreinte = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([objet, message, ids.length, JSON.stringify(colis)].join('\n'))))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
    try {
      await envoyerMail(env, mailCourrier(c, { modele: champs.modele, objet, message, photos: ids, colis, boxtal }), `courrier-${c.session}-${c.journal.length}-${empreinte}`);
    } catch (e) { throw new Error('E-mail non envoyé (' + e.message.slice(0, 120) + ').'); }
    if (colis) c.expedition = { ...(c.expedition || {}), ...colis, date: (c.expedition && c.expedition.date) || new Date().toISOString() };
    if (modele.vers === 'expediee' && !c.expedition) c.expedition = { transporteur: 'autre', numero: '', lien: '', date: new Date().toISOString() };
    const ligneColis = colis && colis.numero ? `\n\nSuivi du colis : ${[nomTransporteur(colis), colis.numero].filter(Boolean).join(' · ')}` : '';
    const note = { par: qui, titre: objet, texte: message + ligneColis, photos: ids, mail: true };
    if (modele.vers === 'confection') {
      // Même parcours que le bouton « Vêtements reçus » : reçus, puis confection.
      passer(c, c.etape === 'payee' ? 'recus' : null, { type: 'courrier', ...note });
      passer(c, 'confection', { par: 'systeme', texte: 'La confection commence.' });
    } else passer(c, modele.vers || null, { ...(modele.vers ? {} : { type: 'courrier' }), ...note });
    retour = `E-mail « ${objet} » envoyé à ${c.email}${colis && colis.numero ? ' avec le suivi ' + colis.numero : ''}.${modele.vers ? ` La commande est passée en « ${ETAPES[modele.vers].client} ».` : ''}`;
  } else if (action === 'expedier') {
    exiger(['confection', 'proposition'], 'Expédiée');
    const tr = TRANSPORTEURS[champs.transporteur] ? champs.transporteur : 'autre';
    const numero = propre(champs.suivi, 60).replace(/\s+/g, '');
    let lien = propre(champs.lien, 400);
    if (lien && !/^https:\/\/[^\s"<>]+$/.test(lien)) throw new Error('Le lien de suivi doit commencer par https://');
    if (!lien && numero) lien = TRANSPORTEURS[tr][1](numero);
    c.expedition = { transporteur: tr, numero, lien, date: new Date().toISOString() };
    passer(c, 'expediee', { ...entree, texte: [`Expédiée${tr !== 'autre' ? ' par ' + TRANSPORTEURS[tr][0] : ''}${numero ? ', suivi ' + numero : ''}.`, message].filter(Boolean).join('\n') });
    mail = 'expediee'; retour = 'Expédition enregistrée.';
  } else if (action === 'livrer') {
    exiger(['confection', 'proposition', 'expediee'], 'Livrée');
    const mainPropre = c.etape !== 'expediee';
    if (mainPropre && c.envoi && c.envoi.statut !== 'annulee') throw new Error('Une étiquette de retour existe : annulez-la d’abord si vous avez remis le souvenir en main propre.');
    const jour = champs.date || comptes.jourParis();
    if (!comptes.dateValide(jour) || jour > comptes.jourParis() || jour < comptes.jourParis(c.date)) throw new Error('La date de livraison doit être comprise entre le paiement et aujourd’hui.');
    passer(c, 'livree', { par: qui, texte: (mainPropre ? 'Souvenir remis en main propre' : 'Livraison confirmée par l’atelier') + (jour === comptes.jourParis() ? '.' : `, le ${dateFr(jour + 'T12:00:00Z')}.`) });
    c.livreeLe = jour === comptes.jourParis() ? c.depuis : jour + 'T12:00:00.000Z';
    retour = 'Commande livrée : travail terminé.';
    if (c.envoi) c.envoi.fini = new Date().toISOString();
  } else if (action === 'annuler') {
    exiger(ANNULABLE_ATELIER, 'Annuler');
    if (champs.confirmer !== 'oui') throw new Error('Cochez la confirmation pour annuler.');
    if (champs.rembourser === 'oui') await rembourser(env, stripe, c);
    passer(c, 'annulee', { ...entree, texte: ['Commande annulée' + (c.remboursement ? `, remboursement de ${euros(c.remboursement.montant)} lancé.` : '.'), message].filter(Boolean).join('\n') });
    mail = 'annulee'; retour = 'Commande annulée' + (c.remboursement ? ' et remboursée.' : '.');
  } else if (action === 'etiquette-annuler') {
    const e = c.etiquette;
    if (!e || e.statut === 'annulee') throw new Error('Aucune étiquette à annuler.');
    if (e.depose) throw new Error('Le colis est déjà déposé : l’étiquette ne peut plus être annulée.');
    await etiquette.annulerEtiquette(env, e.id);
    e.statut = 'annulee';
    await env.AVIS.delete('etiquette:' + c.session);
    passer(c, null, { type: 'note', par: qui, texte: 'Étiquette prépayée annulée chez Boxtal (le client peut en créer une nouvelle).' });
    retour = 'Étiquette annulée. Le client peut en créer une nouvelle depuis sa page.';
  } else if (action === 'etiquette-relire') {
    if (!c.etiquette) throw new Error('Aucune étiquette.');
    await actualiserColis(env, c, true);
    retour = 'Suivi actualisé' + (c.etiquette.suivi ? ' : ' + (etiquette.ETATS_COLIS[c.etiquette.suivi.statut] || c.etiquette.suivi.statut) : ' : pas encore d’information du transporteur') + '.';
  } else if (action === 'note') {
    if (!message) throw new Error('La note est vide.');
    passer(c, null, { type: 'note', par: qui, texte: message }); retour = 'Note ajoutée.';
  } else if (action === 'corriger') {
    if (!ETAPES[champs.etape]) throw new Error('Étape inconnue.');
    passer(c, champs.etape, { par: qui, texte: 'Étape corrigée dans l’atelier (sans e-mail).', mail: false }); retour = 'Étape corrigée.';
  } else throw new Error('Action inconnue.');
  await ecrire(env, c);
  if (mail && prevenir && c.email) {
    const m = mailClient(c, mail, { texte: message, photos: ids });
    await envoyerMail(env, m, `suivi-${mail}-${c.session}-${c.journal.length}`).catch(e => { retour += ' Attention : l’e-mail au client n’est pas parti (' + e.message.slice(0, 80) + ').'; });
    if (!env.RESEND_API_KEY) retour += ' (Aucun e-mail : clé Resend absente.)';
  }
  return retour;
}

/* Ajoute les commandes payées des 90 derniers jours absentes de l'atelier (sans e-mail). */
export async function synchroniser(env, stripe) {
  const debut = Math.floor(Date.now() / 1000) - 90 * 86400;
  let ajoutees = 0, apres = null;
  for (let pageN = 0; pageN < 20; pageN++) {
    const r = await stripe(env, 'GET', `checkout/sessions?limit=100&status=complete&created[gte]=${debut}` + (apres ? '&starting_after=' + apres : ''));
    for (const s of r.data) {
      if (!String(s.client_reference_id || '').startsWith('LS-') || !['paid', 'no_payment_required'].includes(s.payment_status)) continue;
      if (await env.AVIS.get(cle(s.id))) continue;
      s.line_items = await stripe(env, 'GET', `checkout/sessions/${s.id}/line_items?limit=100`).catch(() => null);
      const c = depuisSession(s);
      c.journal[0].texte = 'Commande payée (ajoutée depuis Stripe : vérifiez son étape).';
      await ecrire(env, c);
      ajoutees++;
    }
    if (!r.has_more || !r.data.length) break;
    apres = r.data[r.data.length - 1].id;
  }
  return ajoutees;
}

/* ---------- Atelier : routes ---------- */

function redirection(lieu, cookie) {
  const h = new Headers({ Location: lieu, 'Cache-Control': 'no-store' });
  if (cookie) h.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers: h });
}

async function routeAtelier(req, env, ctx, url, outils) {
  const { pageHtml, stripe } = outils;
  // Formulaires de l'atelier : uniquement depuis l'atelier lui-même. Certains navigateurs envoient
  // « Origin: null » ; on se fie alors à Sec-Fetch-Site, qui dit si la demande vient de la même adresse.
  if (req.method === 'POST') {
    const o = req.headers.get('Origin'), site = req.headers.get('Sec-Fetch-Site');
    const meme = o === url.origin || (!o || o === 'null') && (!site || site === 'same-origin');
    if (!meme) return pageHtml(page('Refusé', '<p class="err">Cette action doit être faite depuis l’atelier. Ouvrez <a href="/atelier">l’atelier</a> et réessayez.</p>'), 403);
  }
  if (url.pathname === '/atelier/connexion' && req.method === 'POST') {
    const f = Object.fromEntries(await req.formData());
    const email = String(f.email || '').trim().toLowerCase();
    const dire = 'Si cette adresse est autorisée, un lien de connexion vient de lui être envoyé (valable 15 minutes). Pensez à regarder les indésirables.';
    if (adressesAtelier(env).includes(email) && !(await env.AVIS.get('connexion-limite:' + email))) {
      const jeton = aleatoire(24);
      await env.AVIS.put('connexion:' + jeton, JSON.stringify({ email }), { expirationTtl: 900 });
      await env.AVIS.put('connexion-limite:' + email, '1', { expirationTtl: 60 });
      const lien = `${url.origin}/atelier/entrer?t=${jeton}`;
      await envoyerMail(env, {
        to: [email], subject: 'Votre lien de connexion à l’atelier · Lignée', tag: 'atelier_connexion',
        html: gabarit('Connexion à l’atelier', 'Lien valable 15 minutes.', surtitre('Atelier Lignée') + titre('Votre lien de connexion') + p('Il est valable 15 minutes et ne sert qu’une fois. Ne le transférez pas.') + bouton(lien, 'Ouvrir l’atelier') + p('<span style="font-size:13px;">Vous n’avez rien demandé&nbsp;? Ignorez cet e-mail.</span>', 0)),
        text: `Votre lien de connexion à l’atelier Lignée (15 minutes, usage unique) :\n${lien}\n\nVous n’avez rien demandé ? Ignorez cet e-mail.`
      }, 'connexion-' + jeton).catch(e => console.error('connexion atelier', e.message));
    }
    return pageHtml(pageConnexion(dire));
  }
  // Le lien de l'e-mail affiche un bouton : un logiciel qui ouvre les liens à l'avance ne consomme pas le jeton.
  if (url.pathname === '/atelier/entrer') {
    const jeton = req.method === 'POST' ? String((Object.fromEntries(await req.formData())).t || '') : url.searchParams.get('t') || '';
    if (!/^[a-f0-9]{48}$/.test(jeton)) return pageHtml(pageConnexion('Lien invalide.', true), 400);
    if (req.method !== 'POST') return pageHtml(page('Connexion', `<div class="connexion-logo"><img src="${SITE}/images/logo-lignee.png" width="900" height="569" alt="Lignée"><p>Atelier</p></div><form method="post" class="carte or"><p style="margin:0">Votre lien est valable. Touchez le bouton pour entrer.</p><input type="hidden" name="t" value="${jeton}"><button>Ouvrir l’atelier</button></form>`));
    const d = await env.AVIS.get('connexion:' + jeton, 'json');
    if (!d) return pageHtml(pageConnexion('Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.', true), 400);
    await env.AVIS.delete('connexion:' + jeton);
    const session = aleatoire(24);
    await env.AVIS.put('atelier:' + session, JSON.stringify({ email: d.email, date: new Date().toISOString() }), { expirationTtl: 30 * 86400 });
    return redirection('/atelier', `${COOKIE}=${session}; Path=/atelier; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}`);
  }
  const moi = await connecte(req, env);
  if (!moi) {
    if (req.method === 'GET' && url.pathname === '/atelier') return pageHtml(pageConnexion());
    return redirection('/atelier');
  }
  const qui = moi.email, direction = estDirection(moi);
  if (url.pathname === '/atelier/sortir' && req.method === 'POST') {
    await env.AVIS.delete('atelier:' + lireCookie(req));
    return redirection('/atelier', `${COOKIE}=; Path=/atelier; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  }
  if (url.pathname === '/atelier/couts' || url.pathname === '/atelier/comptes' || url.pathname.startsWith('/atelier/comptes/')) {
    if (!direction) return pageHtml(page('Réservé', '<p class="err">Les comptes sont réservés à la direction.</p><p><a href="/atelier">← Commandes</a></p>', qui), 403);
    return comptes.route(req, env, url, { qui, stripe, pageHtml, redirection });
  }
  if (url.pathname === '/atelier' && req.method === 'GET') {
    const vue = ONGLETS.some(([k]) => k === url.searchParams.get('vue')) ? url.searchParams.get('vue') : 'encours';
    let mois = null;
    if (direction) {
      const [cmds, depenses, reglages] = await Promise.all([comptes.commandesComptables(env), comptes.listerDepenses(env), comptes.lireReglages(env)]);
      mois = comptes.bilan(cmds.map(r => comptes.compteCommande(r, reglages)), depenses, comptes.jourParis().slice(0, 7));
    }
    return pageHtml(pageListe(await lister(env), vue, qui, url.searchParams.get('ok') || '', { mois, active: etiquette.configuree(env), manque: etiquette.manque(env), test: env.BOXTAL_SANDBOX === '1' }));
  }
  if (url.pathname === '/atelier/synchro' && req.method === 'POST') {
    const n = await synchroniser(env, stripe);
    return redirection('/atelier?ok=' + encodeURIComponent(n ? `${n} commande${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''} depuis Stripe : vérifiez leur étape.` : 'Aucune commande manquante.'));
  }
  if (url.pathname === '/atelier/boxtal' && req.method === 'POST') {
    if (!etiquette.configuree(env)) return redirection('/atelier?ok=' + encodeURIComponent('Étiquettes prépayées non configurées : il manque ' + etiquette.manque(env).join(', ') + '.'));
    let etape = '';
    try {
      etape = 'recherche du point de réception';
      const pt = await etiquette.pointReception(env, true);
      etape = 'catégorie du contenu';
      const cat = await etiquette.categorie(env, true);
      return redirection('/atelier?ok=' + encodeURIComponent(`Boxtal répond. Point de réception : ${pt.nom}, ${pt.adresse} (code ${pt.code}). Catégorie du contenu : ${cat}.${env.BOXTAL_SANDBOX === '1' ? ' Environnement de TEST.' : ''}`));
    } catch (e) {
      return redirection('/atelier?ok=' + encodeURIComponent(`Échec du test Boxtal (${etape}) : ${e.message}`));
    }
  }
  if (url.pathname === '/atelier/retour' && req.method === 'GET') {
    const id = url.searchParams.get('c') || '';
    if (!ID_SESSION.test(id)) return new Response('Introuvable', { status: 404 });
    let r = await env.AVIS.getWithMetadata('retour:' + id, 'arrayBuffer');
    if (!r.value) {
      const c = await lire(env, id);
      if (c && c.envoi && c.envoi.statut === 'attente') { await preparerRetour(env, c).catch(() => {}); r = await env.AVIS.getWithMetadata('retour:' + id, 'arrayBuffer'); }
    }
    if (!r.value) return new Response('Étiquette pas encore prête : réessayez dans un instant.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const c = await lire(env, id);
    return new Response(r.value, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="Retour-Lignee-${(c && c.numero) || 'commande'}.pdf"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });
  }
  if (url.pathname === '/atelier/commande' && req.method === 'GET') {
    const c = await lire(env, url.searchParams.get('c'));
    if (c && c.envoi && etiquette.configuree(env)) await actualiserRetour(env, c).catch(e => console.error('retour', c.numero, e.message));
    if (c && direction) await comptes.completerMontants(env, stripe, c).catch(e => console.error('montants', c.numero, e.message));
    if (!c) return pageHtml(page('Introuvable', '<p class="err">Commande introuvable.</p><p><a href="/atelier">← Toutes les commandes</a></p>', qui), 404);
    return pageHtml(pageCommande(c, qui, url.searchParams.get('ok') || url.searchParams.get('err') || '', !!url.searchParams.get('err'), { active: etiquette.configuree(env), manque: etiquette.manque(env), reglages: direction ? await comptes.lireReglages(env) : null }));
  }
  if (url.pathname === '/atelier/action' && req.method === 'POST') {
    const form = await req.formData();
    const champs = {};
    for (const [k, v] of form.entries()) if (typeof v === 'string' && k !== 'photo_data') champs[k] = v;
    const photos = [...form.getAll('photo_data'), ...form.getAll('photo').filter(v => typeof v !== 'string')];
    const c = await lire(env, champs.c);
    if (!c) return redirection('/atelier');
    const retour = `/atelier/commande?c=${encodeURIComponent(c.session)}`;
    try {
      return redirection(retour + '&ok=' + encodeURIComponent(await actionAtelier(env, ctx, stripe, c, champs, photos, qui)));
    } catch (e) {
      return redirection(retour + '&err=' + encodeURIComponent(e.message));
    }
  }
  return null;
}

export async function route(req, env, ctx, url, outils) {
  if (url.pathname === '/suivi' || url.pathname.startsWith('/suivi/')) {
    if (!env.AVIS) return outils.reponse({ erreur: 'Suivi indisponible' }, 503, outils.origine);
    return routeSuivi(req, env, ctx, url, outils);
  }
  if (url.pathname === '/atelier' || url.pathname.startsWith('/atelier/')) {
    if (!env.AVIS) return outils.pageHtml('<p>Atelier indisponible.</p>', 503);
    return routeAtelier(req, env, ctx, url, outils);
  }
  return null;
}
