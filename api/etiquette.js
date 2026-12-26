/* Lignée · étiquette d'envoi prépayée (Boxtal, API v3) pour que la famille nous envoie les vêtements.

   Parcours : sur sa page de suivi, quand il est prêt, le client confirme son adresse et son téléphone, et choisit
   le poids du colis. Le serveur commande l'étiquette chez Boxtal (Mondial Relay, point relais → point relais),
   la télécharge et la garde ; le client la reçoit par e-mail (PDF joint) et peut la télécharger sur sa page.
   Il dépose le colis dans n'importe quel point Mondial Relay. Le colis arrive au point de réception de Lignée
   (RECEPTION_POINT). Le suivi est relevé chaque heure : l'atelier est prévenu quand le colis est arrivé.

   Configuration :
     secrets du Worker (GitHub → Settings → Secrets → Actions, poussés par .github/workflows/api.yml) :
       BOXTAL_ACCESS_KEY, BOXTAL_SECRET_KEY   clés d'une application API v3 Boxtal (compte pro, moyen de paiement)
       RECEPTION_PRENOM, RECEPTION_NOM        la personne qui retire les colis (pièce d'identité au point relais)
       RECEPTION_TELEPHONE                    son portable : Mondial Relay y envoie le code de retrait
     facultatif : BOXTAL_SANDBOX = "1" pour l'environnement de test Boxtal (api.boxtal.build, compte de test).
   Sans ces réglages, rien ne change : la page de suivi n'affiche pas l'étiquette. */

const OFFRE = 'MONR-CpourToi';                     // Mondial Relay, de point relais à point relais
export const NOM_OFFRE = 'Mondial Relay';
export const TROUVER_POINT = 'https://www.mondialrelay.fr/trouver-le-point-relais-le-plus-proche-de-chez-moi/';

/* Point où Lignée reçoit les colis. code : code Boxtal du point s'il est connu ; vide, il est cherché
   automatiquement près de l'adresse (nom contenant « Lidl » ou rue « Hélène Boucher »), puis gardé 30 jours. */
export const RECEPTION_POINT = {
  nom: 'Lidl · consigne Mondial Relay', rue: '2 Rue Hélène Boucher', cp: '54300', ville: 'Moncel-lès-Lunéville',
  code: '19543', reconnaitre: /lidl|h[ée]l[èe]ne\s+boucher/i // code : LOCKER LIDL MONCEL LES LUNEVILL, trouvé par Boxtal le 20/12/2026
};
const EMAIL_RECEPTION = 'contact@maison-lignee.fr';

/* Catégorie de contenu Boxtal : vide, elle est cherchée dans la liste Boxtal (« vêtements », « textile »). */
const CATEGORIE_CONTENU = 'content:v1:40110'; // Vêtements, confirmé par Boxtal le 20/12/2026

/* Poids proposé au client, et dimensions du carton correspondant (cm). */
export const POIDS = {
  1: { libelle: 'Jusqu’à 1 kg · une à trois pièces légères', kg: 1, dim: [30, 25, 10] },
  2: { libelle: 'Jusqu’à 2 kg · quelques pulls ou chemises', kg: 2, dim: [40, 30, 15] },
  5: { libelle: 'Jusqu’à 5 kg · un manteau ou beaucoup de vêtements', kg: 5, dim: [40, 35, 25] }
};
const VALEUR_DECLAREE = 30; // € : valeur matérielle indicative, sans assurance

export function manque(env) {
  return ['BOXTAL_ACCESS_KEY', 'BOXTAL_SECRET_KEY', 'RECEPTION_PRENOM', 'RECEPTION_NOM', 'RECEPTION_TELEPHONE'].filter(k => !(env && env[k]));
}
export const configuree = env => manque(env).length === 0;

const base = env => (env.BOXTAL_SANDBOX === '1' ? 'https://api.boxtal.build' : 'https://api.boxtal.com') + '/shipping';

