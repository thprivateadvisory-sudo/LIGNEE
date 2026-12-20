/* Lien avec l'Espace du groupe (Financière Rose) : il lit ici les paiements encaissés par Stripe,
   pour tenir à jour le chiffre d'affaires de Lignée (et de Foyo) sans jamais détenir la clé Stripe.
   Accès réservé : en-tête « Authorization: Bearer <ESPACE_TOKEN> » (secret partagé avec l'Espace). */

import { lister, enAlerte, ETAPES } from './commandes.js';

export function memeJeton(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Le compte Stripe sert à plusieurs sites du groupe : on reconnaît celui d'où vient chaque paiement
// (métadonnée « site », numéro LS-, article Lignée, ou adresse de retour). Inconnu : chaîne vide, jamais Lignée par défaut.
const ARTICLES_LIGNEE = ['doudou', 'coussin', 'plaque', 'bijou', 'cadre', 'boite', 'ours'];
export function siteDe(s) {
  const m = s.metadata || {};
  if (m.site) return String(m.site);
  const numero = String(s.client_reference_id || m.numero || '');
  if (numero.startsWith('LS-') || ARTICLES_LIGNEE.includes(m.objet)) return 'maison-lignee.fr';
  try {
    const h = new URL(s.success_url || s.return_url || '').hostname.replace(/^www\./, '');
    return h && h !== 'stripe.com' ? h : '';
  } catch (e) { return ''; }
}

// Une vente par paiement réussi : montants en euros, remboursements déduits à part.
export function vente(s) {
  const m = s.metadata || {};
  const pi = s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : null;
  const ch = pi && pi.latest_charge && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
  const inv = s.invoice && typeof s.invoice === 'object' ? s.invoice : null;
  const cd = s.customer_details || {};
  const numero = s.client_reference_id || m.numero || '';
  return {
    id: s.id,
    created: s.created,
    site: siteDe(s),
    numero,
    objet: m.objet || m.articles || '',
    libelle: (pi && pi.description) || [m.objet || m.articles, m.options].filter(Boolean).join(' · '),
    client: cd.name || '',
    email: cd.email || s.customer_email || m.compte || '',
    ttc: (s.amount_total || 0) / 100,
    tva: ((s.total_details && s.total_details.amount_tax) || 0) / 100,
    rembourse: ch ? (ch.amount_refunded || 0) / 100 : 0,
    facture: inv ? (inv.number || '') : '',
    lien_facture: inv ? (inv.hosted_invoice_url || '') : ''
  };
}

// Un passage en caisse, payé ou non : ce qui avait été choisi, et où la personne s'est arrêtée.
export function panier(s) {
  const m = s.metadata || {};
  const cd = s.customer_details || {};
  const numero = s.client_reference_id || m.numero || '';
  const choix = {};
  for (const k of ['objet', 'articles', 'offre', 'modele', 'forme', 'taille', 'coloris', 'options', 'quantite', 'livraison', 'date_souhaitee', 'perso_broderie', 'trace']) if (m[k]) choix[k] = String(m[k]).slice(0, 300);
  return {
    id: s.id,
    created: s.created,
    expires: s.expires_at || null,
    site: siteDe(s),
    ui: s.ui_mode || '',
    numero,
    statut: s.status === 'complete' ? 'paye' : s.status === 'expired' ? 'abandonne' : 'en_cours',
    paiement: s.payment_status,
    client: cd.name || '',
    email: cd.email || s.customer_email || m.compte || '',
    telephone: cd.phone || '',
    ville: (cd.address && cd.address.city) || '',
    cp: (cd.address && cd.address.postal_code) || '',
    pays: (cd.address && cd.address.country) || '',
    offres: s.consent && s.consent.promotions === 'opt_in' ? 'oui' : s.consent && s.consent.promotions === 'opt_out' ? 'non' : '',
    ttc: (s.amount_total || 0) / 100,
    relance_de: s.recovered_from || '',
    choix
  };
}

/* Commandes de l'atelier encore en cours (pour la page « À faire aujourd'hui » de l'Espace) : résumé seulement. */
async function atelier(env) {
  const jours = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000));
  return (await lister(env)).filter((r) => r.e && !['livree', 'annulee'].includes(r.e)).map((r) => ({
    session: r.session, numero: r.n || '', etape: r.e, libelle: (ETAPES[r.e] || {}).atelier || r.e, objet: r.o || '', quantite: r.q || 1,
    nom: r.nom || '', depuis: r.m || r.d || '', jours: jours(r.m || r.d), alerte: enAlerte(r), total: r.t || 0
  })).sort((a, b) => (b.alerte - a.alerte) || (b.jours - a.jours));
}

export async function route(req, env, url, stripe) {
  if (!['/espace/ventes', '/espace/paniers', '/espace/atelier'].includes(url.pathname) || req.method !== 'GET') return null;
  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const json = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!memeJeton(jeton, env.ESPACE_TOKEN)) return json({ erreur: 'Accès refusé' }, 401);
  if (url.pathname === '/espace/paniers') return json(await paniers(env, url, stripe));
  if (url.pathname === '/espace/atelier') return json({ commandes: await atelier(env) });
  const depuis = Math.max(0, Number(url.searchParams.get('depuis')) || 0);
  const ventes = [];
  let apres = '';
  for (let page = 0; page < 20; page++) {
    const q = `checkout/sessions?limit=100&status=complete&created[gte]=${depuis}` +
      '&expand[]=data.payment_intent.latest_charge&expand[]=data.invoice' + (apres ? '&starting_after=' + apres : '');
    const r = await stripe(env, 'GET', q);
    for (const s of r.data) if (['paid', 'no_payment_required'].includes(s.payment_status)) ventes.push(vente(s));
    if (!r.has_more || !r.data.length) break;
    apres = r.data[r.data.length - 1].id;
  }
  return json({ ventes });
}

// Tous les passages en caisse (payés, abandonnés, en cours) et les fiches clients Stripe.
async function paniers(env, url, stripe) {
  const depuis = Math.max(0, Number(url.searchParams.get('depuis')) || 0);
  const liste = [];
  let apres = '';
  for (let page = 0; page < 25; page++) {
    const r = await stripe(env, 'GET', `checkout/sessions?limit=100&created[gte]=${depuis}` + (apres ? '&starting_after=' + apres : ''));
    for (const s of r.data) liste.push(panier(s));
    if (!r.has_more || !r.data.length) break;
    apres = r.data[r.data.length - 1].id;
  }
  const clients = [];
  apres = '';
  for (let page = 0; page < 10; page++) {
    const r = await stripe(env, 'GET', 'customers?limit=100' + (apres ? '&starting_after=' + apres : ''));
    for (const c of r.data) {
      if (!c.email) continue;
      const a = c.address || {};
      clients.push({ id: c.id, created: c.created, email: c.email, nom: c.name || '', telephone: c.phone || '', adresse: [a.line1, a.line2].filter(Boolean).join(', '), cp: a.postal_code || '', ville: a.city || '', pays: a.country || '' });
    }
    if (!r.has_more || !r.data.length) break;
    apres = r.data[r.data.length - 1].id;
  }
  return { paniers: liste, clients };
}
