/* Lignée · comptes de l'atelier (page privée /atelier/comptes).

   Chiffre d'affaires, dépenses et bénéfice, par période, par souvenir et par commande.
   Réservé à la direction (adresse principale de l'atelier et Espace du groupe) : une couturière ajoutée
   dans ATELIER_EMAILS suit les commandes mais ne voit ni les coûts ni le bénéfice.

   D'où viennent les montants (tous en centimes) :
     - ventes et remboursements : la commande, puis le relevé Stripe (chaque heure, à l'ouverture de la fiche, ou bouton « Actualiser ») ;
     - frais de paiement : les vrais frais Stripe ; en attendant le relevé, estimation 1,5 % + 0,25 € ;
     - envois : étiquettes Boxtal, aller et retour ; celles achetées sur leur site sont reliées par leur numéro ;
     - couturière : montant saisi sur la commande, sinon coût habituel par pièce (réglages) ;
     - autres dépenses (publicité, matériel…) : saisies ici.
   Tout ce qui touche une commande compte au mois de son paiement (heure de Paris).

   Cloudflare KV (liaison AVIS) :
     dep:<AAAA-MM-JJ>:<id>    une dépense (tout est dans les métadonnées de la clé)
     compta:reglages          { tva, couts: [{ depuis, valeurs: { doudou: 3500… } }] } */

import { euros } from './mail.js';
import { echap, NOMS } from './avis.js';
import * as etiquette from './etiquette.js';
import { page, navigation, lister, lire, ecrire, resume, ETAPES } from './commandes.js';

export const CATEGORIES = { publicite: 'Publicité', fournitures: 'Tissus et fournitures', materiel: 'Matériel', emballage: 'Emballages et cartons', abonnement: 'Abonnements et logiciels', assurance: 'Assurance et banque', deplacement: 'Déplacements', autre: 'Autre' };
const TOUJOURS = '0000-01-01';

/* ---------- Outils ---------- */

/* Date (AAAA-MM-JJ) à Paris. */
export const jourParis = d => new Date(d || Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const dateCourte = j => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric' });
const nomMois = m => { const t = new Date(m + '-15T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
export const dateValide = j => /^\d{4}-\d{2}-\d{2}$/.test(j || '') && !isNaN(new Date(j + 'T12:00:00Z')) && new Date(j + 'T12:00:00Z').toISOString().slice(0, 10) === j;

/* « 35 », « 12,50 », « 1 200 € » → centimes ; vide → null ; illisible → erreur. */
export function lireMontant(s, nom = 'Le montant') {
  const t = String(s == null ? '' : s).replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!t) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) throw new Error(`${nom} doit être un nombre, par exemple 12,50.`);
  return Math.round(Number(t) * 100);
}
export const champMontant = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',').replace(',00', '');

/* ---------- Données ---------- */

export async function lireReglages(env) {
  const r = (await env.AVIS.get('compta:reglages', 'json')) || {};
  return { tva: r.tva === 20 ? 20 : 0, couts: Array.isArray(r.couts) ? r.couts : [] };
}
/* Coût habituel d'une pièce à la date de la commande (null si non renseigné). */
export function coutHabituel(reglages, objet, jour) {
  let v = null;
  for (const c of reglages.couts) if (c.depuis <= jour) v = c.valeurs[objet] == null ? null : c.valeurs[objet];
  return v;
}

export async function listerDepenses(env) {
  const res = [];
  let curseur;
  do {
    const r = await env.AVIS.list({ prefix: 'dep:', cursor: curseur });
    for (const k of r.keys) if (k.metadata) res.push({ cle: k.name, ...k.metadata });
    curseur = r.list_complete ? null : r.cursor;
  } while (curseur);
  return res.sort((a, b) => b.d.localeCompare(a.d));
}

/* Résumés de toutes les commandes. Les fiches enregistrées avant cette page n'ont pas encore les champs
   comptables dans leur résumé : on les ouvre. Paiements de test exclus. */
export async function commandesComptables(env) {
  const liste = (await lister(env)).filter(r => r.e && !r.session.startsWith('cs_test_'));
  return Promise.all(liste.map(async r => {
    if (r.z) return r;
    const c = await lire(env, r.session);
    return c ? { session: r.session, ...resume(c) } : r;
  }));
}

/* ---------- Calculs ---------- */

