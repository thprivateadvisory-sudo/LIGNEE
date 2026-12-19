/* Lignée · avis clients vérifiés : affichage sur le site et formulaire de dépôt.
   Les avis viennent du serveur (api/avis.js). Rien ne s'affiche tant qu'il n'y a aucun avis publié.

   Dans une page :
     <a data-avis-resume="doudou" hidden></a>               note moyenne près du prix (lien vers #avis)
     <section id="avis" data-avis="doudou" hidden>…         bloc d'avis d'un produit (ou "tous")
     <section data-avis="tous" data-mode="page">…           page avis.html : filtres, tri, tout l'historique
     <section id="donner" data-avis-form hidden>…           formulaire (avis.html?c=<session Stripe>)
   Sur une fiche produit, la note est aussi ajoutée aux données structurées (Product.aggregateRating). */
(function () {
  'use strict';
  var API = 'https://lignee-paiement.muddy-fog-dddb.workers.dev';
  var d = document;
  var PAGES = { doudou: 'doudou', coussin: 'coussin', cadre: 'cadre', boite: 'boite', bijou: 'bijou', plaque: 'plaque' };
  var NOMS = { doudou: 'Doudou souvenir', coussin: 'Coussin souvenir', cadre: 'Cadre tissu et photo', boite: 'Boîte à souvenirs', bijou: 'Bijou empreinte', plaque: 'Plaque gravée' };
  var LIBELLES = ['', 'Décevant', 'Moyen', 'Bien', 'Très bien', 'Exceptionnel'];

  /* ---------- Styles (reprennent les variables de la charte) ---------- */
  var ETOILE = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 2.6l2.83 6.08 6.67.78-4.93 4.56 1.31 6.58L12 17.3l-5.88 3.3 1.31-6.58L2.5 9.46l6.67-.78z'/%3E%3C/svg%3E\")";
  var css = [
    '.av-etoiles{--p:100%;display:inline-block;flex:none;width:5.5em;height:1.1em;vertical-align:-.15em;background:linear-gradient(90deg,var(--or) var(--p),#DCD3C2 var(--p));-webkit-mask:' + ETOILE + ' 0 0/1.1em 1.1em repeat-x;mask:' + ETOILE + ' 0 0/1.1em 1.1em repeat-x}',
    '.av-resume{display:inline-flex;align-items:center;gap:.55rem;flex-wrap:wrap;font-size:.92rem;color:var(--ardoise);text-decoration:none;margin:.1rem 0 0;width:fit-content}',
    '.av-resume[hidden]{display:none}',
    '.av-resume b{color:var(--nuit);font-weight:600;font-variant-numeric:tabular-nums}',
    '.av-resume span:last-child{text-decoration:underline;text-decoration-color:var(--or);text-underline-offset:3px}',
    '.av-resume:hover span:last-child{text-decoration-color:var(--nuit)}',
    '[data-avis].av-pret{animation:av-app .7s cubic-bezier(.2,.7,.2,1) both}',
    '@keyframes av-app{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}',
    '@media (prefers-reduced-motion:reduce){[data-avis].av-pret{animation:none}}',
    '[data-avis]:not(.pierre):not(.nuit),[data-avis]:not(.pierre):not(.nuit)+.sec-bloc:not(.pierre):not(.nuit){border-top:1px solid var(--ligne)}',
    '.av-haut{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:clamp(1.5rem,5vw,4rem);align-items:end;margin-bottom:clamp(1.8rem,4vw,2.8rem)}',
    '@media (max-width:820px){.av-haut{grid-template-columns:minmax(0,1fr);align-items:start}}',
    '.av-haut .tete{margin:0}',
    '.av-bilan{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.4rem 1.6rem;align-items:center;background:var(--blanc);border:1px solid var(--ligne);border-radius:6px;padding:1.3rem 1.5rem}',
    '.av-moy{display:grid;gap:.2rem;justify-items:start}',
    '.av-moy b{font-family:var(--f-titre);font-size:3.4rem;font-weight:500;line-height:.9;font-variant-numeric:tabular-nums}',
    '.av-moy .av-etoiles{font-size:1.05rem}',
    '.av-moy small{font-size:.85rem;color:var(--ardoise);white-space:nowrap}',
    '.av-barres{list-style:none;margin:0;padding:0;display:grid;gap:.22rem;font-size:.8rem;color:var(--ardoise)}',
    '.av-barres li{display:grid;grid-template-columns:1.6rem minmax(0,1fr) 1.8rem;gap:.55rem;align-items:center}',
    '.av-barres i{display:block;height:5px;border-radius:3px;background:#E4DCCD;overflow:hidden}',
    '.av-barres i::before{content:"";display:block;height:100%;width:var(--l,0);background:var(--or);border-radius:3px;transition:width .9s cubic-bezier(.2,.7,.2,1)}',
    '.av-barres span:last-child{text-align:right;font-variant-numeric:tabular-nums}',
    '.av-verif{grid-column:1/-1;display:flex;gap:.5rem;align-items:flex-start;font-size:.82rem;color:var(--ardoise);border-top:1px solid var(--ligne);padding-top:.8rem;margin-top:.5rem;line-height:1.45}',
    '.av-verif svg,.av-badge svg{flex:none;width:1.05em;height:1.05em;margin-top:.1em;fill:none;stroke:#2F6B3F;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '.av-filtres{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:0 0 1.5rem}',
    '.av-filtres button{font:inherit;font-size:.88rem;border:1px solid var(--ligne);background:var(--blanc);color:var(--nuit);border-radius:999px;padding:.45rem 1rem;cursor:pointer;transition:border-color .2s,background .2s}',
    '.av-filtres button:hover{border-color:var(--or)}',
    '.av-filtres button[aria-pressed="true"]{background:var(--nuit);border-color:var(--nuit);color:var(--ivoire)}',
    '.av-filtres select{font:inherit;font-size:.88rem;margin-left:auto;border:1px solid var(--ligne);background:var(--blanc);color:var(--nuit);border-radius:999px;padding:.45rem .9rem}',
    '.av-liste{columns:3 300px;column-gap:1.25rem}',
    '.av-liste>.av-carte{break-inside:avoid;margin:0 0 1.25rem}',
    '[data-avis] [hidden],.av-resume[hidden]{display:none!important}',
    '.av-carte{background:var(--blanc);border:1px solid var(--ligne);border-radius:6px;padding:1.4rem 1.5rem 1.25rem;display:grid;gap:.7rem;min-width:0;animation:av-app .55s cubic-bezier(.2,.7,.2,1) both}',
    '@media (prefers-reduced-motion:reduce){.av-carte{animation:none}}',
    '.av-carte-haut{display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap}',
    '.av-tag{font-size:.75rem;letter-spacing:.08em;text-transform:uppercase;color:var(--or-texte);text-decoration:none}',
    'a.av-tag:hover{text-decoration:underline}',
    '.av-carte h3{font-family:var(--f-titre);font-size:1.4rem;font-weight:600;line-height:1.2;margin:0}',
    '.av-texte{margin:0;color:var(--nuit);white-space:pre-line;overflow-wrap:anywhere}',
    '.av-texte.av-coupe{display:-webkit-box;-webkit-line-clamp:7;-webkit-box-orient:vertical;overflow:hidden}',
    '.av-plus{font:inherit;font-size:.88rem;background:none;border:0;padding:0;color:var(--nuit);text-decoration:underline;text-decoration-color:var(--or);text-underline-offset:3px;cursor:pointer;justify-self:start}',
    '.av-pied{display:flex;flex-wrap:wrap;gap:.3rem .9rem;align-items:center;font-size:.85rem;color:var(--ardoise);border-top:1px solid var(--ligne);padding-top:.75rem}',
    '.av-pied b{color:var(--nuit);font-weight:600}',
    '.av-badge{display:inline-flex;gap:.3rem;align-items:center;color:#2F6B3F}',
    '.av-reponse{background:var(--ivoire);border-left:2px solid var(--or);border-radius:0 4px 4px 0;padding:.75rem 1rem;font-size:.92rem;color:var(--ardoise);display:grid;gap:.25rem}',
    '.av-reponse b{color:var(--nuit);font-weight:600;font-size:.85rem}',
    '.av-reponse p{margin:0;white-space:pre-line}',
    '.av-actions{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.5rem;align-items:center}',
    '.av-vide{color:var(--ardoise)}',
    /* Formulaire */
    '.av-form{background:var(--blanc);border:1px solid var(--ligne);border-top:3px solid var(--or);border-radius:6px;padding:clamp(1.4rem,4vw,2.4rem);display:grid;gap:1.2rem;max-width:720px}',
    '.av-form .av-objet{display:flex;gap:.6rem;align-items:center;font-size:.92rem;color:var(--ardoise)}',
    '.av-form .av-objet b{color:var(--nuit)}',
    '.av-notes{border:0;margin:0;padding:0;display:grid;gap:.4rem}',
    '.av-notes legend{font-size:.9rem;font-weight:500;padding:0;margin-bottom:.4rem}',
    '.av-notes-in{display:flex;align-items:center;gap:.15rem;flex-wrap:wrap}',
    '.av-notes input{position:absolute;opacity:0;width:1px;height:1px}',
    '.av-notes label{cursor:pointer;width:48px;height:48px;display:grid;place-items:center;border-radius:50%;transition:transform .15s}',
    '.av-notes label:active{transform:scale(.9)}',
    '.av-notes label svg{width:36px;height:36px;fill:#DCD3C2;transition:transform .2s}',
    '.av-notes label.av-on svg{fill:var(--or)}',
    '.av-notes label:hover svg{transform:scale(1.08)}',
    '.av-notes input:focus-visible+svg{outline:2px solid var(--or-texte);outline-offset:3px;border-radius:50%}',
    '.av-note-txt{margin-left:.6rem;font-family:var(--f-titre);font-size:1.35rem;font-style:italic;color:var(--or-texte);min-width:8ch}',
    '.av-compte{font-size:.8rem;color:var(--ardoise);justify-self:end;margin-top:-.2rem}',
    '.av-merci{display:grid;gap:1rem;max-width:720px}',
    '.av-merci .av-carte{max-width:560px}',
    '.av-attente{color:var(--ardoise);display:flex;gap:.7rem;align-items:center}',
    '.av-attente::before{content:"";width:18px;height:18px;border-radius:50%;border:2px solid var(--ligne);border-top-color:var(--or);animation:av-tourne .8s linear infinite}',
    '@keyframes av-tourne{to{transform:rotate(360deg)}}'
  ].join('\n');
  var st = d.createElement('style'); st.textContent = css; d.head.appendChild(st);

  /* ---------- Outils ---------- */
  function el(tag, attrs, enfants) {
    var e = d.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'texte') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k === 'classe') e.className = attrs[k];
      else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    }
    (enfants || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? d.createTextNode(c) : c); });
    return e;
  }
  function virgule(n) { return String(n).replace('.', ','); }
  function moyenneTxt(m) { return virgule((Math.round(m * 10) / 10).toFixed(1)); }
  function etoiles(note, aria) {
    var s = el('span', { classe: 'av-etoiles', role: 'img', 'aria-label': aria || ('Note : ' + moyenneTxt(note) + ' sur 5') });
    s.style.setProperty('--p', Math.max(0, Math.min(100, note / 5 * 100)) + '%');
    return s;
  }
  function dateTxt(iso) {
    try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; }
  }
  function moisTxt(ym) {
    var p = String(ym || '').split('-');
    if (p.length < 2) return '';
    try { return new Date(+p[0], +p[1] - 1, 15).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); } catch (e) { return ''; }
  }
  var COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function nAvis(n) { return n + ' avis'; }

  /* ---------- Données ---------- */
  var promesse;
  function charger() {
    if (promesse) return promesse;
    var cle = 'lignee-avis-v1';
    try {
      var c = JSON.parse(sessionStorage.getItem(cle) || 'null');
      if (c && Date.now() - c.t < 120000) return (promesse = Promise.resolve(c.v));
    } catch (e) {}
    promesse = fetch(API + '/avis').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (v) {
      try { sessionStorage.setItem(cle, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {}
      return v;
    });
    return promesse;
  }

  /* ---------- Carte d'un avis ---------- */
  function carte(a, montrerObjet) {
    var haut = el('div', { classe: 'av-carte-haut' }, [etoiles(a.note, 'Note : ' + a.note + ' sur 5')]);
    if (montrerObjet && a.objet) {
      haut.appendChild(PAGES[a.objet] ? el('a', { classe: 'av-tag', href: PAGES[a.objet], texte: a.objetNom || NOMS[a.objet] }) : el('span', { classe: 'av-tag', texte: a.objetNom }));
    }
    var texte = el('p', { classe: 'av-texte', texte: a.texte });
    var c = el('article', { classe: 'av-carte' }, [haut, a.titre ? el('h3', { texte: a.titre }) : null, texte]);
    if (a.texte.length > 420) {
      texte.classList.add('av-coupe');
      var plus = el('button', { classe: 'av-plus', type: 'button', 'aria-expanded': 'false', texte: 'Lire la suite' });
      plus.addEventListener('click', function () {
        var o = texte.classList.toggle('av-coupe');
        plus.textContent = o ? 'Lire la suite' : 'Réduire';
        plus.setAttribute('aria-expanded', o ? 'false' : 'true');
      });
      c.appendChild(plus);
    }
    if (a.reponse && a.reponse.texte) {
      c.appendChild(el('div', { classe: 'av-reponse' }, [el('b', { texte: 'Réponse de la maison Lignée' }), el('p', { texte: a.reponse.texte })]));
    }
    var mois = moisTxt(a.dateCommande);
    c.appendChild(el('div', { classe: 'av-pied' }, [
      el('span', null, [el('b', { texte: a.auteur }), a.ville ? ', ' + a.ville : '']),
      el('span', { classe: 'av-badge', title: 'Commande payée vérifiée' + (mois ? ' (' + mois + ')' : ''), html: COCHE + 'Avis vérifié' }),
      el('time', { datetime: a.date, texte: dateTxt(a.date) })
    ]));
    return c;
  }

  /* ---------- Bilan (moyenne + répartition) ---------- */
  function bilan(s) {
    var barres = el('ul', { classe: 'av-barres', 'aria-label': 'Répartition des notes' });
    [5, 4, 3, 2, 1].forEach(function (n) {
      var nb = s.repartition[n] || 0, i = el('i');
      barres.appendChild(el('li', { 'aria-label': n + ' étoile' + (n > 1 ? 's' : '') + ' : ' + nAvis(nb) }, [el('span', { texte: n + '★', 'aria-hidden': 'true' }), i, el('span', { texte: String(nb), 'aria-hidden': 'true' })]));
      requestAnimationFrame(function () { requestAnimationFrame(function () { i.style.setProperty('--l', (s.total ? nb / s.total * 100 : 0) + '%'); }); });
    });
    return el('div', { classe: 'av-bilan' }, [
      el('div', { classe: 'av-moy' }, [el('b', { texte: moyenneTxt(s.moyenne) }), etoiles(s.moyenne), el('small', { texte: 'sur 5 · ' + nAvis(s.total) })]),
      barres,
      el('p', { classe: 'av-verif', html: COCHE + '<span>Avis vérifiés&nbsp;: seuls nos clients, avec leur commande, peuvent noter. Tous les avis sont publiés, quelle que soit la note. <a href="avis#regles">Comment nous les recueillons</a></span>' })
    ]);
  }

  /* ---------- Résumé près du prix ---------- */
  function resume(z, data) {
    var o = z.getAttribute('data-avis-resume');
    var s = o && o !== 'tous' ? data.parObjet[o] : data;
    if (!s || !s.total) return;
    z.className = 'av-resume';
    z.href = z.getAttribute('href') || '#avis';
    z.textContent = '';
    z.appendChild(etoiles(s.moyenne));
    z.appendChild(el('b', { texte: moyenneTxt(s.moyenne) }));
    z.appendChild(el('span', { texte: nAvis(s.total) + ' vérifié' + (s.total > 1 ? 's' : '') }));
    z.setAttribute('aria-label', 'Note moyenne ' + moyenneTxt(s.moyenne) + ' sur 5, ' + nAvis(s.total) + ' vérifiés : voir les avis');
    z.hidden = false;
  }

  /* ---------- Bloc d'avis (fiche produit, boutique, accueil) ---------- */
  function bloc(sec, data) {
    var o = sec.getAttribute('data-avis'), page = sec.getAttribute('data-mode') === 'page';
    var propres = o && o !== 'tous' ? data.avis.filter(function (a) { return a.objet === o; }) : data.avis;
    var s = o && o !== 'tous' ? data.parObjet[o] : data;
    var liste = propres, stats = s, global = false;
    if (!propres.length) { liste = data.avis; stats = data; global = true; }
    if (!liste.length) return;
    var zone = sec.querySelector('.wrap') || sec;
    zone.textContent = '';
    var titreHtml = sec.getAttribute('data-titre') || (o && o !== 'tous' && !global ? 'Ce qu’en disent <em>les familles.</em>' : 'Ils nous ont confié <em>leurs souvenirs.</em>');
    var sur = global && o !== 'tous' ? 'Avis sur nos souvenirs' : 'Avis clients vérifiés';
    var tete = el('div', { classe: 'tete' }, [el('p', { classe: 'sur', texte: sur }), el(page ? 'h2' : 'h2', { classe: 'grand', html: titreHtml })]);
    zone.appendChild(el('div', { classe: 'av-haut' }, [tete, bilan(stats)]));

    var filtre = 'tous', tri = 'recent', montres = page ? 9 : (+sec.getAttribute('data-nombre') || 4);
    var grille = el('div', { classe: 'av-liste', 'aria-live': 'polite' });
    if (page) {
      var barre = el('div', { classe: 'av-filtres', role: 'group', 'aria-label': 'Filtrer les avis' });
      var choix = [['tous', 'Tous (' + data.total + ')']];
      Object.keys(NOMS).forEach(function (k) { if (data.parObjet[k]) choix.push([k, NOMS[k] + ' (' + data.parObjet[k].total + ')']); });
      if (choix.length > 2) choix.forEach(function (c) {
        var b = el('button', { type: 'button', 'aria-pressed': c[0] === filtre ? 'true' : 'false', texte: c[1] });
        b.addEventListener('click', function () {
          filtre = c[0]; montres = 9;
          [].forEach.call(barre.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
          dessiner();
        });
        barre.appendChild(b);
      });
      var sel = el('select', { 'aria-label': 'Trier les avis' }, [
        el('option', { value: 'recent', texte: 'Les plus récents' }), el('option', { value: 'haut', texte: 'Meilleures notes' }), el('option', { value: 'bas', texte: 'Notes les plus basses' })
      ]);
      sel.addEventListener('change', function () { tri = sel.value; dessiner(); });
      barre.appendChild(sel);
      zone.appendChild(barre);
    }
    zone.appendChild(grille);
    var actions = el('div', { classe: 'av-actions' });
    var plus = el('button', { classe: 'btn sec', type: 'button', texte: 'Voir plus d’avis' });
    plus.addEventListener('click', function () { montres += page ? 9 : 6; dessiner(); });
    actions.appendChild(plus);
    if (!page) actions.appendChild(el('a', { classe: 'btn sec', href: 'avis', texte: 'Tous les avis (' + data.total + ')' }));
    zone.appendChild(actions);

    function dessiner() {
      var l = liste.filter(function (a) { return filtre === 'tous' || a.objet === filtre; }).slice();
      if (tri === 'haut') l.sort(function (x, y) { return y.note - x.note || y.date.localeCompare(x.date); });
      if (tri === 'bas') l.sort(function (x, y) { return x.note - y.note || y.date.localeCompare(x.date); });
      grille.textContent = '';
      l.slice(0, montres).forEach(function (a) { grille.appendChild(carte(a, global || o === 'tous')); });
      plus.hidden = l.length <= montres;
      actions.hidden = plus.hidden && page;
    }
    dessiner();
    sec.hidden = false;
    sec.classList.add('av-pret');
  }

  /* ---------- Données structurées (fiche produit) ---------- */
  function structure(o, data) {
    var s = data.parObjet[o];
    if (!s || !s.total) return;
    var balises = d.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < balises.length; i++) {
      try {
        var j = JSON.parse(balises[i].textContent), g = j['@graph'] || [j], ok = false;
        g.forEach(function (n) {
          if (n['@type'] !== 'Product') return;
          n.aggregateRating = { '@type': 'AggregateRating', ratingValue: String(s.moyenne), reviewCount: s.total, bestRating: '5', worstRating: '1' };
          n.review = data.avis.filter(function (a) { return a.objet === o; }).slice(0, 5).map(function (a) {
            return { '@type': 'Review', author: { '@type': 'Person', name: a.auteur }, datePublished: a.date.slice(0, 10), name: a.titre || undefined, reviewBody: a.texte, reviewRating: { '@type': 'Rating', ratingValue: String(a.note), bestRating: '5', worstRating: '1' } };
          });
          ok = true;
        });
        if (ok) { balises[i].textContent = JSON.stringify(j); return; }
      } catch (e) {}
    }
  }

  /* ---------- Formulaire (avis.html?c=…) ---------- */
  function formulaire(sec) {
    var q = new URLSearchParams(location.search), c = q.get('c');
    if (!c) return;
    sec.hidden = false;
    var zone = sec.querySelector('[data-avis-zone]') || sec;
    zone.textContent = '';
    zone.appendChild(el('p', { classe: 'av-attente', texte: 'Nous retrouvons votre commande…' }));
    requestAnimationFrame(function () { sec.scrollIntoView({ block: 'start' }); });

    function erreur(msg) {
      zone.textContent = '';
      zone.appendChild(el('div', { classe: 'form-msg erreur', html: msg }));
    }
    fetch(API + '/avis/commande?c=' + encodeURIComponent(c)).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
      if (!r.ok) {
        erreur('Ce lien n’est pas valable ou la commande n’est pas encore payée. Utilisez le lien reçu par e-mail, ou écrivez-nous à <a href="mailto:contact@maison-lignee.fr">contact@maison-lignee.fr</a>&nbsp;: nous vous aidons.');
        return;
      }
      if (r.j.deja) { merci(r.j.avis, true); return; }
      dessinerForm(r.j, Math.floor(+q.get('note')) || 0);
    }).catch(function () {
      erreur('Le service des avis ne répond pas pour le moment. Réessayez dans quelques minutes, ou écrivez-nous à <a href="mailto:contact@maison-lignee.fr">contact@maison-lignee.fr</a>.');
    });

    function merci(a, deja) {
      zone.textContent = '';
      var t = d.getElementById('donner-titre');
      if (t) t.innerHTML = deja ? 'Votre avis est <em>déjà publié.</em>' : 'Merci, <em>du fond du cœur.</em>';
      var chapo = sec.querySelector('.tete .chapo'); if (chapo) chapo.hidden = true;
      zone.appendChild(el('div', { classe: 'av-merci' }, [
        el('p', { classe: 'chapo', texte: deja ? 'Vous avez déjà donné votre avis pour cette commande. Le voici, tel qu’il apparaît sur notre site.' : 'Votre avis est publié. Il aidera d’autres familles à franchir le pas, et nous le lisons avec la plus grande attention.' }),
        a ? carte(a, true) : null,
        el('div', { classe: 'btns' }, [el('a', { classe: 'btn', href: 'avis', texte: 'Voir tous les avis' }), el('a', { classe: 'btn sec', href: 'souvenirs', texte: 'Retour à la boutique' })])
      ]));
      try { sessionStorage.removeItem('lignee-avis-v1'); } catch (e) {}
    }

    function dessinerForm(cmd, noteInit) {
      zone.textContent = '';
      var t = d.getElementById('donner-titre');
      if (t && cmd.prenom) t.innerHTML = 'Merci, ' + cmd.prenom.replace(/[<>&"]/g, '') + ', <em>pour votre avis.</em>';
      var f = el('form', { classe: 'av-form', novalidate: 'novalidate' });
      f.appendChild(el('p', { classe: 'av-objet', html: COCHE.replace('<svg', '<svg style="width:1.1em;height:1.1em;fill:none;stroke:#2F6B3F;stroke-width:2"') + '<span>Votre commande&nbsp;: <b></b></span>' }));
      f.querySelector('.av-objet b').textContent = cmd.objetNom;

      var fs = el('fieldset', { classe: 'av-notes' }, [el('legend', { texte: 'Votre note' })]);
      var rang = el('div', { classe: 'av-notes-in' });
      var txt = el('span', { classe: 'av-note-txt', 'aria-hidden': 'true' });
      var labels = [];
      for (var n = 1; n <= 5; n++) {
        var lab = el('label', { title: LIBELLES[n] }, [
          el('input', { type: 'radio', name: 'note', value: String(n), 'aria-label': n + ' étoile' + (n > 1 ? 's' : '') + ' sur 5 : ' + LIBELLES[n] }),
          el('span', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.83 6.08 6.67.78-4.93 4.56 1.31 6.58L12 17.3l-5.88 3.3 1.31-6.58L2.5 9.46l6.67-.78z"/></svg>' })
        ]);
        labels.push(lab); rang.appendChild(lab);
      }
      rang.appendChild(txt);
      fs.appendChild(rang);
      f.appendChild(fs);
      function allumer(v) { labels.forEach(function (l, i) { l.classList.toggle('av-on', i < v); }); txt.textContent = LIBELLES[v] || ''; }
      function choisie() { var x = f.querySelector('input[name=note]:checked'); return x ? +x.value : 0; }
      labels.forEach(function (l, i) {
        l.addEventListener('mouseenter', function () { allumer(i + 1); });
        l.addEventListener('mouseleave', function () { allumer(choisie()); });
        l.querySelector('input').addEventListener('change', function () { allumer(choisie()); });
      });
      if (noteInit >= 1 && noteInit <= 5) { labels[noteInit - 1].querySelector('input').checked = true; allumer(noteInit); }

      var champs = el('div', { classe: 'champs' });
      champs.innerHTML =
        '<div class="champ plein"><label for="av-titre">Un titre <span class="opt">(facultatif)</span></label><input id="av-titre" name="titre" maxlength="90" placeholder="En quelques mots"></div>' +
        '<div class="champ plein"><label for="av-texte">Votre avis</label><textarea id="av-texte" name="texte" maxlength="2000" required placeholder="Ce que vous avez ressenti en le recevant, la qualité de la couture, l’accompagnement…"></textarea><span class="av-compte" aria-live="off">0 / 2000</span></div>' +
        '<div class="champ"><label for="av-auteur">Nom affiché</label><input id="av-auteur" name="auteur" maxlength="40" required autocomplete="given-name"></div>' +
        '<div class="champ"><label for="av-ville">Ville <span class="opt">(facultatif)</span></label><input id="av-ville" name="ville" maxlength="40" autocomplete="address-level2"></div>';
      f.appendChild(champs);
      f.querySelector('#av-auteur').value = cmd.auteur || '';
      var ta = f.querySelector('#av-texte'), cpt = f.querySelector('.av-compte');
      ta.addEventListener('input', function () { cpt.textContent = ta.value.length + ' / 2000'; });
      f.appendChild(el('label', { classe: 'consent', html: '<input type="checkbox" name="consentement" required> <span>J’accepte que mon avis soit publié sur maison-lignee.fr avec le nom affiché et la ville. Mon e-mail n’est jamais publié. <a href="avis#regles" target="_blank">Règles de publication</a> · <a href="confidentialite" target="_blank">confidentialité</a>.</span>' }));
      var btn = el('button', { classe: 'btn', type: 'submit', texte: 'Publier mon avis' });
      var msg = el('p', { classe: 'form-msg erreur', role: 'alert', hidden: 'hidden' });
      f.appendChild(btn); f.appendChild(msg);
      zone.appendChild(f);

      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var corps = { c: c, note: choisie(), titre: f.titre.value, texte: ta.value, auteur: f.auteur.value, ville: f.ville.value, consentement: f.consentement.checked };
        var faute = !corps.note ? 'Choisissez une note en touchant les étoiles.' : ta.value.trim().length < 15 ? 'Votre avis est un peu court : quelques mots de plus nous aideraient.' : corps.auteur.trim().length < 2 ? 'Indiquez le nom à afficher (votre prénom suffit).' : !corps.consentement ? 'Merci d’accepter la publication de votre avis.' : '';
        if (faute) { msg.textContent = faute; msg.hidden = false; (corps.note ? (ta.value.trim().length < 15 ? ta : f.auteur) : labels[0].querySelector('input')).focus(); return; }
        msg.hidden = true; btn.disabled = true; btn.textContent = 'Publication…';
        fetch(API + '/avis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (r) {
            if (r.ok) { merci(r.j.avis, false); sec.scrollIntoView({ block: 'start' }); return; }
            if (r.j.deja) { merci(null, true); return; }
            throw new Error(r.j.erreur || 'Erreur');
          })
          .catch(function (er) {
            msg.textContent = er && er.message && er.message !== 'Failed to fetch' && er.message !== 'Erreur' ? er.message : 'L’envoi n’a pas abouti. Vérifiez votre connexion et réessayez : votre texte est conservé.';
            msg.hidden = false; btn.disabled = false; btn.textContent = 'Publier mon avis';
          });
      });
    }
  }

  /* ---------- Démarrage ---------- */
  function demarrer() {
    var form = d.querySelector('[data-avis-form]');
    if (form) formulaire(form);
    var resumes = d.querySelectorAll('[data-avis-resume]'), blocs = d.querySelectorAll('[data-avis]');
    if (!resumes.length && !blocs.length) return;
    charger().then(function (data) {
      if (!data || !data.avis) return;
      [].forEach.call(resumes, function (z) { resume(z, data); });
      [].forEach.call(blocs, function (s) { bloc(s, data); });
      var prod = d.querySelector('[data-avis-resume]');
      if (prod && PAGES[prod.getAttribute('data-avis-resume')]) structure(prod.getAttribute('data-avis-resume'), data);
      var vide = d.querySelector('[data-avis-vide]');
      if (vide && !data.total) vide.hidden = false;
    }).catch(function () {
      var vide = d.querySelector('[data-avis-vide]');
      if (vide) vide.hidden = false;
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
