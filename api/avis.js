/* Lignée · avis clients vérifiés.

   Seul un client dont la commande Lignée est payée peut laisser un avis : le lien personnel
   https://maison-lignee.fr/avis?c=<session Stripe> est vérifié chez Stripe à chaque fois. Un avis par commande.

   Parcours :
   1. Invitation : chaque jour (cron du Worker), e-mail « Votre avis » aux clients dont le paiement date de
      DELAI_INVITATION_JOURS jours. Une seule invitation par commande, jamais de relance.
   2. Le client note (1 à 5) et écrit son avis sur la page avis.html. Publication immédiate, sans tri des notes.
   3. Lignée reçoit chaque avis par e-mail, avec un lien privé pour répondre publiquement ou masquer l'avis
      (motifs listés sur la page avis.html ; l'auteur est prévenu par e-mail du motif).

   Stockage : Cloudflare KV (liaison AVIS). Clés :
     avis:<numéro LS-…>     avis complet (dont e-mail et jeton de gestion, jamais publiés)
     public                 avis publiés et moyennes, servis par GET /avis
     invitation:<numéro>    date d'envoi de l'invitation */

import { prenom, REPONSE } from './mail.js';

export const DELAI_INVITATION_JOURS = 30;
const SITE = 'https://maison-lignee.fr';
const API = 'https://lignee-paiement.muddy-fog-dddb.workers.dev';
const EXPEDITEUR_AVIS = 'Lignée <commande@maison-lignee.fr>';
const ID_SESSION = /^cs_(live|test)_[A-Za-z0-9]+$/;

export const NOMS = {
  doudou: 'Doudou souvenir', coussin: 'Coussin souvenir', cadre: 'Cadre tissu et photo',
  boite: 'Boîte à souvenirs', bijou: 'Bijou empreinte', plaque: 'Plaque gravée'
};
export const MOTIFS = {
  injure: 'Propos injurieux, diffamatoires ou discriminatoires',
  personnel: 'Données personnelles d’un tiers (nom complet, adresse, téléphone…)',
  hors_sujet: 'Sans rapport avec la commande ou le souvenir reçu',
  publicite: 'Publicité, lien ou contenu promotionnel',
  auteur: 'Retrait demandé par l’auteur'
};

export const echap = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const propre = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const aleatoire = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

/* Nom affiché proposé : « Marie D. » à partir du nom saisi au paiement. */
export function nomAffiche(nom) {
  const p = prenom(nom);
  if (!p) return '';
  const parts = String(nom || '').trim().split(/\s+/);
  const init = parts.length > 1 ? parts[parts.length - 1].charAt(0).toUpperCase() : '';
  return p + (/^\p{L}$/u.test(init) ? ' ' + init + '.' : '');
}

/* Lecture et vérification d'une commande chez Stripe. */
export async function lireCommande(stripe, env, id) {
  if (!ID_SESSION.test(id || '')) throw new Error('Lien invalide');
  const s = await stripe(env, 'GET', 'checkout/sessions/' + id);
  const numero = String(s.client_reference_id || '');
  if (!numero.startsWith('LS-')) throw new Error('Commande introuvable');
  if (s.status !== 'complete' || !['paid', 'no_payment_required'].includes(s.payment_status)) throw new Error('Commande non payée');
  const objet = (s.metadata && s.metadata.objet) || '';
  return {
    session: s.id, numero, objet, objetNom: NOMS[objet] || 'Souvenir',
    nom: (s.customer_details && s.customer_details.name) || '',
    email: (s.customer_details && s.customer_details.email) || s.customer_email || '',
    date: new Date(s.created * 1000).toISOString()
  };
}

/* Partie publiée d'un avis : rien de personnel au-delà du nom affiché et de la ville. */
export function versPublic(a) {
  return {
    ref: a.ref, objet: a.objet, objetNom: a.objetNom, note: a.note, titre: a.titre, texte: a.texte,
    auteur: a.auteur, ville: a.ville, date: a.date, dateCommande: a.dateCommande.slice(0, 7),
    reponse: a.reponse ? { texte: a.reponse.texte, date: a.reponse.date } : null
  };
}