/* Ce qu'une commande a rapporté et coûté. */
export function compteCommande(r, reglages) {
  const jour = jourParis(r.d), annulee = r.e === 'annulee', q = r.q || 1;
  const total = r.t || 0, rembourse = Math.min(total, r.rb || 0), net = total - rembourse;
  const tva = reglages.tva ? Math.round(net * reglages.tva / (100 + reglages.tva)) : 0;
  const stripeEstime = r.fs == null && total > 0;
  const stripe = r.fs != null ? r.fs : total ? Math.round(total * 0.015) + 25 : 0;
  // Boxtal facture en HT ; sans TVA récupérable, le coût réel est le TTC.
  const envois = Math.round((r.f || 0) * (reglages.tva ? 1 : 1.2));
  const habituel = annulee ? null : coutHabituel(reglages, r.o, jour);
  const confection = r.cc != null ? r.cc : habituel != null ? habituel * q : 0;
  const source = r.cc != null ? 'saisi' : annulee ? 'aucun' : habituel != null ? 'habituel' : 'manquant';
  const autres = r.ca || 0;
  const couts = stripe + envois + confection + autres;
  return { ...r, jour, annulee, total, rembourse, net, tva, stripe, stripeEstime, envois, confection, source, autres, couts, benefice: net - tva - couts };
}

const somme = (l, k) => l.reduce((t, x) => t + (x[k] || 0), 0);

/* periode : « 2026-12 », « 2026 » ou « tout ». */
export function bilan(comptes, depenses, periode) {
  const dans = j => periode === 'tout' || j.startsWith(periode + '-');
  const l = comptes.filter(c => dans(c.jour)), dep = depenses.filter(d => dans(d.d));
  const actives = l.filter(c => !c.annulee), livrees = l.filter(c => c.e === 'livree');
  const delais = livrees.filter(c => c.lv).map(c => Math.max(0, Math.round((new Date(jourParis(c.lv)) - new Date(c.jour)) / 86400000)));
  const depensesTotal = somme(dep, 'm'), ca = somme(l, 'net'), tva = somme(l, 'tva');
  const benefice = somme(l, 'benefice') - depensesTotal;
  return {
    commandes: l, depenses: dep, nb: actives.length, livrees: livrees.length, annulees: l.length - actives.length, enCours: actives.length - livrees.length,
    ventes: somme(l, 'total'), rembourse: somme(l, 'rembourse'), ca, tva, stripe: somme(l, 'stripe'), envois: somme(l, 'envois'), confection: somme(l, 'confection'), autres: somme(l, 'autres'),
    depensesTotal, charges: somme(l, 'couts') + depensesTotal, benefice, marge: ca - tva > 0 ? Math.round(benefice / (ca - tva) * 100) : null,
    panier: actives.length ? Math.round(somme(actives, 'net') / actives.length) : 0,
    delai: delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null,
    sansCout: l.filter(c => c.source === 'manquant').length, stripeEstime: l.filter(c => c.stripeEstime).length,
    aRembourser: l.filter(c => c.annulee && c.net > 0).length
  };
}

/* ---------- Relevé Stripe ---------- */

const objetOuNull = x => x && typeof x === 'object' ? x : null;
/* Frais réels, remboursement et moyen de paiement d'une session (payment_intent.latest_charge.balance_transaction développé). */
function montantsStripe(s) {
  const pi = objetOuNull(s.payment_intent), ch = pi && objetOuNull(pi.latest_charge), bt = ch && objetOuNull(ch.balance_transaction);
  return { frais: bt ? bt.fee : null, rembourse: ch ? ch.amount_refunded || 0 : 0, moyen: ch && ch.payment_method_details ? ch.payment_method_details.type || '' : '' };
}
const MOYENS = { card: 'carte', klarna: 'Klarna', link: 'Link', paypal: 'PayPal', sepa_debit: 'prélèvement', bancontact: 'Bancontact', ideal: 'iDEAL', alma: 'Alma', billie: 'Billie', scalapay: 'Scalapay' };

