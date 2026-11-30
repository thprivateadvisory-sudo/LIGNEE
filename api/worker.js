/* Lignée · serveur de paiement (Cloudflare Worker).
   Rôle unique : préparer un paiement Stripe pour un souvenir et en donner l'état.
   Le paiement lui-même (carte, Apple Pay, Google Pay) s'affiche dans commande.html.

   Secret attendu : STRIPE_SECRET_KEY (jamais dans le code, voir .github/workflows/api.yml).
   Les prix sont fixés ICI, côté serveur : le navigateur ne peut pas les modifier.

   Étiquette prépayée (facultative, +6 €) : le client paie, puis indique sur merci.html l'adresse
   d'où il envoie les vêtements ; le serveur commande l'étiquette Mondial Relay chez Boxtal
   (destination : le point relais de Lignée à Lunéville) et lui donne le PDF à imprimer.
   Secrets en plus : BOXTAL_CLE_ACCES, BOXTAL_CLE_SECRETE, LIGNEE_RECEPTION
   (« Prénom | Nom | téléphone | rue | code postal | ville | code du point relais »).
   Tant qu'ils manquent, l'option n'apparaît pas sur le site. */

const SITE = 'https://maison-lignee.fr';
const ORIGINES = [SITE, 'https://www.maison-lignee.fr'];
const VERSION_STRIPE = '2026-10-28.endive'; // même série que js.stripe.com/endive/stripe.js