export function synthese(liste) {
  const publies = liste.filter(a => a.statut === 'publie').sort((x, y) => y.date.localeCompare(x.date));
  const stats = l => {
    const repartition = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    l.forEach(a => { repartition[a.note]++; });
    const moyenne = l.length ? Math.round(l.reduce((t, a) => t + a.note, 0) / l.length * 10) / 10 : 0;
    return { total: l.length, moyenne, repartition };
  };
  const parObjet = {};
  for (const o of Object.keys(NOMS)) {
    const l = publies.filter(a => a.objet === o);
    if (l.length) parObjet[o] = stats(l);
  }
  return { ...stats(publies), parObjet, avis: publies.map(versPublic), maj: new Date().toISOString() };
}

/* Recalcule la liste publique à partir de tous les avis enregistrés. */
export async function republier(env) {
  const liste = [];
  let curseur;
  do {
    const r = await env.AVIS.list({ prefix: 'avis:', cursor: curseur });
    for (const k of r.keys) {
      const a = await env.AVIS.get(k.name, 'json');
      if (a) liste.push(a);
    }
    curseur = r.list_complete ? null : r.cursor;
  } while (curseur);
  const s = synthese(liste);
  await env.AVIS.put('public', JSON.stringify(s));
  return s;
}

/* Contrôle du formulaire envoyé par le client. */
export function verifierSaisie(d) {
  const note = Math.floor(Number(d.note));
  if (!(note >= 1 && note <= 5)) throw new Error('Choisissez une note de 1 à 5 étoiles.');
  const texte = propre(d.texte, 2000);
  if (texte.length < 15) throw new Error('Votre avis est un peu court : quelques mots de plus nous aideraient.');
  const auteur = propre(d.auteur, 40).replace(/\s+/g, ' ');
  if (auteur.length < 2) throw new Error('Indiquez le nom à afficher (votre prénom suffit).');
  if (!d.consentement) throw new Error('Merci d’accepter la publication de votre avis.');
  return { note, titre: propre(d.titre, 90).replace(/\s+/g, ' '), texte, auteur, ville: propre(d.ville, 40).replace(/\s+/g, ' ') };
}

/* ---------- E-mails ---------- */

const NUIT = '#1B2A41', OR = '#B89B5E', OR_TEXTE = '#7D6431', IVOIRE = '#F5F1E8', BLANC = '#FBF9F4', LIGNE = '#D9D0BE', ARDOISE = '#5B6472';
const SERIF = "'Cormorant Garamond', Garamond, Georgia, 'Times New Roman', serif";
const SANS = "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif";