export class ErreurBoxtal extends Error {
  constructor(statut, message, codes) { super(message); this.statut = statut; this.codes = codes || []; }
}

async function boxtal(env, methode, chemin, corps) {
  const r = await fetch(base(env) + chemin, {
    method: methode,
    headers: {
      Authorization: 'Basic ' + btoa(env.BOXTAL_ACCESS_KEY + ':' + env.BOXTAL_SECRET_KEY),
      Accept: 'application/json',
      ...(corps ? { 'Content-Type': 'application/json' } : {})
    },
    body: corps ? JSON.stringify(corps) : undefined
  });
  const brut = await r.text();
  let j = {};
  try { j = brut ? JSON.parse(brut) : {}; } catch (e) { throw new ErreurBoxtal(r.status, `Réponse Boxtal illisible (HTTP ${r.status})`); }
  if (!r.ok) {
    const erreurs = Array.isArray(j.errors) ? j.errors : (j.error ? [j.error] : []);
    const codes = erreurs.map(e => e && (e.code || e.type)).filter(Boolean);
    // Boxtal détaille les champs refusés dans errors[].parameters : { field, code, value }.
    const champs = erreurs.flatMap(e => (e && Array.isArray(e.parameters) ? e.parameters : []).map(x => x && [x.field, x.code, x.value].filter(v => v !== undefined && v !== null && v !== '').join(' : ')).filter(Boolean));
    const texte = [erreurs.map(e => e && (e.message || e.detail || e.code || e.type)).filter(Boolean).join(' ; ') || j.message || `HTTP ${r.status}`, champs.join(' ; ')].filter(Boolean).join(' — ');
    throw new ErreurBoxtal(r.status, 'Boxtal : ' + String(texte).slice(0, 300), codes);
  }
  return j.content !== undefined ? j.content : j;
}

/* ---------- Réglages retrouvés chez Boxtal (gardés 30 jours) ---------- */

