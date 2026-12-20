/* Lignée · e-mail « Merci pour votre commande », envoyé au client dès que son paiement est validé,
   avec sa facture Stripe en PDF jointe, le modèle choisi et la suite en 5 étapes.
   Envoi par Resend (https://resend.com), secret attendu : RESEND_API_KEY.
   Expéditeur : commande@maison-lignee.fr (domaine à vérifier dans Resend). Les réponses du client
   arrivent sur contact@maison-lignee.fr. */

export const EXPEDITEUR = 'Lignée <commande@maison-lignee.fr>';
export const REPONSE = 'contact@maison-lignee.fr';
const SITE = 'https://maison-lignee.fr';
const LOGO = SITE + '/images/logo-lignee.png';

const NUIT = '#1B2A41', OR = '#B89B5E', OR_TEXTE = '#7D6431', IVOIRE = '#F5F1E8', BLANC = '#FBF9F4', LIGNE = '#D9D0BE', ARDOISE = '#5B6472';
const SERIF = "'Cormorant Garamond', Garamond, Georgia, 'Times New Roman', serif";
const SANS = "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif";

const echap = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const euros = c => {
  const v = (Number(c) || 0) / 100;
  return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',')) + ' €';
};
// Prénom affichable : première partie du nom, initiale en majuscule, rien de bizarre.
export function prenom(nom) {
  const p = String(nom || '').trim().split(/\s+/)[0] || '';
  if (!/^[\p{L}'-]{2,30}$/u.test(p)) return '';
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

const MODELES = { ours: 'L’Ours', lapin: 'Le Lapin', chat: 'Le Chat', plat: 'Le Doudou plat', coeur: 'Le Cœur', idee: 'Votre idée' };
const PERSO = [['idee', 'Votre idée'], ['corps', 'Vêtement pour le corps'], ['details', 'Vêtement pour les détails'], ['broderie', 'Prénom ou date brodés'], ['garder', 'Ce que vous voulez garder']];
/* Ce que le client a choisi sur la page (modèle et personnalisation), dans l'ordre du carnet. */
export function choixClient(m) {
  const res = [];
  if (MODELES[m.modele]) res.push(['Modèle', MODELES[m.modele]]);
  for (const [cle, nom] of PERSO) if (m['perso_' + cle]) res.push([nom, m['perso_' + cle]]);
  return res;
}

/* Données utiles d'une session Stripe Checkout (avec line_items). */
export function commande(s) {
  const m = s.metadata || {};
  const lignes = ((s.line_items && s.line_items.data) || []).map(l => ({
    libelle: l.description || (l.price && l.price.product && l.price.product.name) || 'Souvenir',
    quantite: l.quantity || 1,
    montant: l.amount_total
  }));
  return {
    session: s.id || '',
    numero: s.client_reference_id || m.numero || '',
    email: (s.customer_details && s.customer_details.email) || s.customer_email || '',
    prenom: prenom(s.customer_details && s.customer_details.name),
    total: s.amount_total,
    relais: m.livraison !== 'domicile',
    lignes,
    choix: choixClient(m),
    objet: m.objet || ''
  };
}

/* Page de suivi de la commande (suivi.html), lien personnel : l'identifiant de session Stripe sert de clé,
   comme pour les avis. */
export const lienSuivi = session => `${SITE}/suivi?c=${encodeURIComponent(session)}`;

/* Délai de confection par objet, compté à partir de la réception des vêtements (CGV art. 5).
   Objet absent : délai donné par e-mail. */
export const DELAIS = { doudou: 'une semaine' };

/* Adresse où le client envoie les vêtements. Tant qu'elle est vide, l'e-mail dit « nous vous écrivons
   sous 24 h avec l'adresse ». Une fois remplie (une ligne par élément), elle est donnée directement :
   plus aucun e-mail à écrire à la main. Ex. ['Lignée · Atelier', '12 rue …', '75000 Paris']. */
export const ADRESSE_ENVOI = [];

export function etapes(c) {
  const delai = DELAIS[c.objet];
  const couture = delai ? `Comptez ${delai} après l’arrivée de ses vêtements. Des photos vous sont envoyées pendant la confection.` : 'Des photos vous sont envoyées pendant la confection.';
  const debut = c.etiquette
    ? [['Vous recevez votre étiquette prépayée', 'Quand vous êtes prêt, depuis votre page de suivi : l’envoi est offert. Déposez le colis dans n’importe quel point Mondial Relay. Nous vous envoyons une photo dès son arrivée.']]
    : ADRESSE_ENVOI.length
    ? [['Vous nous envoyez ses vêtements', 'Quand vous êtes prêt, à l’adresse ci-dessous, en envoi suivi. Répondez à cet e-mail avec le numéro de suivi : nous vous envoyons une photo dès leur arrivée.']]
    : [['Nous vous écrivons', 'Sous 24 h ouvrées : l’adresse pour nous confier ses vêtements.'],
       ['Vous nous confiez ses vêtements', 'Par envoi suivi (Colissimo ou point relais). Nous vous envoyons une photo dès leur arrivée.']];
  const vetements = ['doudou', 'coussin', 'cadre'].includes(c.objet);
  if (!vetements) return [['Nous vous écrivons', 'Sous 24 h ouvrées, pour préparer ensemble ce qui sera gravé.'],
    ['Vous validez', 'Nous vous envoyons l’épreuve avant de graver : rien n’est gravé sans votre accord.'],
    ['Vous le recevez', 'En envoi suivi, soigneusement emballé.']];
  return [...debut,
    ['Photo à l’arrivée, et nous commençons', 'Dès que ses vêtements sont à l’atelier, nous vous envoyons une photo, et la confection commence selon le modèle que vous avez choisi.'],
    ['Nous cousons à la main', couture],
    ['Il part chez vous', c.relais
      ? 'Dans le point relais Mondial Relay de votre choix, à indiquer sur votre page de suivi. Avec les tissus restants et une carte signée.'
      : 'À l’adresse indiquée sur votre page de suivi. Avec les tissus restants et une carte signée.']];
}
export const EMBALLAGE = 'Pliez les vêtements dans un sac propre et fermé, puis dans un carton ou une enveloppe matelassée. Glissez une feuille avec votre nom, votre téléphone et votre numéro de commande.';

export function sujet(c) {
  return 'Merci pour votre commande' + (c.numero ? ' ' + c.numero : '') + ' · Lignée';
}

export function texte(c) {
  return [
    `Bonjour${c.prenom ? ' ' + c.prenom : ''},`,
    '',
    'Merci pour votre confiance. Votre paiement est bien reçu et votre commande est confirmée.',
    '',
    `Commande : ${c.numero}`,
    ...c.lignes.map(l => `${l.libelle}${l.quantite > 1 ? ' × ' + l.quantite : ''} : ${euros(l.montant)}`),
    ...(c.relais ? ['Retour en point relais : inclus'] : []),
    `Total payé : ${euros(c.total)} TTC`,
    ...(c.facture && c.facture.numero ? [`Facture ${c.facture.numero} : en pièce jointe${c.facture.lien ? ', et en ligne : ' + c.facture.lien : ''}`] : []),
    '',
    ...(c.session ? ['Suivre votre commande à tout moment : ' + lienSuivi(c.session), ''] : []),
    ...(c.choix && c.choix.length ? ['Votre choix :', ...c.choix.map(x => `${x[0]} : ${x[1]}`), 'Rien n’est figé : vous pouvez tout changer en répondant à cet e-mail.', ''] : []),
    'La suite :',
    ...etapes(c).map((e, i) => `${i + 1}. ${e[0]}. ${e[1]}`),
    ...(ADRESSE_ENVOI.length ? ['', 'Adresse d’envoi des vêtements :', ...ADRESSE_ENVOI, `Indiquez votre numéro de commande ${c.numero}. ${EMBALLAGE}`] : []),
    '',
    'Une question ? Répondez simplement à cet e-mail, en gardant votre numéro de commande.',
    '',
    'Avec toute notre attention,',
    'La maison Lignée',
    `${SITE} · ${REPONSE}`,
    '',
    'Annulation : tant que la confection n’a pas commencé, vous pouvez annuler par simple e-mail et vous êtes remboursé intégralement (CGV, article 7).'
  ].join('\n');
}

export function html(c) {
  const ligne = (g, d, fort) => `
              <tr>
                <td style="padding:10px 0;border-bottom:1px solid ${LIGNE};font-family:${SANS};font-size:14px;line-height:20px;color:${fort ? NUIT : ARDOISE};${fort ? 'font-weight:600;' : ''}">${g}</td>
                <td align="right" style="padding:10px 0 10px 16px;border-bottom:1px solid ${LIGNE};font-family:${SANS};font-size:14px;line-height:20px;color:${NUIT};white-space:nowrap;${fort ? 'font-weight:600;' : ''}">${d}</td>
              </tr>`;
  const articles = c.lignes.map(l => ligne(echap(l.libelle) + (l.quantite > 1 ? ' &times;&nbsp;' + l.quantite : ''), euros(l.montant))).join('');
  const adresse = ADRESSE_ENVOI.length ? `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;background:${IVOIRE};border:1px solid ${LIGNE};border-left:3px solid ${OR};">
                <tr>
                  <td style="padding:18px 22px;font-family:${SANS};font-size:14px;line-height:21px;color:${ARDOISE};">
                    <p style="margin:0 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${OR_TEXTE};">Adresse d’envoi des vêtements</p>
                    <p style="margin:0 0 10px;font-family:${SERIF};font-size:19px;line-height:25px;color:${NUIT};">${ADRESSE_ENVOI.map(echap).join('<br>')}</p>
                    <p style="margin:0;">${echap(EMBALLAGE)} Votre numéro&nbsp;: <strong style="color:${NUIT};">${echap(c.numero)}</strong>.</p>
                  </td>
                </tr>
              </table>` : '';
  const etapesHtml = etapes(c).map((e, i) => `
              <tr>
                <td valign="top" width="36" style="padding:0 0 18px 0;">
                  <div style="width:26px;height:26px;border:1px solid ${OR};border-radius:13px;text-align:center;font-family:${SERIF};font-size:15px;line-height:26px;color:${OR_TEXTE};">${i + 1}</div>
                </td>
                <td valign="top" style="padding:2px 0 18px 8px;font-family:${SANS};font-size:14px;line-height:21px;color:${ARDOISE};">
                  <strong style="color:${NUIT};font-weight:600;">${e[0]}</strong><br>${echap(e[1])}
                </td>
              </tr>`).join('');
  const choix = (c.choix || []).map(x => ligne(echap(x[0]), echap(x[1]))).join('');
  const blocChoix = choix ? `

              <h2 style="margin:36px 0 6px;font-family:${SERIF};font-size:24px;line-height:30px;font-weight:500;color:${NUIT};">Votre choix</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${choix}
              </table>
              <p style="margin:10px 0 0;font-family:${SANS};font-size:13px;line-height:20px;color:${ARDOISE};">Rien n’est figé&nbsp;: vous pouvez tout changer en répondant à cet e-mail, jusqu’à la première coupe.</p>` : '';
  const f = c.facture || {};
  const blocFacture = f.numero ? `
                <tr>
                  <td style="padding:0 24px 20px;font-family:${SANS};font-size:13px;line-height:20px;color:${ARDOISE};">
                    Votre facture <strong style="color:${NUIT};font-weight:600;">${echap(f.numero)}</strong> est jointe à cet e-mail (PDF).${f.lien ? `<br><a href="${echap(f.lien)}" style="display:inline-block;margin-top:12px;padding:10px 18px;border:1px solid ${NUIT};color:${NUIT};text-decoration:none;font-weight:600;">Voir ma facture en ligne</a>` : ''}
                  </td>
                </tr>` : '';
  const preentete = `Votre paiement de ${euros(c.total)} est bien reçu. Voici la suite de votre commande ${c.numero}.`;
  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${echap(sujet(c))}</title>
<style>
  @media (max-width:620px){ .carte{padding:32px 22px !important;} .titre{font-size:30px !important;line-height:36px !important;} }
  a{color:${NUIT};}
</style>
</head>
<body style="margin:0;padding:0;background:${IVOIRE};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${IVOIRE};">${echap(preentete)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${IVOIRE};">
    <tr>
      <td align="center" style="padding:32px 12px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
          <tr>
            <td align="center" style="padding:8px 0 28px;">
              <a href="${SITE}" style="text-decoration:none;"><img src="${LOGO}" width="170" alt="Lignée" style="display:block;width:170px;max-width:170px;height:auto;border:0;"></a>
            </td>
          </tr>
          <tr>
            <td class="carte" style="background:${BLANC};border:1px solid ${LIGNE};border-top:3px solid ${OR};padding:44px 48px;">
              <p style="margin:0 0 10px;font-family:${SANS};font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${OR_TEXTE};">Commande confirmée</p>
              <h1 class="titre" style="margin:0 0 22px;font-family:${SERIF};font-size:36px;line-height:42px;font-weight:500;color:${NUIT};">Merci pour votre commande${c.prenom ? ', ' + echap(c.prenom) : ''}.</h1>
              <p style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:24px;color:${ARDOISE};">Votre paiement est bien reçu. Nous savons ce que représentent les vêtements que vous allez nous confier&nbsp;: ils seront traités avec le plus grand soin, à la main, du premier au dernier point.</p>
              <p style="margin:0 0 30px;font-family:${SANS};font-size:15px;line-height:24px;color:${ARDOISE};">${c.etiquette ? `Prochaine étape&nbsp;: <strong style="color:${NUIT};font-weight:600;">quand vous êtes prêt, créez votre étiquette d’envoi prépayée</strong> sur votre page de suivi. L’envoi des vêtements est offert.` : ADRESSE_ENVOI.length ? `Prochaine étape&nbsp;: <strong style="color:${NUIT};font-weight:600;">envoyez-nous ses vêtements quand vous êtes prêt</strong>, à l’adresse indiquée plus bas.` : `Vous n’avez rien à faire pour le moment&nbsp;: <strong style="color:${NUIT};font-weight:600;">nous vous écrivons sous 24&nbsp;h ouvrées</strong> pour la suite.`}</p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${IVOIRE};border:1px solid ${LIGNE};">
                <tr>
                  <td style="padding:20px 24px 14px;">
                    <p style="margin:0 0 4px;font-family:${SANS};font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${OR_TEXTE};">Votre commande</p>
                    <p style="margin:0 0 6px;font-family:${SERIF};font-size:22px;line-height:28px;color:${NUIT};">${echap(c.numero)}</p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${articles}${c.relais ? ligne('Retour en point relais', 'inclus') : ''}${ligne('Total payé TTC', euros(c.total), true)}
                    </table>
                  </td>
                </tr>${blocFacture}
              </table>${c.session ? `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;"><tr><td style="background:${NUIT};border-radius:999px;"><a href="${lienSuivi(c.session)}" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:15px;font-weight:600;color:${IVOIRE};text-decoration:none;border-radius:999px;">Suivre ma commande</a></td></tr></table>
              <p style="margin:10px 0 0;font-family:${SANS};font-size:13px;line-height:20px;color:${ARDOISE};">Chaque étape, les photos de l’atelier et le suivi du colis&nbsp;: tout est sur cette page, gardez ce lien.</p>` : ''}${blocChoix}

              <h2 style="margin:36px 0 18px;font-family:${SERIF};font-size:24px;line-height:30px;font-weight:500;color:${NUIT};">La suite</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${etapesHtml}
              </table>${adresse}

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
                <tr>
                  <td style="border-top:1px solid ${LIGNE};padding-top:24px;font-family:${SANS};font-size:14px;line-height:22px;color:${ARDOISE};">
                    Une question&nbsp;? <strong style="color:${NUIT};font-weight:600;">Répondez simplement à cet e-mail</strong>, une personne de la maison vous répond. Vous pouvez aussi nous écrire à <a href="mailto:${REPONSE}" style="color:${NUIT};">${REPONSE}</a>.
                  </td>
                </tr>
              </table>

              <p style="margin:28px 0 0;font-family:${SERIF};font-size:19px;line-height:26px;font-style:italic;color:${NUIT};">Avec toute notre attention,<br>La maison Lignée</p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:26px 24px 0;font-family:${SANS};font-size:12px;line-height:19px;color:${ARDOISE};">
              <p style="margin:0 0 8px;font-family:${SERIF};font-size:16px;font-style:italic;color:${OR_TEXTE};">Ce qui compte se transmet.</p>
              <p style="margin:0 0 8px;">Paiement sécurisé par Stripe. Tant que la confection n’a pas commencé, vous pouvez annuler par simple e-mail&nbsp;: vous êtes remboursé intégralement (<a href="${SITE}/cgv" style="color:${ARDOISE};">CGV</a>, article&nbsp;7).</p>
              <p style="margin:0;"><a href="${SITE}" style="color:${ARDOISE};">maison-lignee.fr</a> &middot; <a href="mailto:${REPONSE}" style="color:${ARDOISE};">${REPONSE}</a> &middot; <a href="https://www.tiktok.com/@maison.lignee" style="color:${ARDOISE};">TikTok @maison.lignee</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* Envoi par Resend. La clé d'idempotence évite tout doublon (webhook Stripe + page merci). */
export async function envoyer(env, c, cle) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': cle
    },
    body: JSON.stringify({
      from: EXPEDITEUR,
      to: [c.email],
      reply_to: REPONSE,
      subject: sujet(c),
      html: html(c),
      text: texte(c),
      tags: [{ name: 'type', value: 'confirmation_commande' }],
      attachments: c.facture && c.facture.pdf ? [{ filename: `Facture-Lignee-${c.facture.numero || c.numero}.pdf`, content: c.facture.pdf }] : undefined
    })
  });
  // 409 : même envoi déjà en cours ou déjà fait, rien à refaire.
  if (!r.ok && r.status !== 409) throw new Error('Resend ' + r.status + ' ' + (await r.text()).slice(0, 300));
  return r.status;
}