export function gabarit(titrePage, preentete, corps) {
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${echap(titrePage)}</title>
<style>@media (max-width:620px){.carte{padding:32px 22px !important;}.titre{font-size:30px !important;line-height:36px !important;}.etoile{font-size:30px !important;padding:0 2px !important;}}</style>
</head><body style="margin:0;padding:0;background:${IVOIRE};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${IVOIRE};">${echap(preentete)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${IVOIRE};"><tr><td align="center" style="padding:32px 12px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td align="center" style="padding:8px 0 28px;"><a href="${SITE}" style="text-decoration:none;"><img src="${SITE}/images/logo-lignee.png" width="170" alt="Lignée" style="display:block;width:170px;max-width:170px;height:auto;border:0;"></a></td></tr>
<tr><td class="carte" style="background:${BLANC};border:1px solid ${LIGNE};border-top:3px solid ${OR};padding:44px 48px;">${corps}</td></tr>
<tr><td align="center" style="padding:26px 24px 0;font-family:${SANS};font-size:12px;line-height:19px;color:${ARDOISE};">
<p style="margin:0 0 8px;font-family:${SERIF};font-size:16px;font-style:italic;color:${OR_TEXTE};">Ce qui compte se transmet.</p>
<p style="margin:0;"><a href="${SITE}" style="color:${ARDOISE};">maison-lignee.fr</a> &middot; <a href="mailto:${REPONSE}" style="color:${ARDOISE};">${REPONSE}</a></p>
</td></tr></table></td></tr></table></body></html>`;
}
export const p = (t, marge = 14) => `<p style="margin:0 0 ${marge}px;font-family:${SANS};font-size:15px;line-height:24px;color:${ARDOISE};">${t}</p>`;
export const surtitre = t => `<p style="margin:0 0 10px;font-family:${SANS};font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${OR_TEXTE};">${t}</p>`;
export const titre = t => `<h1 class="titre" style="margin:0 0 22px;font-family:${SERIF};font-size:34px;line-height:40px;font-weight:500;color:${NUIT};">${t}</h1>`;
export const bouton = (href, t) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 26px;"><tr><td style="background:${NUIT};border-radius:999px;"><a href="${href}" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:15px;font-weight:600;color:${IVOIRE};text-decoration:none;border-radius:999px;">${t}</a></td></tr></table>`;
export const signature = `<p style="margin:28px 0 0;font-family:${SERIF};font-size:19px;line-height:26px;font-style:italic;color:${NUIT};">Avec toute notre attention,<br>La maison Lignée</p>`;

export function lienAvis(session, note) {
  return `${SITE}/avis?c=${encodeURIComponent(session)}${note ? '&note=' + note : ''}#donner`;
}

export function mailInvitation(c) {
  const pr = prenom(c.nom);
  const etoiles = [1, 2, 3, 4, 5].map(n => `<td align="center"><a class="etoile" href="${lienAvis(c.session, n)}" title="${n} étoile${n > 1 ? 's' : ''} sur 5" style="display:inline-block;padding:0 4px;font-family:Arial,sans-serif;font-size:36px;line-height:40px;color:${OR};text-decoration:none;">&#9733;</a></td>`).join('');
  const html = gabarit('Votre avis compte · Lignée', `Comment trouvez-vous votre ${c.objetNom.toLowerCase()} ? Une minute suffit.`,
    surtitre('Votre avis') +
    titre(`Bonjour${pr ? ' ' + echap(pr) : ''}, comment trouvez-vous votre ${echap(c.objetNom.toLowerCase())}&nbsp;?`) +
    p(`Vous nous avez confié ses vêtements, et nous en mesurons la valeur. Si vous avez reçu votre souvenir, votre avis aiderait d’autres familles à franchir le pas, et nous aide, nous, à faire encore mieux.`) +
    p(`Une minute suffit. Touchez une étoile pour commencer&nbsp;:`, 10) +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;"><tr>${etoiles}</tr></table>` +
    bouton(lienAvis(c.session), 'Donner mon avis') +
    p(`Pas encore reçu votre souvenir&nbsp;? Gardez cet e-mail&nbsp;: le lien reste valable. Et si quelque chose ne va pas, <strong style="color:${NUIT};font-weight:600;">répondez simplement à cet e-mail</strong>, une personne de la maison s’en occupe.`) +
    p(`<span style="font-size:13px;">Commande ${echap(c.numero)}. Seuls nos clients peuvent laisser un avis, et tous les avis sont publiés, quelle que soit la note. Nous ne vous relancerons pas.</span>`, 0) +
    signature);
  const texte = [
    `Bonjour${pr ? ' ' + pr : ''},`, '',
    `Comment trouvez-vous votre ${c.objetNom.toLowerCase()} ?`, '',
    'Si vous avez reçu votre souvenir, votre avis aiderait d’autres familles à franchir le pas. Une minute suffit :',
    lienAvis(c.session), '',
    'Pas encore reçu votre souvenir ? Gardez cet e-mail : le lien reste valable. Si quelque chose ne va pas, répondez simplement à cet e-mail.', '',
    `Commande ${c.numero}. Tous les avis sont publiés, quelle que soit la note. Nous ne vous relancerons pas.`, '',
    'Avec toute notre attention,', 'La maison Lignée', `${SITE} · ${REPONSE}`
  ].join('\n');
  return { to: [c.email], subject: `Votre ${c.objetNom.toLowerCase()} vous plaît-il ? · Lignée`, html, text: texte, tag: 'invitation_avis' };
}

export function lienGestion(a) {
  return `${API}/avis/gerer?n=${encodeURIComponent(a.numero)}&t=${a.jeton}`;
}

const etoilesTexte = n => '★'.repeat(n) + '☆'.repeat(5 - n);

export function mailNouvelAvis(a) {
  const html = gabarit('Nouvel avis · Lignée', `${etoilesTexte(a.note)} ${a.auteur} · ${a.objetNom}`,
    surtitre('Nouvel avis publié') +
    titre(`<span style="color:${OR};letter-spacing:2px;">${etoilesTexte(a.note)}</span><br>${echap(a.titre || a.objetNom)}`) +
    p(echap(a.texte).replace(/\n/g, '<br>')) +
    p(`<strong style="color:${NUIT};">${echap(a.auteur)}</strong>${a.ville ? ', ' + echap(a.ville) : ''} · ${echap(a.objetNom)} · commande ${echap(a.numero)} · ${echap(a.email)}`) +
    bouton(lienGestion(a), 'Répondre ou masquer') +
    p(`<span style="font-size:13px;">Ce lien est privé : ne le transférez pas. Un avis ne se masque que pour l’un des motifs affichés sur la page des avis ; une note basse ne l’est jamais.</span>`, 0));
  const text = `${etoilesTexte(a.note)} ${a.titre}\n\n${a.texte}\n\n${a.auteur}${a.ville ? ', ' + a.ville : ''} · ${a.objetNom} · ${a.numero} · ${a.email}\n\nRépondre ou masquer : ${lienGestion(a)}`;
  return { to: [REPONSE], reply_to: a.email || undefined, subject: `Nouvel avis ${etoilesTexte(a.note)} · ${a.objetNom} · ${a.auteur}`, html, text, tag: 'nouvel_avis' };
}

export function mailAvisMasque(a) {
  const pr = prenom(a.nom) || a.auteur;
  const motif = MOTIFS[a.motif] || 'Non conforme à nos règles de publication';
  const html = gabarit('Votre avis · Lignée', 'À propos de votre avis sur Lignée',
    surtitre('Votre avis') + titre(`Bonjour ${echap(pr)},`) +
    p(`Votre avis sur votre ${echap(a.objetNom.toLowerCase())} n’est plus affiché sur notre site, pour le motif suivant&nbsp;: <strong style="color:${NUIT};font-weight:600;">${echap(motif)}</strong>.`) +
    p(`Vous pouvez en écrire un nouveau à tout moment avec ce lien&nbsp;: il sera publié tel quel s’il respecte nos <a href="${SITE}/avis#regles" style="color:${NUIT};">règles de publication</a>.`) +
    bouton(lienAvis(a.session), 'Écrire un nouvel avis') +
    p(`Une question&nbsp;? Répondez simplement à cet e-mail.`, 0) + signature);
  const text = `Bonjour ${pr},\n\nVotre avis n’est plus affiché sur notre site, pour le motif suivant : ${motif}.\n\nVous pouvez en écrire un nouveau : ${lienAvis(a.session)}\nRègles de publication : ${SITE}/avis#regles\n\nLa maison Lignée`;
  return { to: [a.email], subject: 'À propos de votre avis · Lignée', html, text, tag: 'avis_masque' };
}

export async function envoyerMail(env, m, cle) {
  if (!env.RESEND_API_KEY) return 'RESEND_API_KEY absente';
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': cle },
    body: JSON.stringify({ from: EXPEDITEUR_AVIS, to: m.to, reply_to: m.reply_to || REPONSE, subject: m.subject, html: m.html, text: m.text, tags: [{ name: 'type', value: m.tag }], attachments: m.attachments })
  });
  if (!r.ok && r.status !== 409) throw new Error('Resend ' + r.status + ' ' + (await r.text()).slice(0, 300));
  return r.status;
}