/* À l'ouverture d'une fiche : va chercher ce qui manque encore (vrais frais Stripe, prix d'une étiquette Boxtal). */
export async function completerMontants(env, stripe, c) {
  let change = false;
  if (c.total > 0 && env.STRIPE_SECRET_KEY && (!c.stripe || c.stripe.frais == null || c.stripe.moyen == null)) {
    try {
      const m = montantsStripe(await stripe(env, 'GET', `checkout/sessions/${encodeURIComponent(c.session)}?expand[]=payment_intent.latest_charge.balance_transaction`));
      if (m.frais != null) { c.stripe = { ...m, date: new Date().toISOString() }; change = true; }
    } catch (e) { console.error('frais Stripe', c.numero, e.message); }
  }
  if (etiquette.configuree(env)) for (const x of [c.etiquette, c.envoi, ...(c.boxtalMain || [])]) {
    if (!x || !x.id || x.statut === 'annulee' || x.prixHT != null) continue;
    try { const p = await etiquette.prixCommande(env, x.id); if (p != null) { x.prixHT = p; change = true; } } catch (e) { console.error('prix Boxtal', c.numero, e.message); }
  }
  if (change) await ecrire(env, c);
  return change;
}

/* Numéros de commande Boxtal saisis sur la fiche → étiquettes avec leur prix, lu chez Boxtal. */
async function lireBoxtalMain(env, c, texte) {
  const ids = [...new Set(String(texte).toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  if (ids.length > 5) throw new Error('Cinq étiquettes Boxtal au plus par commande.');
  const res = [];
  for (const id of ids) {
    if (!/^[A-Z0-9-]{8,40}$/.test(id)) throw new Error(`« ${id.slice(0, 40)} » n’est pas un numéro de commande Boxtal.`);
    if ([c.etiquette, c.envoi].some(x => x && String(x.id).toUpperCase() === id && x.statut !== 'annulee')) throw new Error(`L’étiquette ${id} est déjà comptée automatiquement.`);
    const deja = (c.boxtalMain || []).find(x => x.id === id);
    if (deja && deja.prixHT != null) { res.push(deja); continue; }
    if (!etiquette.configuree(env)) throw new Error('Boxtal n’est pas configuré : saisissez le prix dans « Autres frais ».');
    res.push({ id, prixHT: await etiquette.prixCommande(env, id), date: new Date().toISOString() });
  }
  return res;
}

/* Vrais frais de paiement et remboursements (y compris ceux faits directement dans Stripe).
   N'écrit que les commandes dont un montant a changé. jours : profondeur du relevé. */
export async function releverStripe(env, stripe, jours) {
  const connues = new Map((await lister(env)).map(r => [r.session, r]));
  const debut = Math.floor(Date.now() / 1000) - jours * 86400;
  let changees = 0, apres = '';
  for (let n = 0; n < 20; n++) {
    const r = await stripe(env, 'GET', `checkout/sessions?limit=100&status=complete&created[gte]=${debut}&expand[]=data.payment_intent.latest_charge.balance_transaction` + (apres ? '&starting_after=' + apres : ''));
    for (const s of r.data) {
      const k = connues.get(s.id);
      if (!k) continue;
      const { frais, rembourse, moyen } = montantsStripe(s);
      if (k.z && (frais == null || k.fs === frais) && (k.rb || 0) >= rembourse) continue;
      const c = await lire(env, s.id);
      if (!c) continue;
      c.stripe = { frais: frais != null ? frais : c.stripe ? c.stripe.frais : null, rembourse, moyen, date: new Date().toISOString() };
      await ecrire(env, c);
      changees++;
    }
    if (!r.has_more || !r.data.length) break;
    apres = r.data[r.data.length - 1].id;
  }
  return changees;
}

/* ---------- Page ---------- */

const signe = c => (c < 0 ? '− ' : '') + euros(Math.abs(c));
const moins = c => c ? '− ' + euros(c) : euros(0);
const couleur = c => c < 0 ? ' class="neg"' : '';
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/* Bandeau du mois sur la liste des commandes. */
export function bandeauMois(b) {
  return `<a class="carte chiffres lien-chiffres" href="/atelier/comptes" aria-label="Voir les comptes">
<div><span class="m">Chiffre d’affaires du mois</span><b>${euros(b.ca)}</b></div>
<div><span class="m">Bénéfice du mois${b.sansCout ? ' (coûts à compléter)' : ''}</span><b${couleur(b.benefice)}>${signe(b.benefice)}</b></div>
<div><span class="m">Commandes du mois livrées</span><b>${b.livrees} / ${b.nb}</b></div></a>`;
}

/* Carte « Rentabilité » de la fiche de commande. */
export function carteRentabilite(c, reglages) {
  const k = compteCommande({ session: c.session, ...resume(c) }, reglages);
  const hab = coutHabituel(reglages, c.objet, k.jour);
  const saisi = c.couts || {}, main = c.boxtalMain || [];
  const sansPrix = [c.etiquette, c.envoi, ...main].some(x => x && x.statut !== 'annulee' && x.prixHT == null);
  return `<div class="carte" id="rentabilite"><h2>Ce que rapporte cette commande</h2><dl class="compte">
<dt>Payé par le client</dt><dd>${euros(k.total)}</dd>
${k.rembourse ? `<dt>Remboursé</dt><dd>${moins(k.rembourse)}</dd>` : ''}
${k.tva ? `<dt>TVA</dt><dd>${moins(k.tva)}</dd>` : ''}
<dt>Frais Stripe${k.stripeEstime ? ' (estimés)' : c.stripe && c.stripe.moyen ? ` (${echap(MOYENS[c.stripe.moyen] || c.stripe.moyen)})` : ''}</dt><dd>${moins(k.stripe)}</dd>
<dt>Étiquettes Boxtal${reglages.tva ? ' (HT)' : ' (TTC)'}</dt><dd>${sansPrix ? '<span class="badge alerte">prix en attente</span>' : moins(k.envois)}</dd>
<dt>Couturière${k.source === 'habituel' ? ' (coût habituel)' : ''}</dt><dd>${k.source === 'manquant' ? '<span class="badge alerte">à renseigner</span>' : moins(k.confection)}</dd>
${k.autres ? `<dt>Autres frais</dt><dd>${moins(k.autres)}</dd>` : ''}
<dt class="total">Bénéfice${k.source === 'manquant' ? ' provisoire' : ''}</dt><dd class="total"><b${couleur(k.benefice)}>${signe(k.benefice)}</b></dd></dl>
<details${k.source === 'manquant' ? ' open' : ''}><summary class="lien-resume">Renseigner les coûts</summary>
<form method="post" action="/atelier/couts" style="margin-top:12px"><input type="hidden" name="c" value="${echap(c.session)}">
<label>Prix de la couturière, pour toute la commande (€)<input type="text" name="confection" inputmode="decimal" autocomplete="off" value="${champMontant(saisi.confection)}" placeholder="${hab != null ? 'Vide = coût habituel, ' + champMontant(hab * k.q) : 'ex. 35'}"></label>
<label>Étiquette achetée sur le site de Boxtal : son numéro de commande<input type="text" name="boxtal" autocomplete="off" autocapitalize="characters" maxlength="200" value="${echap(main.map(x => x.id).join(' '))}" placeholder="ex. 2440000000MONR4IA8FR"></label>
<p class="m" style="margin:0">Le prix est lu chez Boxtal. Laissez vide pour une étiquette créée depuis l’atelier ou par le client : elle est comptée seule.</p>
<label>Autres frais : envoi sans Boxtal, fournitures, retouche… (€)<input type="text" name="autres" inputmode="decimal" autocomplete="off" value="${champMontant(saisi.autres)}" placeholder="0"></label>
<button class="sec">Enregistrer les coûts</button></form></details></div>`;
}

export function pageComptes(comptes, depenses, reglages, periode, qui, message, erreur) {
  const b = bilan(comptes, depenses, periode);
  const aujourdhui = jourParis(), mois = aujourdhui.slice(0, 7), annee = aujourdhui.slice(0, 4);
  const precedent = jourParis(new Date(mois + '-01T12:00:00Z').getTime() - 86400000).slice(0, 7);
  const onglets = [[mois, 'Ce mois-ci'], [precedent, 'Mois dernier'], [annee, 'Année ' + annee], ['tout', 'Depuis le début']];
  if (!onglets.some(([k]) => k === periode)) onglets.push([periode, periode.length === 7 ? nomMois(periode) : 'Année ' + periode]);
  const nomPeriode = periode === 'tout' ? 'Depuis le début' : periode.length === 7 ? nomMois(periode) : 'Année ' + periode;
  const p = encodeURIComponent(periode);
  const cache = `<input type="hidden" name="p" value="${echap(periode)}">`;

  const rappels = [
    b.sansCout ? `${pluriel(b.sansCout, 'commande')} sans prix de couturière : le bénéfice affiché est trop élevé. Indiquez vos <a href="#reglages">coûts habituels par pièce</a>, ou le coût réel sur chaque commande.` : '',
    b.aRembourser ? `${pluriel(b.aRembourser, 'commande annulée').replace('commande annulées', 'commandes annulées')} sans remboursement enregistré : l’argent est encore compté ici.` : '',
    b.stripeEstime ? `Frais Stripe estimés pour ${pluriel(b.stripeEstime, 'commande')} : les vrais montants arrivent dans l’heure, ou avec « Actualiser depuis Stripe ».` : ''
  ].filter(Boolean);

  const ligne = (nom, val, cls = '') => `<dt${cls}>${nom}</dt><dd${cls}>${val}</dd>`;
  const detail = `<div class="carte or"><h2>Du chiffre d’affaires au bénéfice</h2><dl class="compte">
${ligne('Ventes encaissées', euros(b.ventes))}${ligne('Remboursements', moins(b.rembourse))}
${ligne('<b>Chiffre d’affaires</b>', `<b>${euros(b.ca)}</b>`, ' class="total"')}
${reglages.tva ? ligne(`TVA à reverser (${reglages.tva} %)`, moins(b.tva)) : ''}
${ligne('Couturière', moins(b.confection))}${ligne('Étiquettes d’envoi (Boxtal)', moins(b.envois))}${ligne('Frais Stripe', moins(b.stripe))}
${b.autres ? ligne('Autres frais sur les commandes', moins(b.autres)) : ''}${ligne('Autres dépenses', moins(b.depensesTotal))}
${ligne('<b>Bénéfice</b>', `<b${couleur(b.benefice)}>${signe(b.benefice)}</b>`, ' class="total"')}</dl>
<p class="m" style="margin:0">Avant impôts et cotisations.${reglages.tva ? ' Montants hors TVA après la ligne TVA.' : ' Sans TVA : si la société la facture, changez-le dans les réglages.'}</p></div>`;

  const travail = `<div class="carte"><h2>Le travail</h2><dl class="compte">
${ligne('Commandes', b.nb)}${ligne('Livrées, travail terminé', `<span class="badge ok">${b.livrees}</span>`)}${ligne('Encore à finir ou à livrer', b.enCours)}
${b.annulees ? ligne('Annulées', b.annulees) : ''}${ligne('Panier moyen', euros(b.panier))}${ligne('Délai moyen, du paiement à la livraison', b.delai == null ? '—' : pluriel(b.delai, 'jour'))}</dl></div>`;

  const objets = [...new Set(b.commandes.map(c => c.o))].map(o => {
    const l = b.commandes.filter(c => c.o === o), act = l.filter(c => !c.annulee);
    return { nom: NOMS[o] || 'Souvenir', pieces: act.reduce((t, c) => t + (c.q || 1), 0), ca: somme(l, 'net'), benefice: somme(l, 'benefice') };
  }).sort((x, y) => y.ca - x.ca);
  const parObjet = objets.length ? `<div class="carte"><h2>Par souvenir</h2><div class="tableau"><table><thead><tr><th>Souvenir</th><th class="n">Pièces</th><th class="n">CA</th><th class="n">Bénéfice</th></tr></thead><tbody>
${objets.map(o => `<tr><td>${echap(o.nom)}</td><td class="n">${o.pieces}</td><td class="n">${euros(o.ca)}</td><td class="n"><span${couleur(o.benefice)}>${signe(o.benefice)}</span></td></tr>`).join('')}</tbody></table></div><p class="m" style="margin:0">Avant les autres dépenses (publicité, matériel…).</p></div>` : '';

  const listeMois = [...new Set([...comptes.map(c => c.jour), ...depenses.map(d => d.d)].map(j => j.slice(0, 7)))].sort().reverse().filter(m => periode.length !== 4 || periode === 'tout' || m.startsWith(periode));
  const parMois = listeMois.length ? `<div class="carte"><h2>Mois par mois</h2><div class="tableau"><table><thead><tr><th>Mois</th><th class="n">Livrées</th><th class="n">CA</th><th class="n">Dépenses</th><th class="n">Bénéfice</th></tr></thead><tbody>
${listeMois.map(m => { const x = bilan(comptes, depenses, m); return `<tr${m === periode ? ' class="ici"' : ''}><td><a href="/atelier/comptes?p=${m}">${echap(nomMois(m))}</a></td><td class="n">${x.livrees} / ${x.nb}</td><td class="n">${euros(x.ca)}</td><td class="n">${euros(x.charges)}</td><td class="n"><span${couleur(x.benefice)}>${signe(x.benefice)}</span></td></tr>`; }).join('')}</tbody></table></div></div>` : '';

  const cmds = [...b.commandes].sort((x, y) => String(y.d).localeCompare(String(x.d)));
  const parCommande = `<div class="carte"><h2>Commandes</h2>${cmds.length ? `<div class="tableau"><table><thead><tr><th>Commande</th><th class="n">Encaissé</th><th class="n large">Coûts</th><th class="n">Bénéfice</th></tr></thead><tbody>
${cmds.map(c => `<tr><td><a href="/atelier/commande?c=${encodeURIComponent(c.session)}">${echap(c.n)}</a><br><span class="m">${echap(NOMS[c.o] || 'Souvenir')}${c.q > 1 ? ' × ' + c.q : ''} · ${echap(c.nom || '—')}</span><br>${c.e === 'livree' ? `<span class="badge ok">Livrée${c.lv ? ' le ' + echap(dateCourte(jourParis(c.lv))) : ''}</span>` : `<span class="badge">${echap(c.e === 'annulee' ? 'Annulée' : (ETAPES[c.e] || {}).atelier || c.e)}</span>`}</td>
<td class="n">${euros(c.net)}</td><td class="n large">${euros(c.couts + c.tva)}</td><td class="n"><span${couleur(c.benefice)}>${signe(c.benefice)}</span>${c.source === 'manquant' ? '<br><span class="neg" style="font-size:12px">coût à compléter</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="m" style="margin:0">Aucune commande sur cette période.</p>'}</div>`;

  const carteDepenses = `<div class="carte" id="depenses"><h2>Autres dépenses</h2>
${b.depenses.length ? `<div class="tableau"><table><tbody>${b.depenses.map(d => `<tr><td>${echap(d.l || CATEGORIES[d.c] || 'Dépense')}<br><span class="m">${echap(dateCourte(d.d))} · ${echap(CATEGORIES[d.c] || 'Autre')}</span></td><td class="n">${euros(d.m)}</td>
<td class="n"><form method="post" action="/atelier/comptes/supprimer" onsubmit="return confirm('Supprimer cette dépense ?')">${cache}<input type="hidden" name="cle" value="${echap(d.cle)}"><button class="mini" aria-label="Supprimer ${echap(d.l || CATEGORIES[d.c] || 'la dépense')}">Supprimer</button></form></td></tr>`).join('')}</tbody></table></div>` : '<p class="m" style="margin:0">Rien de saisi sur cette période. Publicité, machine, cartons… Pas les étiquettes Boxtal ni les frais Stripe : ils sont déjà comptés. Pas non plus la couturière, comptée sur chaque commande.</p>'}
<details${message || b.depenses.length ? '' : ' open'}><summary class="lien-resume">Ajouter une dépense</summary><form method="post" action="/atelier/comptes/depense" style="margin-top:12px">${cache}
<label>Montant (€${reglages.tva ? ', hors TVA' : ''})<input type="text" name="montant" inputmode="decimal" required autocomplete="off" placeholder="ex. 45,90"></label>
<label>Quoi<input type="text" name="libelle" maxlength="100" autocomplete="off" placeholder="ex. Cartons et papier de soie"></label>
<label>Catégorie<select name="categorie">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}">${echap(v)}</option>`).join('')}</select></label>
<label>Date<input type="date" name="date" required max="${aujourdhui}" value="${aujourdhui}"></label>
<button>Ajouter la dépense</button></form></details></div>`;

  const actuels = reglages.couts.length ? reglages.couts[reglages.couts.length - 1].valeurs : {};
  const carteReglages = `<details class="carte" id="reglages"${reglages.couts.length ? '' : ' open'}><summary>Réglages : coûts habituels et TVA</summary><form method="post" action="/atelier/comptes/reglages">${cache}
<p class="m" style="margin:0">Le prix habituel de la couturière (ou de l’artisan) par pièce. Appliqué à chaque commande tant que vous n’y indiquez pas un coût précis.</p>
<div class="deux">${Object.entries(NOMS).map(([k, v]) => `<label>${echap(v)} (€ par pièce)<input type="text" name="cout_${k}" inputmode="decimal" autocomplete="off" value="${champMontant(actuels[k])}" placeholder="non renseigné"></label>`).join('')}</div>
${reglages.couts.length ? '<label class="case"><input type="checkbox" name="passe" value="oui"> Appliquer aussi aux commandes déjà passées (sinon, à partir d’aujourd’hui)</label>' : ''}
<label>TVA<select name="tva"><option value="0"${reglages.tva ? '' : ' selected'}>Pas de TVA facturée (franchise en base)</option><option value="20"${reglages.tva ? ' selected' : ''}>TVA à 20 % incluse dans les prix</option></select></label>
<button>Enregistrer les réglages</button></form></details>`;

  return page('Comptes', `${navigation('comptes')}
<div class="entete-liste"><h1>Comptes</h1><span class="m">${echap(nomPeriode)}</span></div>
${message ? `<p class="${erreur ? 'err' : 'msg'}" role="status">${echap(message)}</p>` : ''}
<nav class="onglets" aria-label="Période">${onglets.map(([k, n]) => `<a href="/atelier/comptes?p=${k}" class="${k === periode ? 'actif' : ''}"${k === periode ? ' aria-current="page"' : ''}>${echap(n)}</a>`).join('')}</nav>
<div class="carte chiffres quatre">
<div><span class="m">Chiffre d’affaires</span><b>${euros(b.ca)}</b></div>
<div><span class="m">Dépenses${reglages.tva ? ' (hors TVA)' : ''}</span><b>${euros(b.charges)}</b></div>
<div><span class="m">Bénéfice${b.marge != null ? ` · ${b.marge} %` : ''}</span><b${couleur(b.benefice)}>${signe(b.benefice)}</b></div>
<div><span class="m">Livrées</span><b>${b.livrees} / ${b.nb}</b></div></div>
${rappels.length ? `<div class="carte rappels"><h2>À savoir</h2><ul>${rappels.map(r => `<li>${r}</li>`).join('')}</ul></div>` : ''}
<div class="grille"><div class="colonne">${detail}${parObjet}</div><div class="colonne">${travail}${carteDepenses}</div></div>
${parMois}${parCommande}${carteReglages}
<div class="carte outil"><p><b>Pour le comptable</b><br><span class="m">Commandes et dépenses de la période, à ouvrir dans Excel.</span></p><a class="bouton sec" href="/atelier/comptes/export?p=${p}">Télécharger le tableau</a></div>
<div class="carte outil"><p><b>Frais et remboursements Stripe</b><br><span class="m">Relevés chaque heure. À utiliser après un remboursement fait dans Stripe.</span></p><form method="post" action="/atelier/comptes/stripe">${cache}<button class="sec">Actualiser depuis Stripe</button></form></div>`, qui);
}

/* Tableau pour Excel (français : point-virgule, virgule décimale). */
export function exportCsv(comptes, depenses, periode) {
  const b = bilan(comptes, depenses, periode);
  const n = c => (c / 100).toFixed(2).replace('.', ',');
  // Un texte saisi par un client ne doit jamais devenir une formule dans Excel.
  const t = s => { s = String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' '); return '"' + (/^\s*[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
  const lignes = [['Type', 'Date', 'Numéro', 'Libellé', 'Client', 'État', 'Livrée le', 'Encaissé', 'Remboursé', 'TVA', 'Frais Stripe', 'Envois', 'Couturière', 'Autres frais', 'Dépense', 'Bénéfice', 'Remarque'].map(t).join(';')];
  for (const c of [...b.commandes].sort((x, y) => String(x.d).localeCompare(String(y.d))))
    lignes.push([t('Commande'), t(c.jour), t(c.n), t((NOMS[c.o] || 'Souvenir') + (c.q > 1 ? ' × ' + c.q : '')), t(c.nom), t((ETAPES[c.e] || {}).client || c.e), t(c.lv ? jourParis(c.lv) : ''),
      n(c.total), n(c.rembourse), n(c.tva), n(c.stripe), n(c.envois), n(c.confection), n(c.autres), '', n(c.benefice),
      t([c.stripeEstime ? 'frais Stripe estimés' : '', c.source === 'manquant' ? 'prix de la couturière non renseigné' : c.source === 'habituel' ? 'prix habituel de la couturière' : ''].filter(Boolean).join(', '))].join(';'));
  for (const d of [...b.depenses].reverse()) lignes.push([t('Dépense'), t(d.d), '', t(d.l || CATEGORIES[d.c]), '', t(CATEGORIES[d.c] || 'Autre'), '', '', '', '', '', '', '', '', n(d.m), n(-d.m), ''].join(';'));
  return '\ufeff' + lignes.join('\r\n') + '\r\n';
}

/* ---------- Routes (déjà réservées à la direction par commandes.js) ---------- */

export const periodeValide = p => /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(p || '') || p === 'tout' ? p : jourParis().slice(0, 7);

export async function route(req, env, url, { qui, stripe, pageHtml, redirection }) {
  if (req.method === 'GET') {
    const periode = periodeValide(url.searchParams.get('p'));
    if (url.pathname !== '/atelier/comptes' && url.pathname !== '/atelier/comptes/export') return null;
    const [cmds, depenses, reglages] = await Promise.all([commandesComptables(env), listerDepenses(env), lireReglages(env)]);
    const comptes = cmds.map(r => compteCommande(r, reglages));
    if (url.pathname === '/atelier/comptes/export')
      return new Response(exportCsv(comptes, depenses, periode), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="Lignee-comptes-${periode}.csv"`, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    const err = url.searchParams.get('err');
    return pageHtml(pageComptes(comptes, depenses, reglages, periode, qui, err || url.searchParams.get('ok') || '', !!err));
  }
  if (req.method !== 'POST') return null;
  const f = Object.fromEntries(await req.formData());
  if (url.pathname === '/atelier/couts') {
    const c = await lire(env, f.c);
    if (!c) return redirection('/atelier');
    const retour = `/atelier/commande?c=${encodeURIComponent(c.session)}`;
    try {
      const main = f.boxtal === undefined ? c.boxtalMain : await lireBoxtalMain(env, c, f.boxtal);
      if (main) c.boxtalMain = main;
      c.couts = { confection: lireMontant(f.confection, 'Le prix de la couturière'), autres: lireMontant(f.autres, 'Le montant des autres frais'), date: new Date().toISOString(), par: qui };
      await ecrire(env, c);
      return redirection(retour + '&ok=' + encodeURIComponent('Coûts enregistrés.'));
    } catch (e) { return redirection(retour + '&err=' + encodeURIComponent(e.message)); }
  }
  const vers = (periode, cle, texte) => redirection(`/atelier/comptes?p=${encodeURIComponent(periode)}&${cle}=${encodeURIComponent(texte)}`);
  const periode = periodeValide(f.p);
  try {
    if (url.pathname === '/atelier/comptes/depense') {
      const montant = lireMontant(f.montant);
      if (!montant) throw new Error('Indiquez le montant de la dépense.');
      if (!dateValide(f.date) || f.date > jourParis()) throw new Error('La date de la dépense n’est pas valable.');
      const l = String(f.libelle || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 100);
      await env.AVIS.put(`dep:${f.date}:${crypto.randomUUID().slice(0, 13)}`, '1', { metadata: { d: f.date, m: montant, c: Object.prototype.hasOwnProperty.call(CATEGORIES, f.categorie) ? f.categorie : 'autre', l } });
      return vers(periode === 'tout' || f.date.startsWith(periode) ? periode : f.date.slice(0, 7), 'ok', `Dépense de ${euros(montant)} ajoutée. Elle peut mettre une minute à s’afficher.`);
    }
    if (url.pathname === '/atelier/comptes/supprimer') {
      if (!/^dep:\d{4}-\d{2}-\d{2}:[a-f0-9-]{13}$/.test(f.cle || '')) throw new Error('Dépense introuvable.');
      await env.AVIS.delete(f.cle);
      return vers(periode, 'ok', 'Dépense supprimée. La liste peut mettre une minute à se mettre à jour.');
    }
    if (url.pathname === '/atelier/comptes/reglages') {
      const r = await lireReglages(env), valeurs = {};
      for (const k of Object.keys(NOMS)) { const v = lireMontant(f['cout_' + k], `Le coût « ${NOMS[k]} »`); if (v != null) valeurs[k] = v; }
      const avant = r.couts.length ? r.couts[r.couts.length - 1].valeurs : {};
      const change = Object.keys(NOMS).some(k => avant[k] !== valeurs[k]);
      const depuis = jourParis();
      if (f.passe === 'oui' || !r.couts.length) r.couts = Object.keys(valeurs).length ? [{ depuis: TOUJOURS, valeurs }] : [];
      else if (change) {
        const dernier = r.couts[r.couts.length - 1];
        if (dernier.depuis === depuis) dernier.valeurs = valeurs; else r.couts.push({ depuis, valeurs });
      }
      r.tva = f.tva === '20' ? 20 : 0;
      await env.AVIS.put('compta:reglages', JSON.stringify(r));
      return vers(periode, 'ok', 'Réglages enregistrés. Ils peuvent mettre une minute à s’appliquer.');
    }
    if (url.pathname === '/atelier/comptes/stripe') {
      const n = await releverStripe(env, stripe, 730);
      return vers(periode, 'ok', n ? `${pluriel(n, 'commande')} mise${n > 1 ? 's' : ''} à jour depuis Stripe.` : 'Tout est déjà à jour.');
    }
  } catch (e) { return vers(periode, 'err', e.message); }
  return null;
}
