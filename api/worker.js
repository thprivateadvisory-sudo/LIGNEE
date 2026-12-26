/* Lignée · serveur de paiement (Cloudflare Worker).
   Rôle unique : préparer un paiement Stripe pour un souvenir et en donner l'état.
   Le paiement lui-même (carte, Apple Pay, Google Pay) s'affiche dans commande.html.

   Après paiement : e-mail « Merci pour votre commande » au client (api/mail.js), déclenché par le
   webhook Stripe (/stripe) et, en secours, par la page merci.html. Jamais deux fois (clé d'idempotence).

   Avis clients vérifiés (api/avis.js) : GET /avis (avis publiés), GET /avis/commande, POST /avis,
   page privée /avis/gerer, et chaque jour (cron) l'invitation à donner son avis.

   Suivi des commandes et atelier (api/commandes.js) : chaque commande payée est enregistrée et suit ses étapes
   (vêtements reçus, proposition validée par le client, confection, expédition, livraison) ; e-mail au client à
   chaque étape, page client suivi.html (GET /suivi), atelier privé de Lignée sur /atelier.
   Comptes de l'atelier (api/comptes.js) : chiffre d'affaires, dépenses et bénéfice sur /atelier/comptes ; relevé Stripe chaque matin.

   Espace du groupe (api/espace.js) : GET /espace/ventes (paiements encaissés) et GET /espace/paniers (tous les passages en caisse, clients Stripe), GET /espace/atelier (commandes en cours), réservés à l'Espace Financière Rose (secret ESPACE_TOKEN),
   pour tenir à jour le chiffre d'affaires de Lignée et de Foyo dans son tableau de bord.

   Secrets attendus : STRIPE_SECRET_KEY, RESEND_API_KEY, ESPACE_TOKEN (jamais dans le code, voir .github/workflows/api.yml).
   Stockage des avis : Cloudflare KV, liaison AVIS (wrangler.toml).
   Les prix sont fixés ICI, côté serveur : le navigateur ne peut pas les modifier. */

import { commande, envoyer } from './mail.js';
import * as avis from './avis.js';
import * as commandes from './commandes.js';
import { releverStripe } from './comptes.js';
import { configuree as etiquetteConfiguree } from './etiquette.js';
import * as espace from './espace.js';

const SITE = 'https://maison-lignee.fr';
const ORIGINES = [SITE, 'https://www.maison-lignee.fr'];
const VERSION_STRIPE = '2026-10-28.endive'; // même série que js.stripe.com/endive/stripe.js

// Prix TTC en centimes, identiques aux pages du site (doudou, coussin, cadre, boite, bijou, plaque).
// premier : 1re pièce ; suivant : pièces suivantes de la même commande.
// options : choix proposés sur la page, avec leur supplément par pièce.
// Retour à domicile : +5 € par commande (point relais inclus).
const PRODUITS = {
  // Modèles du carnet « Choisir son doudou » : même prix pour tous (le modèle n'est pas facturé à part).
  doudou:  { nom: 'Doudou souvenir', premier: 9900, suivant: 7900,
             options: { modele: { ours: ['L’Ours', 0], lapin: ['Le Lapin', 0], chat: ['Le Chat', 0], plat: ['Le Doudou plat', 0], coeur: ['Le Cœur', 0], idee: ['Votre idée', 0] },
                        taille: { petit: ['petit, environ 25 cm', 0], grand: ['grand, environ 35 cm', 1000] } } },
  coussin: { nom: 'Coussin souvenir', premier: 6900, suivant: 5500,
             options: { taille: { petit: ['40 × 40 cm', 0], grand: ['50 × 50 cm', 1000] } } },
  cadre:   { nom: 'Cadre tissu et photo', premier: 6900, suivant: 6900, options: {} },
  boite:   { nom: 'Boîte à souvenirs en bois', premier: 14900, suivant: 14900, options: {} },
  bijou:   { nom: 'Bijou empreinte ou écriture', premier: 12900, suivant: 12900,
             options: { forme: { pendentif: ['pendentif', 0], bague: ['bague', 0], bracelet: ['bracelet', 0] },
                        trace: { empreinte: ['empreinte digitale', 0], ecriture: ['écriture manuscrite', 0] } } },
  plaque:  { nom: 'Plaque souvenir gravée', premier: 8900, suivant: 8900, options: {} }
};
const RETOUR_DOMICILE = 500;
const QUANTITE_MAX = 20;