export async function pointReception(env, forcer) {
  if (RECEPTION_POINT.code) return { code: RECEPTION_POINT.code, nom: RECEPTION_POINT.nom, adresse: `${RECEPTION_POINT.rue}, ${RECEPTION_POINT.cp} ${RECEPTION_POINT.ville}` };
  if (!forcer) { const g = await env.AVIS.get('boxtal:point', 'json'); if (g) return g; }
  const q = new URLSearchParams({ shippingOfferCode: OFFRE, operationType: 'ARRIVAL', postalCode: RECEPTION_POINT.cp, city: RECEPTION_POINT.ville, countryIsoCode: 'FR', street: RECEPTION_POINT.rue });
  const liste = await boxtal(env, 'GET', '/v3.2/parcel-point-by-shipping-offer?' + q);
  const points = (Array.isArray(liste) ? liste : []).map(x => (x && x.parcelPoint) || x).filter(x => x && x.code);
  const p = points.find(x => RECEPTION_POINT.reconnaitre.test(`${x.name || ''} ${(x.location && x.location.street) || ''}`));
  if (!p) throw new Error(`Point de réception introuvable chez Boxtal pour l’offre ${OFFRE} (points proposés : ${points.slice(0, 5).map(x => x.name).join(', ') || 'aucun'}). Renseignez RECEPTION_POINT.code dans api/etiquette.js.`);
  const l = p.location || {};
  const res = { code: p.code, nom: p.name || RECEPTION_POINT.nom, adresse: [l.street, [l.postalCode, l.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') };
  await env.AVIS.put('boxtal:point', JSON.stringify(res), { expirationTtl: 30 * 86400 });
  return res;
}

/* Cherche dans la réponse Boxtal (forme non figée) une catégorie dont le libellé parle de vêtements. */
const VETEMENT = /v[êe]tement|textile|habill|cloth|apparel/i;
export function trouverCategorie(x) {
  if (!x || typeof x !== 'object') return null;
  if (typeof x.id === 'string' && x.id.startsWith('content:') && VETEMENT.test(Object.values(x).filter(v => typeof v === 'string').join(' '))) return x.id;
  for (const [k, v] of Object.entries(x)) {
    if (k.startsWith('content:') && typeof v === 'string' && VETEMENT.test(v)) return k; // { "content:v1:…": "Vêtements" }
    const r = trouverCategorie(v);
    if (r) return r;
  }
  return null;
}
export async function categorie(env, forcer) {
  if (CATEGORIE_CONTENU) return CATEGORIE_CONTENU;
  if (!forcer) { const g = await env.AVIS.get('boxtal:categorie'); if (g) return g; }
  const id = trouverCategorie(await boxtal(env, 'GET', '/v3.1/content-category?language=fr'));
  if (!id) throw new Error('Catégorie « vêtements » introuvable chez Boxtal : renseignez CATEGORIE_CONTENU dans api/etiquette.js.');
  await env.AVIS.put('boxtal:categorie', id, { expirationTtl: 30 * 86400 });
  return id;
}

/* ---------- Étiquette ---------- */

/* Téléphone français, rendu au format international (+33…), ou '' s'il n'est pas valable. */
export function telephone(t) {
  const n = String(t || '').replace(/[\s.()-]/g, '');
  if (/^0[1-9]\d{8}$/.test(n)) return '+33' + n.slice(1);
  if (/^\+33[1-9]\d{8}$/.test(n)) return n;
  if (/^0033[1-9]\d{8}$/.test(n)) return '+' + n.slice(2);
  return '';
}

const net = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/* Contrôle de l'expéditeur saisi par le client. */
export function verifierExpediteur(d) {
  const e = { prenom: net(d.prenom, 35), nom: net(d.nom, 35), telephone: telephone(d.telephone), rue: net(d.rue, 70), complement: net(d.complement, 70), cp: net(d.cp, 5), ville: net(d.ville, 40) };
  if (e.prenom.length < 1 || e.nom.length < 1) throw new Error('Indiquez votre prénom et votre nom.');
  if (!e.telephone) throw new Error('Indiquez un numéro de téléphone français (portable de préférence).');
  if (e.rue.length < 3) throw new Error('Indiquez votre adresse.');
  if (!/^\d{5}$/.test(e.cp)) throw new Error('Le code postal doit compter 5 chiffres (envoi depuis la France).');
  if (e.ville.length < 2) throw new Error('Indiquez votre ville.');
  e.poids = POIDS[d.poids] ? String(d.poids) : '2';
  return e;
}

export async function commander(env, c, e) {
  const point = await pointReception(env);
  const cat = await categorie(env);
  const p = POIDS[e.poids];
  const corps = {
    shippingOfferCode: OFFRE,
    labelType: 'PDF_A4',
    insured: false,
    shipment: {
      externalId: c.numero,
      pickupPointCode: point.code,
      fromAddress: {
        type: 'RESIDENTIAL',
        contact: { firstName: e.prenom, lastName: e.nom, email: c.email, phone: e.telephone },
        location: { street: e.rue, postalCode: e.cp, city: e.ville, countryIsoCode: 'FR' },
        ...(e.complement ? { additionalInformation: e.complement } : {})
      },
      toAddress: {
        type: 'BUSINESS',
        contact: { firstName: env.RECEPTION_PRENOM, lastName: env.RECEPTION_NOM, email: EMAIL_RECEPTION, phone: telephone(env.RECEPTION_TELEPHONE) || env.RECEPTION_TELEPHONE, company: 'Lignée' },
        location: { street: RECEPTION_POINT.rue, postalCode: RECEPTION_POINT.cp, city: RECEPTION_POINT.ville, countryIsoCode: 'FR' }
      },
      packages: [{
        type: 'PARCEL', weight: p.kg, length: p.dim[0], width: p.dim[1], height: p.dim[2],
        value: { value: VALEUR_DECLAREE, currency: 'EUR' },
        content: { id: cat, description: 'Vêtements à confectionner' },
        externalId: c.numero
      }]
    }
  };
  const o = await boxtal(env, 'POST', '/v3.1/shipping-order', corps);
  if (!o || !o.id) throw new Error('Boxtal n’a pas renvoyé de numéro de commande.');
  return {
    id: String(o.id), statut: 'attente', date: new Date().toISOString(), poids: e.poids, offre: OFFRE,
    prixHT: o.deliveryPriceExclTax && o.deliveryPriceExclTax.value !== undefined ? Number(o.deliveryPriceExclTax.value) : null,
    point: point.nom, suivi: null, arrivee: null
  };
}

/* PDF de l'étiquette, ou null s'il n'est pas encore prêt. */
export async function telechargerEtiquette(env, id) {
  let docs;
  try { docs = await boxtal(env, 'GET', `/v3.1/shipping-order/${encodeURIComponent(id)}/shipping-document`); }
  catch (e) { if (e instanceof ErreurBoxtal && (e.statut === 404 || e.statut === 422)) return null; throw e; }
  const d = (Array.isArray(docs) ? docs : []).find(x => x && x.type === 'LABEL' && x.url) || (Array.isArray(docs) ? docs : []).find(x => x && x.url);
  if (!d) return null;
  const r = await fetch(d.url);
  if (!r.ok) throw new Error('Téléchargement de l’étiquette : HTTP ' + r.status);
  const octets = new Uint8Array(await r.arrayBuffer());
  if (octets.length < 200) throw new Error('Étiquette vide');
  return octets;
}

/* Dernier état de suivi du colis, ou null s'il n'est pas encore disponible. */
export async function suiviColis(env, id) {
  let t;
  try { t = await boxtal(env, 'GET', `/v3.1/shipping-order/${encodeURIComponent(id)}/tracking`); }
  catch (e) { if (e instanceof ErreurBoxtal && (e.statut === 404 || e.statut === 422)) return null; throw e; }
  const p = (Array.isArray(t) ? t : [])[0];
  if (!p) return null;
  return { statut: p.status || '', message: p.message || '', numero: p.trackingNumber || '', lien: p.packageTrackingUrl || '', date: p.trackingDateTime || '' };
}

/* Prix HT facturé d'une commande Boxtal (assurance comprise). Boxtal n'a pas de liste des commandes : il faut son numéro. */
export async function prixCommande(env, id) {
  let o;
  try { o = await boxtal(env, 'GET', `/v3.1/shipping-order/${encodeURIComponent(id)}`); }
  catch (e) {
    if (e instanceof ErreurBoxtal && (e.statut === 404 || e.statut === 422)) throw new Error(`Boxtal ne trouve pas la commande ${id}. Vérifiez le numéro, ou saisissez son prix dans « Autres frais ».`);
    throw e;
  }
  if (o && o.status === 'CANCELLED') throw new Error(`La commande Boxtal ${id} est annulée : elle n’est pas comptée.`);
  const v = x => x && x.value != null && isFinite(Number(x.value)) ? Number(x.value) : null;
  const prix = v(o && o.deliveryPriceExclTax);
  return prix == null ? null : Math.round((prix + (v(o.insurancePriceExclTax) || 0)) * 100) / 100;
}

export async function annulerEtiquette(env, id) {
  return boxtal(env, 'DELETE', `/v3.1/shipping-order/${encodeURIComponent(id)}`);
}

/* ---------- Retour du souvenir vers le client ---------- */

/* Offres Boxtal essayées dans l'ordre pour le retour, de la moins chère à la plus chère. Le code qui marche est gardé
   30 jours (boxtal:offre-<mode>). Les codes « domicile » ne sont pas publiés par Boxtal : si l'un est refusé comme
   inconnu, le suivant est essayé (CHRP-Chrono18 est utilisé en production par d'autres boutiques). */
export const OFFRES_RETOUR = {
  relais: [{ code: 'MONR-CpourToi', nom: 'Mondial Relay', transporteur: 'mondialrelay' }],
  domicile: [
    { code: 'MONR-DomicileFrance', nom: 'Mondial Relay à domicile', transporteur: 'mondialrelay' },
    { code: 'POFR-ColissimoAccess', nom: 'Colissimo', transporteur: 'colissimo' },
    { code: 'CHRP-Chrono18', nom: 'Chronopost', transporteur: 'chronopost' }
  ]
};
/* Colis du souvenir fini (un doudou, un coussin ou un cadre tiennent dans ce carton). */
const COLIS_RETOUR = { kg: 1, dim: [30, 25, 15] };
/* Valeur déclarée du retour : le prix payé, plafonné (sans assurance). */
const valeurRetour = c => Math.max(20, Math.min(150, Math.round((c.total || 0) / 100)));

/* Points relais Mondial Relay proches de l'adresse du client (pour recevoir son souvenir). */
export async function pointsRelais(env, cp, ville, rue) {
  if (!/^\d{5}$/.test(String(cp || ''))) throw new Error('Le code postal doit compter 5 chiffres.');
  const q = new URLSearchParams({ shippingOfferCode: OFFRES_RETOUR.relais[0].code, operationType: 'ARRIVAL', postalCode: cp, countryIsoCode: 'FR', ...(ville ? { city: net(ville, 40) } : {}), ...(rue ? { street: net(rue, 70) } : {}) });
  const liste = await boxtal(env, 'GET', '/v3.2/parcel-point-by-shipping-offer?' + q);
  return (Array.isArray(liste) ? liste : []).map(x => ({ p: (x && x.parcelPoint) || x, d: x && x.distanceFromSearchLocation })).filter(x => x.p && x.p.code).slice(0, 12).map(({ p, d }) => {
    const l = p.location || {};
    return { code: String(p.code), nom: net(p.name, 60), adresse: [net(l.street, 70), [l.postalCode, net(l.city, 40)].filter(Boolean).join(' ')].filter(Boolean).join(', '), distance: typeof d === 'number' ? d : null };
  });
}

/* Commande l'étiquette du souvenir : du point de réception de Lignée vers le client (point relais ou domicile).
   dest : { mode: 'relais'|'domicile', point: {code,nom,adresse}, adresse: {prenom,nom,telephone,rue,complement,cp,ville} } */
export async function commanderRetour(env, c, dest) {
  const a = dest.adresse || {};
  const tel = telephone(a.telephone);
  if (!a.prenom || !a.nom || !tel) throw new Error('Nom ou téléphone du client manquant pour le retour.');
  if (dest.mode === 'relais' && !(dest.point && dest.point.code)) throw new Error('Le client n’a pas encore choisi son point relais.');
  if (!(a.rue && /^\d{5}$/.test(a.cp || '') && a.ville)) throw new Error('Adresse du client incomplète.');
  const cat = await categorie(env);
  const corpsPour = code => ({
    shippingOfferCode: code,
    labelType: 'PDF_A4',
    insured: false,
    shipment: {
      externalId: c.numero + '-R',
      ...(dest.mode === 'relais' ? { pickupPointCode: dest.point.code } : {}),
      fromAddress: {
        type: 'BUSINESS',
        contact: { firstName: env.RECEPTION_PRENOM, lastName: env.RECEPTION_NOM, email: EMAIL_RECEPTION, phone: telephone(env.RECEPTION_TELEPHONE) || env.RECEPTION_TELEPHONE, company: 'Lignée' },
        location: { street: RECEPTION_POINT.rue, postalCode: RECEPTION_POINT.cp, city: RECEPTION_POINT.ville, countryIsoCode: 'FR' }
      },
      toAddress: {
        type: 'RESIDENTIAL',
        contact: { firstName: a.prenom, lastName: a.nom, email: c.email || EMAIL_RECEPTION, phone: tel },
        location: { street: a.rue, postalCode: a.cp, city: a.ville, countryIsoCode: 'FR' },
        ...(dest.mode === 'domicile' && a.complement ? { additionalInformation: a.complement } : {})
      },
      packages: [{
        type: 'PARCEL', weight: COLIS_RETOUR.kg, length: COLIS_RETOUR.dim[0], width: COLIS_RETOUR.dim[1], height: COLIS_RETOUR.dim[2],
        value: { value: valeurRetour(c), currency: 'EUR' },
        content: { id: cat, description: 'Souvenir textile fait main' },
        externalId: c.numero + '-R'
      }]
    }
  });
  const mode = dest.mode === 'domicile' ? 'domicile' : 'relais';
  const garde = await env.AVIS.get('boxtal:offre-' + mode);
  const offres = [...OFFRES_RETOUR[mode]].sort((x, y) => (y.code === garde) - (x.code === garde));
  let derniere;
  for (const offre of offres) {
    try {
      const o = await boxtal(env, 'POST', '/v3.1/shipping-order', corpsPour(offre.code));
      if (!o || !o.id) throw new Error('Boxtal n’a pas renvoyé de numéro de commande.');
      if (offre.code !== garde) await env.AVIS.put('boxtal:offre-' + mode, offre.code, { expirationTtl: 30 * 86400 });
      return {
        id: String(o.id), statut: 'attente', date: new Date().toISOString(), offre: offre.code, nomOffre: offre.nom, transporteur: offre.transporteur, mode,
        prixHT: o.deliveryPriceExclTax && o.deliveryPriceExclTax.value !== undefined ? Number(o.deliveryPriceExclTax.value) : null,
        vers: mode === 'relais' ? `${dest.point.nom}, ${dest.point.adresse}` : `${a.rue}${a.complement ? ', ' + a.complement : ''}, ${a.cp} ${a.ville}`,
        suivi: null
      };
    } catch (e) {
      derniere = e;
      // Offre inconnue ou indisponible : on essaie la suivante. Toute autre erreur (adresse, téléphone…) s'arrête là.
      if (!(e instanceof ErreurBoxtal && e.statut < 500 && /offer|offre|shippingOffer/i.test(e.message))) throw e;
    }
  }
  throw derniere || new Error('Aucune offre de transport disponible.');
}

/* Libellés des états de suivi, pour le colis qui part vers le client. */
export const ETATS_RETOUR = {
  ANNOUNCED: 'Étiquette créée, colis à déposer',
  SHIPPED: 'Colis déposé',
  IN_TRANSIT: 'En chemin vers le client',
  OUT_FOR_DELIVERY: 'En cours de livraison',
  FAILED_ATTEMPT: 'Livraison reportée',
  REACHED_DELIVERY_PICKUP_POINT: 'Disponible au point relais du client',
  DELIVERED: 'Livré',
  RETURNED: 'Revenu à l’atelier',
  EXCEPTION: 'Incident de transport'
};

/* Libellés des états de suivi Boxtal. */
export const ETATS_COLIS = {
  ANNOUNCED: 'Étiquette créée, colis pas encore déposé',
  SHIPPED: 'Colis déposé',
  IN_TRANSIT: 'En chemin vers l’atelier',
  OUT_FOR_DELIVERY: 'En cours de livraison',
  FAILED_ATTEMPT: 'Livraison reportée',
  REACHED_DELIVERY_PICKUP_POINT: 'Arrivé au point de réception de l’atelier',
  DELIVERED: 'Arrivé à l’atelier',
  RETURNED: 'Retourné à l’expéditeur',
  EXCEPTION: 'Incident de transport'
};
export const ARRIVE = ['REACHED_DELIVERY_PICKUP_POINT', 'DELIVERED'];
export const DEPOSE = ['SHIPPED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'FAILED_ATTEMPT', 'REACHED_DELIVERY_PICKUP_POINT', 'DELIVERED'];