/* ---------- Page privée de gestion (servie par le Worker) ---------- */

export function pageGestion(a, message) {
  const statut = a.statut === 'publie'
    ? `<span style="color:#2F6B3F">Publié</span>`
    : `<span style="color:#9B3B2E">Masqué · ${echap(MOTIFS[a.motif] || '')}</span>`;
  const options = Object.entries(MOTIFS).map(([k, v]) => `<option value="${k}">${echap(v)}</option>`).join('');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Gérer l'avis ${echap(a.numero)} · Lignée</title>
<style>
body{margin:0;background:${IVOIRE};color:${NUIT};font:16px/1.6 ${SANS}}
main{max-width:640px;margin:0 auto;padding:32px 18px 60px;display:grid;gap:18px}
h1{font:500 30px/1.15 ${SERIF};margin:0}
.carte{background:${BLANC};border:1px solid ${LIGNE};border-top:3px solid ${OR};border-radius:6px;padding:22px;display:grid;gap:10px}
.et{color:${OR};letter-spacing:2px;font-size:20px}.m{color:${ARDOISE};font-size:14px}
textarea,select{font:inherit;width:100%;box-sizing:border-box;border:1px solid #CFC5B1;border-radius:4px;padding:10px;background:${IVOIRE}}
textarea{min-height:130px}
button{font:inherit;font-weight:600;border-radius:999px;padding:11px 22px;border:1px solid ${NUIT};background:${NUIT};color:${IVOIRE};cursor:pointer;justify-self:start}
button.sec{background:transparent;color:${NUIT}}
.msg{background:#E7EFE5;border-left:3px solid #2F6B3F;padding:10px 14px;border-radius:4px}
form{display:grid;gap:10px}
</style></head><body><main>
<p class="m" style="margin:0">Lignée · gestion privée d'un avis</p>
<h1>Avis de ${echap(a.auteur)}</h1>
${message ? `<p class="msg">${echap(message)}</p>` : ''}
<div class="carte">
<div class="et">${etoilesTexte(a.note)}</div>
${a.titre ? `<strong>${echap(a.titre)}</strong>` : ''}
<div style="white-space:pre-line">${echap(a.texte)}</div>
<div class="m">${echap(a.auteur)}${a.ville ? ', ' + echap(a.ville) : ''} · ${echap(a.objetNom)} · ${echap(a.numero)} · ${echap(a.email)}<br>Déposé le ${new Date(a.date).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} · ${statut}</div>
</div>
<form method="post" class="carte">
<input type="hidden" name="n" value="${echap(a.numero)}"><input type="hidden" name="t" value="${echap(a.jeton)}">
<strong>Réponse publique de Lignée</strong>
<span class="m">Affichée sous l'avis, signée « La maison Lignée ». Laissez vide pour retirer la réponse.</span>
<textarea name="reponse" maxlength="1500" placeholder="Merci beaucoup pour votre message…">${echap(a.reponse ? a.reponse.texte : '')}</textarea>
<button name="action" value="repondre">Enregistrer la réponse</button>
</form>
<form method="post" class="carte">
<input type="hidden" name="n" value="${echap(a.numero)}"><input type="hidden" name="t" value="${echap(a.jeton)}">
${a.statut === 'publie' ? `<strong>Masquer cet avis</strong>
<span class="m">Uniquement pour l'un de ces motifs (loi : une note basse ne justifie jamais un retrait). Le client est prévenu par e-mail du motif.</span>
<select name="motif" required>${options}</select>
<button class="sec" name="action" value="masquer">Masquer l'avis</button>` : `<strong>Republier cet avis</strong>
<button class="sec" name="action" value="publier">Republier</button>`}
</form>
</main></body></html>`;
}