// Options choisies, validées : chaque option prend la valeur envoyée si elle existe, sinon la première.
export function choix(p, demande) {
  const res = {};
  for (const [cle, valeurs] of Object.entries(p.options)) {
    // Le modèle n'a pas de valeur par défaut : non choisi, il est décidé avec le client.
    if (cle === 'modele' && !(demande && Object.prototype.hasOwnProperty.call(valeurs, demande[cle]))) continue;
    const v = demande && Object.prototype.hasOwnProperty.call(valeurs, demande[cle]) ? demande[cle] : Object.keys(valeurs)[0];
    res[cle] = { valeur: v, libelle: valeurs[v][0], plus: valeurs[v][1] };
  }
  return res;
}

function entetes(origine) {
  const ok = ORIGINES.includes(origine) || /^http:\/\/localhost(:\d+)?$/.test(origine || '');
  return {
    'Access-Control-Allow-Origin': ok ? origine : SITE,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8'
  };
}
function reponse(corps, statut, origine, cache) {
  const h = entetes(origine);
  h['Cache-Control'] = cache || 'no-store';
  return new Response(JSON.stringify(corps), { status: statut, headers: h });
}
const origineAdmise = o => !o || ORIGINES.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
function pageHtml(html, statut = 200) {
  return new Response(html, { status: statut, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' } });
}

/* ---------- Avis clients ---------- */

async function routeAvis(req, env, ctx, url, origine) {
  if (!env.AVIS) return reponse({ erreur: 'Avis indisponibles' }, 503, origine);

  // Avis publiés et moyennes (public, mis en cache 2 minutes).
  if (url.pathname === '/avis' && req.method === 'GET') {
    const s = (await env.AVIS.get('public', 'json')) || avis.synthese([]);
    return reponse(s, 200, origine, 'public, max-age=120');
  }

  // Le lien personnel est-il valable ? Renvoie le souvenir commandé et le nom proposé.
  if (url.pathname === '/avis/commande' && req.method === 'GET') {
    const c = await avis.lireCommande(stripe, env, url.searchParams.get('c'));
    const existant = await env.AVIS.get('avis:' + c.numero, 'json');
    return reponse({
      objet: c.objet, objetNom: c.objetNom, prenom: avis.nomAffiche(c.nom).split(' ')[0] || '', auteur: avis.nomAffiche(c.nom),
      deja: !!(existant && existant.statut === 'publie'), avis: existant && existant.statut === 'publie' ? avis.versPublic(existant) : null
    }, 200, origine);
  }

  // Dépôt d'un avis.
  if (url.pathname === '/avis' && req.method === 'POST') {
    if (!origineAdmise(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
    const d = await req.json().catch(() => ({}));
    const saisie = avis.verifierSaisie(d);
    const c = await avis.lireCommande(stripe, env, d.c);
    const cle = 'avis:' + c.numero;
    const existant = await env.AVIS.get(cle, 'json');
    if (existant && existant.statut === 'publie') return reponse({ erreur: 'Vous avez déjà donné votre avis pour cette commande. Merci !', deja: true }, 409, origine);
    const a = {
      ...saisie, ref: (existant && existant.ref) || crypto.randomUUID().slice(0, 8), numero: c.numero, session: c.session,
      objet: c.objet, objetNom: c.objetNom, nom: c.nom, email: c.email, dateCommande: c.date, date: new Date().toISOString(),
      statut: 'publie', motif: null, reponse: null, jeton: (existant && existant.jeton) || crypto.randomUUID().replace(/-/g, '')
    };
    await env.AVIS.put(cle, JSON.stringify(a));
    await avis.republier(env);
    const notif = avis.envoyerMail(env, avis.mailNouvelAvis(a), 'nouvel-avis-' + a.ref + '-' + a.date).catch(e => console.error('notification avis', e.message));
    if (ctx && ctx.waitUntil) ctx.waitUntil(notif); else await notif;
    return reponse({ ok: true, avis: avis.versPublic(a) }, 200, origine);
  }

  // Page privée de Lignée : répondre, masquer, republier.
  if (url.pathname === '/avis/gerer') {
    const champs = req.method === 'POST' ? Object.fromEntries(await req.formData()) : Object.fromEntries(url.searchParams);
    const a = /^LS-[A-Za-z0-9-]{1,30}$/.test(champs.n || '') ? await env.AVIS.get('avis:' + champs.n, 'json') : null;
    if (!a || !champs.t || champs.t !== a.jeton) return pageHtml('<!DOCTYPE html><meta charset="utf-8"><p style="font-family:sans-serif;padding:2rem">Lien invalide ou expiré.</p>', 404);
    if (req.method !== 'POST') return pageHtml(avis.pageGestion(a));
    let message = '';
    if (champs.action === 'repondre') {
      const t = String(champs.reponse || '').replace(/\r/g, '').trim().slice(0, 1500);
      a.reponse = t ? { texte: t, date: new Date().toISOString() } : null;
      message = t ? 'Réponse publiée sous l’avis.' : 'Réponse retirée.';
    } else if (champs.action === 'masquer' && avis.MOTIFS[champs.motif]) {
      a.statut = 'masque'; a.motif = champs.motif;
      message = 'Avis masqué. Le client est prévenu du motif par e-mail.';
      if (a.email && champs.motif !== 'auteur') await avis.envoyerMail(env, avis.mailAvisMasque(a), 'avis-masque-' + a.ref + '-' + a.date).catch(e => console.error('avis masqué', e.message));
    } else if (champs.action === 'publier') {
      a.statut = 'publie'; a.motif = null;
      message = 'Avis de nouveau publié.';
    }
    await env.AVIS.put('avis:' + a.numero, JSON.stringify(a));
    await avis.republier(env);
    return pageHtml(avis.pageGestion(a, message + ' (visible sur le site d’ici deux minutes)'));
  }
  return null;
}

/* Chaque jour : invitation à donner son avis, DELAI_INVITATION_JOURS jours après le paiement.
   Fenêtre de 3 jours pour rattraper un jour manqué ; la clé invitation:<numéro> empêche tout second envoi. */
export async function inviter(env) {
  if (!env.AVIS || !env.STRIPE_SECRET_KEY) return { envoyees: 0 };
  const jour = 86400, maintenant = Math.floor(Date.now() / 1000);
  const fin = maintenant - avis.DELAI_INVITATION_JOURS * jour, debut = fin - 3 * jour;
  let envoyees = 0, apres = null;
  for (let page = 0; page < 20; page++) {
    const q = `checkout/sessions?limit=100&status=complete&created[gte]=${debut}&created[lt]=${fin}` + (apres ? '&starting_after=' + apres : '');
    const r = await stripe(env, 'GET', q);
    for (const s of r.data) {
      const numero = String(s.client_reference_id || '');
      if (!numero.startsWith('LS-') || !['paid', 'no_payment_required'].includes(s.payment_status)) continue;
      const email = (s.customer_details && s.customer_details.email) || s.customer_email;
      if (!email) continue;
      if (await env.AVIS.get('invitation:' + numero) || await env.AVIS.get('avis:' + numero)) continue;
      // Commande suivie dans l'atelier : l'invitation part après la livraison (second passage ci-dessous).
      if (await env.AVIS.get(commandes.cle(s.id))) continue;
      const objet = (s.metadata && s.metadata.objet) || '';
      const c = { session: s.id, numero, objetNom: avis.NOMS[objet] || 'Souvenir', nom: (s.customer_details && s.customer_details.name) || '', email };
      try {
        await avis.envoyerMail(env, avis.mailInvitation(c), 'invitation-avis-' + s.id);
        await env.AVIS.put('invitation:' + numero, new Date().toISOString());
        envoyees++;
      } catch (e) { console.error('invitation', numero, e.message); }
    }
    if (!r.has_more || !r.data.length) break;
    apres = r.data[r.data.length - 1].id;
  }
  // Commandes suivies : invitation APRES_LIVRAISON jours après la livraison confirmée,
  // ou APRES_EXPEDITION jours après l'expédition si personne ne l'a confirmée.
  const APRES_LIVRAISON = 4, APRES_EXPEDITION = 10;
  for (const r of await commandes.lister(env)) {
    const age = (Date.now() - new Date(r.m || r.d).getTime()) / 86400000;
    const ageExp = r.x ? (Date.now() - new Date(r.x).getTime()) / 86400000 : 0;
    if (!((r.e === 'livree' && age >= APRES_LIVRAISON) || (r.e === 'expediee' && ageExp >= APRES_EXPEDITION))) continue;
    if (await env.AVIS.get('invitation:' + r.n) || await env.AVIS.get('avis:' + r.n)) continue;
    const c = await commandes.lire(env, r.session);
    if (!c || !c.email) continue;
    try {
      await avis.envoyerMail(env, avis.mailInvitation({ session: c.session, numero: c.numero, objetNom: c.objetNom, nom: c.nom, email: c.email }), 'invitation-avis-' + c.session);
      await env.AVIS.put('invitation:' + c.numero, new Date().toISOString());
      envoyees++;
    } catch (e) { console.error('invitation', c.numero, e.message); }
  }
  return { envoyees };
}
// Encodage des paramètres Stripe (objets et tableaux imbriqués).
export function encoder(obj, prefixe, sortie = []) {
  for (const cle of Object.keys(obj)) {
    const v = obj[cle];
    if (v === undefined || v === null || v === '') continue;
    const nom = prefixe ? `${prefixe}[${cle}]` : cle;
    if (typeof v === 'object') encoder(v, nom, sortie);
    else sortie.push(encodeURIComponent(nom) + '=' + encodeURIComponent(String(v)));
  }
  return sortie;
}
async function stripe(env, methode, chemin, params, idempotence) {
  const r = await fetch('https://api.stripe.com/v1/' + chemin, {
    method: methode,
    headers: {
      'Authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
      'Stripe-Version': VERSION_STRIPE,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(idempotence ? { 'Idempotency-Key': idempotence } : {})
    },
    body: params ? encoder(params).join('&') : undefined
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Erreur Stripe');
  return j;
}
const court = (s, n) => String(s || '').trim().slice(0, n);

/* Personnalisation saisie par le client (tout est facultatif, confirmé avec lui avant la coupe).
   Gardée dans la commande Stripe (métadonnées, 500 caractères max par champ). */
export const PERSO = {
  idee: 'Son idée',
  corps: 'Vêtement pour le corps',
  details: 'Vêtement pour les détails',
  broderie: 'Prénom ou date brodés',
  garder: 'Ce qu’il veut garder, précisions'
};
// Broderie (prénom, dates) : seulement sur Le Cœur et Votre idée.
export const BRODERIE = ['coeur', 'idee'];
export function perso(d, modele) {
  const res = {};
  for (const cle of Object.keys(PERSO)) {
    const v = String((d && d[cle]) || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 450);
    if (v && !(cle === 'broderie' && !BRODERIE.includes(modele))) res['perso_' + cle] = v;
  }
  return res;
}

export function parametresSession(d) {
  const p = PRODUITS[d.p];
  if (!p) throw new Error('Objet inconnu');
  const q = Math.floor(Number(d.q));
  if (!(q >= 1 && q <= QUANTITE_MAX)) throw new Error('Quantité invalide');
  // E-mail facultatif : Apple Pay / Google Pay le fournissent, la carte le transmet au paiement.
  const email = court(d.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail invalide');
  const ch = choix(p, d.options || { taille: d.taille });
  const plus = Object.values(ch).reduce((t, o) => t + o.plus, 0);
  const livraison = d.livraison === 'domicile' ? 'domicile' : 'relais';
  const libelles = Object.values(ch).map(o => o.libelle);
  const nom = p.nom + (libelles.length ? ` (${libelles.join(', ')})` : '');
  const ligne = (name, amount, quantity) => ({ price_data: { currency: 'eur', unit_amount: amount, product_data: { name } }, quantity });
  const lignes = p.premier === p.suivant
    ? [ligne(nom, p.premier + plus, q)]
    : [ligne(nom, p.premier + plus, 1)];
  if (p.premier !== p.suivant && q > 1) lignes.push(ligne(`${nom}, pièce${q > 2 ? 's' : ''} suivante${q > 2 ? 's' : ''}`, p.suivant + plus, q - 1));
  if (livraison === 'domicile') lignes.push(ligne('Retour à domicile', RETOUR_DOMICILE, 1));
  const numero = court(d.numero, 40);
  const meta = { numero, objet: d.p, quantite: String(q), livraison, options: court(libelles.join(', '), 200), ...perso(d.perso, ch.modele && ch.modele.valeur) };
  for (const [cle, o] of Object.entries(ch)) meta[cle] = o.valeur;
  return {
    mode: 'payment',
    ui_mode: 'elements',
    locale: 'fr',
    line_items: lignes,
    customer_email: email || undefined,
    client_reference_id: numero,
    return_url: SITE + '/merci.html?session_id={CHECKOUT_SESSION_ID}',
    metadata: meta,
    payment_intent_data: { description: `${p.nom} × ${q} · ${numero}`, statement_descriptor_suffix: 'LIGNEE', metadata: meta },
    invoice_creation: { enabled: true, invoice_data: { description: 'Lignée · Souvenirs faits main', footer: 'Lignée · maison-lignee.fr · contact@maison-lignee.fr', metadata: { numero } } }
  };
}

/* Facture Stripe de la commande (créée automatiquement au paiement : invoice_creation).
   Renvoie son numéro, son lien en ligne et le PDF (base64) à joindre à l'e-mail.
   La facture peut arriver quelques secondes après le paiement : on la redemande jusqu'à 3 fois. */
export async function facture(env, s) {
  let id = s.invoice;
  for (let i = 0; !id && i < 3; i++) {
    await new Promise(r => setTimeout(r, 2000));
    id = (await stripe(env, 'GET', 'checkout/sessions/' + s.id)).invoice;
  }
  if (!id) return {};
  let f = await stripe(env, 'GET', 'invoices/' + (typeof id === 'string' ? id : id.id));
  for (let i = 0; !f.invoice_pdf && i < 3; i++) {
    await new Promise(r => setTimeout(r, 2000));
    f = await stripe(env, 'GET', 'invoices/' + f.id);
  }
  const res = { numero: f.number || '', lien: f.hosted_invoice_url || '' };
  if (f.invoice_pdf) {
    try {
      const r = await fetch(f.invoice_pdf);
      const b = new Uint8Array(await r.arrayBuffer());
      if (r.ok && b.length > 500 && b.length < 5e6) {
        let bin = '';
        for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
        res.pdf = btoa(bin);
      }
    } catch (e) { console.error('facture pdf', f.id, e.message); }
  }
  return res;
}

/* E-mail de confirmation d'une commande Lignée payée. Relit toujours la session chez Stripe :
   un appel extérieur ne peut donc rien envoyer pour une commande qui n'existe pas ou n'est pas payée. */
export async function confirmer(env, id) {
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id || '')) return 'identifiant invalide';
  const s = await stripe(env, 'GET', 'checkout/sessions/' + id + '?expand[]=line_items');
  if (!String(s.client_reference_id || '').startsWith('LS-')) return 'pas une commande Lignée';
  if (s.status !== 'complete' || !['paid', 'no_payment_required'].includes(s.payment_status)) return 'non payée';
  // Fiche de suivi (atelier et page client), puis alerte « Nouvelle commande » à l'atelier, une seule fois.
  if (env.AVIS) {
    try {
      const r = await commandes.creer(env, s);
      if (r.nouvelle) await avis.envoyerMail(env, commandes.mailAtelier(env, r.commande, 'nouvelle'), 'atelier-nouvelle-' + s.id).catch(e => console.error('alerte atelier', s.id, e.message));
    } catch (e) { console.error('suivi', s.id, e.message); }
  }
  if (!env.RESEND_API_KEY) return 'RESEND_API_KEY absente';
  const c = commande(s);
  c.etiquette = etiquetteConfiguree(env) && ['doudou', 'coussin', 'cadre'].includes(c.objet);
  if (!c.email) return 'sans e-mail';
  // Sans facture (retard ou erreur Stripe), l'e-mail part quand même.
  c.facture = await facture(env, s).catch(e => { console.error('facture', s.id, e.message); return {}; });
  await envoyer(env, c, 'confirmation-' + s.id);
  return 'envoyé' + (c.facture.pdf ? ' avec facture' : ' sans facture');
}

export default {
  // Chaque heure : étiquettes prépayées et colis en route ; à 8 h UTC, relevé Stripe et invitations à donner son avis.
  async scheduled(event, env, ctx) {
    const matin = new Date(event.scheduledTime || Date.now()).getUTCHours() === 8;
    // L'un après l'autre : les deux tâches modifient les fiches de commande.
    ctx.waitUntil((async () => {
      await commandes.tacheHoraire(env).then(n => n && console.log('colis relevés', n)).catch(e => console.error('colis', e.message));
      // Vrais frais Stripe : commandes récentes chaque heure, six mois en arrière chaque matin (remboursements).
      if (env.AVIS && env.STRIPE_SECRET_KEY) await releverStripe(env, stripe, matin ? 180 : 30).then(n => console.log('relevé Stripe', n)).catch(e => console.error('relevé Stripe', e.message));
    })());
    if (matin)
      ctx.waitUntil(inviter(env).then(r => console.log('invitations avis', r.envoyees)).catch(e => console.error('invitations avis', e.message)));
  },
  async fetch(req, env, ctx) {
    const origine = req.headers.get('Origin') || '';
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes(origine) });
    try {
      if (url.pathname.startsWith('/espace/')) {
        const r = await espace.route(req, env, url, stripe);
        if (r) return r;
      }
      if (url.pathname === '/avis' || url.pathname.startsWith('/avis/')) {
        const r = await routeAvis(req, env, ctx, url, origine);
        if (r) return r;
      }
      if (url.pathname === '/suivi' || url.pathname.startsWith('/suivi/') || url.pathname === '/atelier' || url.pathname.startsWith('/atelier/')) {
        const r = await commandes.route(req, env, ctx, url, { stripe, reponse, pageHtml, origine, origineAdmise });
        if (r) return r;
      }
      if (url.pathname === '/session' && req.method === 'POST') {
        if (origine && !ORIGINES.includes(origine) && !/^http:\/\/localhost(:\d+)?$/.test(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
        const d = await req.json();
        const s = await stripe(env, 'POST', 'checkout/sessions', parametresSession(d));
        return reponse({ clientSecret: s.client_secret }, 200, origine);
      }
      // Personnalisation saisie après la préparation du paiement : ajoutée à la commande encore ouverte.
      if (url.pathname === '/session/perso' && req.method === 'POST') {
        if (!origineAdmise(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
        const d = await req.json().catch(() => ({}));
        if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(d.id || '')) return reponse({ erreur: 'Identifiant invalide' }, 400, origine);
        const s = await stripe(env, 'GET', 'checkout/sessions/' + d.id);
        if (!String(s.client_reference_id || '').startsWith('LS-') || s.status !== 'open') return reponse({ erreur: 'Commande close' }, 409, origine);
        const nouveau = perso(d.perso, s.metadata && s.metadata.modele), meta = {};
        for (const cle of Object.keys(PERSO)) meta['perso_' + cle] = nouveau['perso_' + cle] || '';
        // Stripe efface une clé envoyée vide : encoder() saute les '' ; on les envoie donc explicitement.
        const corps = Object.entries(meta).map(([k, v]) => encodeURIComponent(`metadata[${k}]`) + '=' + encodeURIComponent(v)).join('&');
        const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + d.id, { method: 'POST', headers: { 'Authorization': 'Bearer ' + env.STRIPE_SECRET_KEY, 'Stripe-Version': VERSION_STRIPE, 'Content-Type': 'application/x-www-form-urlencoded' }, body: corps });
        if (!r.ok) return reponse({ erreur: 'Stripe ' + r.status }, 502, origine);
        return reponse({ ok: true }, 200, origine);
      }
      // Webhook Stripe : checkout.session.completed (et paiement différé réussi).
      if (url.pathname === '/stripe' && req.method === 'POST') {
        const ev = await req.json().catch(() => ({}));
        const types = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'];
        const id = ev && ev.data && ev.data.object && ev.data.object.id;
        if (!types.includes(ev.type) || !id) return reponse({ recu: true }, 200, origine);
        try {
          return reponse({ recu: true, mail: await confirmer(env, id) }, 200, origine);
        } catch (e) {
          console.error('confirmation', id, e.message);
          return reponse({ erreur: e.message }, 500, origine); // Stripe réessaiera
        }
      }
      if (url.pathname === '/session' && req.method === 'GET') {
        const id = url.searchParams.get('id') || '';
        if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return reponse({ erreur: 'Identifiant invalide' }, 400, origine);
        const s = await stripe(env, 'GET', 'checkout/sessions/' + id);
        // Secours si le webhook n'est pas passé : envoi le jour même du paiement uniquement.
        if (s.status === 'complete' && Date.now() / 1000 - s.created < 86400 && ctx && ctx.waitUntil)
          ctx.waitUntil(confirmer(env, id).catch(e => console.error('confirmation', id, e.message)));
        return reponse({
          statut: s.status, paiement: s.payment_status, total: s.amount_total,
          email: s.customer_details && s.customer_details.email,
          nom: s.customer_details && s.customer_details.name,
          numero: s.client_reference_id,
          objet: s.metadata && s.metadata.objet, quantite: s.metadata && s.metadata.quantite,
          options: s.metadata && s.metadata.options, livraison: s.metadata && s.metadata.livraison,
          perso: Object.fromEntries(Object.entries(s.metadata || {}).filter(([k]) => k.startsWith('perso_')).map(([k, v]) => [PERSO[k.slice(6)] || k, v]))
        }, 200, origine);
      }
      return reponse({ erreur: 'Introuvable' }, 404, origine);
    } catch (e) {
      return reponse({ erreur: e.message }, 400, origine);
    }
  }
};
