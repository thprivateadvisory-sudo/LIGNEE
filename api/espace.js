/* Lien avec l'Espace du groupe (Financière Rose) : il lit ici les paiements encaissés par Stripe,
   pour tenir à jour le chiffre d'affaires de Lignée (et de Foyo) sans jamais détenir la clé Stripe.
   Accès réservé : en-tête « Authorization: Bearer <ESPACE_TOKEN> » (secret partagé avec l'Espace). */

function memeJeton(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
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
    site: m.site || (String(numero).startsWith('LS-') ? 'maison-lignee.fr' : ''),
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

export async function route(req, env, url, stripe) {
  if (url.pathname !== '/espace/ventes' || req.method !== 'GET') return null;
  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const json = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!memeJeton(jeton, env.ESPACE_TOKEN)) return json({ erreur: 'Accès refusé' }, 401);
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