// Prix TTC en centimes, identiques aux pages du site (doudou, coussin, cadre, boite, bijou, plaque).
// premier : 1re pièce ; suivant : pièces suivantes de la même commande.
// options : choix proposés sur la page, avec leur supplément par pièce.
// Retour à domicile : +5 € par commande (point relais inclus).
const PRODUITS = {
  doudou:  { nom: 'Doudou souvenir', premier: 9900, suivant: 7900,
             options: { taille: { petit: ['petit, environ 25 cm', 0], grand: ['grand, environ 35 cm', 1000] } } },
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
const ETIQUETTE = 600; // étiquette prépayée pour l'envoi des vêtements, par commande

// Boxtal (API v3) : Mondial Relay, dépôt dans n'importe quel point relais, livraison au point relais de Lignée.
const BOXTAL = 'https://api.boxtal.com';
const OFFRE = 'MONR-CpourToi';
const COLIS = { poids: 3, longueur: 40, largeur: 30, hauteur: 15, valeur: 20 }; // kg, cm, € : jusqu'à 3 kg de vêtements

// Options choisies, validées : chaque option prend la valeur envoyée si elle existe, sinon la première.
export function choix(p, demande) {
  const res = {};
  for (const [cle, valeurs] of Object.entries(p.options)) {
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
function reponse(corps, statut, origine) {
  return new Response(JSON.stringify(corps), { status: statut, headers: entetes(origine) });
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
async function stripe(env, methode, chemin, params) {
  const get = methode === 'GET';
  if (get && params) { chemin += (chemin.includes('?') ? '&' : '?') + encoder(params).join('&'); params = undefined; }
  const r = await fetch('https://api.stripe.com/v1/' + chemin, {
    method: methode,
    headers: {
      'Authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
      'Stripe-Version': VERSION_STRIPE,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params ? encoder(params).join('&') : undefined
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Erreur Stripe');
  return j;
}
const court = (s, n) => String(s || '').trim().slice(0, n);

// Lien personnel vers l'étiquette (dans la facture envoyée par e-mail) : numéro + jeton signé.
async function jeton(env, numero) {
  const cle = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.STRIPE_SECRET_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cle, new TextEncoder().encode('etiquette:' + numero)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
}
export const lienEtiquette = (numero, t) => `${SITE}/merci.html?n=${encodeURIComponent(numero)}&t=${t}`;
export const etiquetteDispo = env => !!(env && env.BOXTAL_CLE_ACCES && env.BOXTAL_CLE_SECRETE && reception(env));

// Coordonnées de réception de Lignée (secret LIGNEE_RECEPTION).
export function reception(env) {
  const c = String((env && env.LIGNEE_RECEPTION) || '').split('|').map(x => x.trim());
  if (c.length < 7 || c.some(x => !x)) return null;
  const [prenom, nom, tel, rue, cp, ville, relais] = c;
  return { prenom, nom, tel: telephone(tel), rue, cp, ville, relais };
}

// Téléphone au format international attendu par le transporteur (+33…).
export function telephone(t) {
  let n = String(t || '').replace(/[^\d+]/g, '');
  if (/^0\d{9}$/.test(n)) n = '+33' + n.slice(1);
  else if (/^0033\d{9}$/.test(n)) n = '+' + n.slice(2);
  else if (/^33\d{9}$/.test(n)) n = '+' + n;
  return /^\+\d{8,15}$/.test(n) ? n : '';
}

// Adresse d'envoi saisie par le client, validée.
export function adresseClient(a) {
  a = a || {};
  const v = {
    prenom: court(a.prenom, 40), nom: court(a.nom, 40), rue: court(a.rue, 100),
    cp: court(a.cp, 5), ville: court(a.ville, 60), tel: telephone(a.tel), email: court(a.email, 200)
  };
  if (!v.prenom || !v.nom) throw new Error('Indiquez votre prénom et votre nom.');
  if (v.rue.length < 4) throw new Error('Indiquez votre adresse (numéro et rue).');
  if (!/^\d{5}$/.test(v.cp)) throw new Error('Code postal invalide.');
  if (!v.ville) throw new Error('Indiquez votre ville.');
  if (!v.tel) throw new Error('Numéro de téléphone invalide (portable de préférence).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw new Error('E-mail invalide.');
  return v;
}

// Commande d'expédition Boxtal : du client vers le point relais de Lignée.
export function commandeBoxtal(numero, client, lignee, categorie) {
  const contact = (p) => ({ firstName: p.prenom, lastName: p.nom, email: p.email, phone: p.tel });
  return {
    shippingOfferCode: OFFRE,
    labelType: 'PDF_A4',
    shipment: {
      externalId: numero,
      packages: [{
        type: 'PARCEL', weight: COLIS.poids, length: COLIS.longueur, width: COLIS.largeur, height: COLIS.hauteur,
        value: { value: COLIS.valeur, currency: 'EUR' },
        content: { id: categorie, description: 'Vêtements personnels' },
        externalId: numero
      }],
      fromAddress: { type: 'RESIDENTIAL', contact: contact(client),
        location: { street: client.rue, postalCode: client.cp, city: client.ville, countryIsoCode: 'FR' } },
      toAddress: { type: 'RESIDENTIAL', contact: Object.assign(contact(lignee), { company: 'Lignée', email: 'contact@maison-lignee.fr' }),
        location: { street: lignee.rue, postalCode: lignee.cp, city: lignee.ville, countryIsoCode: 'FR' } },
      pickupPointCode: lignee.relais
    }
  };
}

async function boxtal(env, methode, chemin, corps) {
  const r = await fetch((env.BOXTAL_SERVEUR || BOXTAL) + chemin, {
    method: methode,
    headers: {
      'Authorization': 'Basic ' + btoa(env.BOXTAL_CLE_ACCES + ':' + env.BOXTAL_CLE_SECRETE),
      'Content-Type': 'application/json', 'Accept': 'application/json'
    },
    body: corps ? JSON.stringify(corps) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error('Boxtal : ' + ((j.errors || []).map(x => x.code + (x.parameters ? ' ' + JSON.stringify(x.parameters) : '')).join(', ') || j.message || ('HTTP ' + r.status)));
    e.codes = (j.errors || []).map(x => x.code);
    throw e;
  }
  return j;
}

// Catégorie de contenu « vêtements » (identifiant Boxtal), gardée en mémoire.
let CATEGORIE = null;
async function categorieVetements(env) {
  if (CATEGORIE) return CATEGORIE;
  const j = await boxtal(env, 'GET', '/shipping/v3.1/content-category?language=fr');
  const l = j.content || [];
  const c = l.find(x => /v[êe]tement/i.test(x.label)) || l.find(x => /textile|habill/i.test(x.label));
  if (!c) throw new Error('Catégorie « vêtements » introuvable chez Boxtal');
  return (CATEGORIE = c.id);
}

// Retrouve le paiement d'une commande : par session (merci.html) ou par numéro + jeton (lien de la facture).
async function paiementCommande(env, q) {
  if (q.session_id) {
    if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(q.session_id)) throw new Error('Identifiant invalide');
    const s = await stripe(env, 'GET', 'checkout/sessions/' + q.session_id, { expand: ['payment_intent'] });
    if (s.payment_status !== 'paid' || !s.payment_intent) throw new Error('Commande non payée');
    return { pi: s.payment_intent, email: s.customer_details && s.customer_details.email, nom: s.customer_details && s.customer_details.name };
  }
  const n = String(q.n || '');
  if (!/^LS-\d{6}-[A-Z0-9]{4}$/.test(n) || q.t !== await jeton(env, n)) throw new Error('Lien invalide');
  const r = await stripe(env, 'GET', 'payment_intents/search', { query: `metadata['numero']:'${n}' AND status:'succeeded'`, expand: ['data.latest_charge'] });
  const pi = r.data && r.data[0];
  if (!pi) throw new Error('Commande introuvable (réessayez dans une minute)');
  const b = pi.latest_charge && pi.latest_charge.billing_details;
  return { pi, email: (b && b.email) || pi.receipt_email, nom: b && b.name };
}

// État de l'étiquette d'une commande payée.
async function etatEtiquette(env, c) {
  const m = c.pi.metadata || {};
  const base = { numero: m.numero || '', email: c.email || '', nom: c.nom || '' };
  if (m.etiquette !== 'oui') return Object.assign(base, { etat: 'aucune' });
  if (!m.boxtal) return Object.assign(base, { etat: 'adresse' });
  try {
    const j = await boxtal(env, 'GET', '/shipping/v3.1/shipping-order/' + encodeURIComponent(m.boxtal) + '/shipping-document');
    const doc = (j.content || []).find(x => x.type === 'LABEL');
    if (doc && doc.url) return Object.assign(base, { etat: 'prete', url: doc.url });
  } catch (e) {
    if (!(e.codes || []).includes('NoShippingDocumentException')) throw e;
  }
  return Object.assign(base, { etat: 'preparation' });
}

export async function parametresSession(d, env) {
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
  const etiquette = d.envoi === 'etiquette' && etiquetteDispo(env);
  if (etiquette) lignes.push(ligne('Étiquette prépayée Mondial Relay pour nous envoyer ses vêtements', ETIQUETTE, 1));
  const numero = court(d.numero, 40);
  const meta = { numero, objet: d.p, quantite: String(q), livraison, options: court(libelles.join(', '), 200) };
  if (etiquette) meta.etiquette = 'oui';
  for (const [cle, o] of Object.entries(ch)) meta[cle] = o.valeur;
  const facture = { description: 'Lignée · Souvenirs faits main', footer: 'Lignée · maison-lignee.fr · contact@maison-lignee.fr', metadata: { numero } };
  if (etiquette && /^LS-\d{6}-[A-Z0-9]{4}$/.test(numero)) {
    facture.custom_fields = [{ name: 'Votre étiquette d’envoi', value: lienEtiquette(numero, await jeton(env, numero)) }];
  }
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
    invoice_creation: { enabled: true, invoice_data: facture }
  };
}

export default {
  async fetch(req, env) {
    const origine = req.headers.get('Origin') || '';
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes(origine) });
    try {
      if (url.pathname === '/session' && req.method === 'POST') {
        if (origine && !ORIGINES.includes(origine) && !/^http:\/\/localhost(:\d+)?$/.test(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
        const d = await req.json();
        const s = await stripe(env, 'POST', 'checkout/sessions', await parametresSession(d, env));
        return reponse({ clientSecret: s.client_secret }, 200, origine);
      }
      if (url.pathname === '/session' && req.method === 'GET') {
        const id = url.searchParams.get('id') || '';
        if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return reponse({ erreur: 'Identifiant invalide' }, 400, origine);
        const s = await stripe(env, 'GET', 'checkout/sessions/' + id);
        return reponse({
          statut: s.status, paiement: s.payment_status, total: s.amount_total,
          email: s.customer_details && s.customer_details.email,
          nom: s.customer_details && s.customer_details.name,
          numero: s.client_reference_id,
          objet: s.metadata && s.metadata.objet, quantite: s.metadata && s.metadata.quantite,
          options: s.metadata && s.metadata.options, livraison: s.metadata && s.metadata.livraison,
          etiquette: !!(s.metadata && s.metadata.etiquette === 'oui')
        }, 200, origine);
      }
      // L'option « étiquette prépayée » est-elle proposée ? (clés Boxtal et point relais configurés)
      if (url.pathname === '/etiquette/dispo' && req.method === 'GET') {
        return reponse({ dispo: etiquetteDispo(env), prix: ETIQUETTE / 100 }, 200, origine);
      }
      // Points relais Mondial Relay autour d'un code postal (pour choisir celui de Lignée).
      if (url.pathname === '/points-relais' && req.method === 'GET') {
        const cp = url.searchParams.get('cp') || '';
        if (!/^\d{5}$/.test(cp)) return reponse({ erreur: 'Code postal invalide' }, 400, origine);
        if (!env.BOXTAL_CLE_ACCES || !env.BOXTAL_CLE_SECRETE) return reponse({ erreur: 'Clés Boxtal absentes' }, 503, origine);
        const j = await boxtal(env, 'GET', `/shipping/v3.2/parcel-point-by-shipping-offer?postalCode=${cp}&countryIsoCode=FR&operationType=ARRIVAL&shippingOfferCode=${OFFRE}`);
        return reponse((j.content || []).slice(0, 20).map(x => ({
          code: x.parcelPoint.code, nom: x.parcelPoint.name, distance_m: x.distanceFromSearchLocation,
          adresse: [x.parcelPoint.location.number, x.parcelPoint.location.street, x.parcelPoint.location.postalCode, x.parcelPoint.location.city].filter(Boolean).join(' ')
        })), 200, origine);
      }
      // État de l'étiquette d'une commande.
      if (url.pathname === '/etiquette' && req.method === 'GET') {
        const q = Object.fromEntries(url.searchParams);
        return reponse(await etatEtiquette(env, await paiementCommande(env, q)), 200, origine);
      }
      // Le client donne son adresse d'envoi : on commande l'étiquette (une seule fois par commande).
      if (url.pathname === '/etiquette' && req.method === 'POST') {
        if (origine && !ORIGINES.includes(origine) && !/^http:\/\/localhost(:\d+)?$/.test(origine)) return reponse({ erreur: 'Origine refusée' }, 403, origine);
        const lignee = reception(env);
        if (!etiquetteDispo(env)) return reponse({ erreur: 'Étiquette momentanément indisponible. Écrivez-nous à contact@maison-lignee.fr.' }, 503, origine);
        const d = await req.json();
        const c = await paiementCommande(env, d);
        const m = c.pi.metadata || {};
        if (m.etiquette !== 'oui') return reponse({ erreur: 'Cette commande ne comprend pas d’étiquette prépayée.' }, 400, origine);
        if (!m.boxtal) {
          const client = adresseClient(Object.assign({ email: c.email }, d.adresse));
          const o = await boxtal(env, 'POST', '/shipping/v3.1/shipping-order', commandeBoxtal(m.numero, client, lignee, await categorieVetements(env)));
          const id = o.content && o.content.id;
          if (!id) throw new Error('Boxtal n’a pas renvoyé de numéro d’expédition');
          await stripe(env, 'POST', 'payment_intents/' + c.pi.id, { metadata: { boxtal: id, envoi_depuis: court(`${client.cp} ${client.ville}`, 100) } });
          c.pi.metadata = Object.assign({}, m, { boxtal: id });
        }
        return reponse(await etatEtiquette(env, c), 200, origine);
      }
      return reponse({ erreur: 'Introuvable' }, 404, origine);
    } catch (e) {
      return reponse({ erreur: e.message }, 400, origine);
    }
  }
};
