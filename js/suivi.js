/* Lignée · page de suivi de commande (suivi.html?c=<session Stripe>).
   Données et actions servies par le serveur de paiement (api/commandes.js) :
   GET /suivi?c=…, POST /suivi/action {c, action: valider | modifier | annuler | recu, message},
   POST /suivi/etiquette (envoi des vêtements), GET /suivi/points + POST /suivi/destination (où recevoir le souvenir). */
(function(){
  var API='https://lignee-paiement.muddy-fog-dddb.workers.dev';
  var d=document,z=d.getElementById('suivi');if(!z)return;
  var c=new URLSearchParams(location.search).get('c')||'';
  var CONTACT='<a href="mailto:contact@maison-lignee.fr">contact@maison-lignee.fr</a>';

  function e(s){return String(s==null?'':s).replace(/[&<>"']/g,function(x){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x];});}
  function eur(c){var v=(Number(c)||0)/100;return(v%1?v.toFixed(2).replace('.',','):v)+'\u00a0€';}
  function date(s,h){var o={day:'numeric',month:'long',year:'numeric'};if(h){o.hour='2-digit';o.minute='2-digit';}return new Date(s).toLocaleString('fr-FR',o);}
  function court(s){return new Date(s).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});}
  function photos(l){return l&&l.length?'<div class="sv-photos">'+l.map(function(u){return '<a href="'+e(u)+'" target="_blank" rel="noopener"><img src="'+e(u)+'" alt="Photo de l’atelier" loading="lazy"></a>';}).join('')+'</div>':'';}

  if(!/^cs_(live|test)_[A-Za-z0-9]+$/.test(c)){
    z.innerHTML='<div class="sv-carte or"><h2>Retrouvez votre commande</h2><p>Ouvrez le lien «&nbsp;Suivre ma commande&nbsp;» de votre e-mail de confirmation&nbsp;: il vous est personnel.</p><p class="sv-gris">Vous ne le retrouvez pas&nbsp;? Écrivez-nous à '+CONTACT+' avec votre numéro de commande (LS-…), nous vous le renvoyons.</p></div>';
    return;
  }

  function charger(){
    fetch(API+'/suivi?c='+encodeURIComponent(c)).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.erreur||'');return j;});})
      .then(afficher)
      .catch(function(er){z.innerHTML='<div class="sv-carte or"><h2>Commande introuvable</h2><p>'+e(er.message||'Le suivi est momentanément indisponible.')+'</p><p class="sv-gris">Écrivez-nous à '+CONTACT+' : une personne de la maison vous répond.</p><div class="sv-actions"><button class="btn sec" type="button" id="sv-reessayer">Réessayer</button></div></div>';
        var b=d.getElementById('sv-reessayer');if(b)b.onclick=charger;});
  }

  function action(nom,message,bouton){
    if(bouton){bouton.disabled=true;bouton.dataset.t=bouton.textContent;bouton.textContent='Un instant…';}
    return fetch(API+'/suivi/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({c:c,action:nom,message:message||''})})
      .then(function(r){return r.json().then(function(j){if(!r.ok&&!j.suivi)throw new Error(j.erreur||'');return j;});})
      .then(function(j){afficher(j.suivi,j.ok?MERCI[nom]:j.erreur);scrollTo({top:z.getBoundingClientRect().top+scrollY-90,behavior:'smooth'});})
      .catch(function(er){if(bouton){bouton.disabled=false;bouton.textContent=bouton.dataset.t;}alert((er.message||'L’envoi n’a pas abouti.')+' Vous pouvez aussi nous écrire à contact@maison-lignee.fr.');});
  }
  var MERCI={
    valider:'Merci, votre validation est bien enregistrée. Nous continuons : vous recevez un e-mail de confirmation.',
    modifier:'Merci, votre demande est transmise à l’atelier. Nous revenons vers vous très vite.',
    annuler:'Votre commande est annulée. Vous recevez la confirmation du remboursement par e-mail.',
    recu:'Merci de nous l’avoir confirmé. Nous espérons qu’il vous accompagnera longtemps.'
  };

  /* Ce qu'il se passe maintenant, selon l'étape. */
  function maintenant(s){
    var t='',a='';
    if(s.etape==='payee'&&s.etiquette){
      t=etiquette(s);
    }else if(s.etape==='payee'){
      if(s.adresseEnvoi&&s.adresseEnvoi.length){
        t='<h2>Envoyez-nous ses vêtements</h2><p>Quand vous êtes prêt, à cette adresse, en envoi suivi&nbsp;:</p><p class="sv-citation">'+s.adresseEnvoi.map(e).join('\n')+'</p><p class="sv-gris">'+e(s.emballage)+' Votre numéro&nbsp;: <b>'+e(s.numero)+'</b>.</p>';
      }else{
        t='<h2>Nous vous écrivons</h2><p>Sous 24&nbsp;h ouvrées, nous vous envoyons l’adresse pour nous confier ses vêtements. Prenez votre temps&nbsp;: rien ne presse.</p><p class="sv-gris">'+e(s.emballage)+'</p>';
      }
      t+='<p class="sv-gris">Dès leur arrivée, nous vous envoyons une photo, ici et par e-mail.</p>';
    }else if(s.etape==='recus'){
      t='<h2>Vos vêtements sont à l’atelier</h2><p>La confection commence, selon le modèle que vous avez choisi.</p>';
    }else if(s.etape==='proposition'&&s.proposition){
      t='<h2 id="proposition">Votre validation</h2><p class="sv-gris">Demandée le '+e(date(s.proposition.date))+'</p>'+(s.proposition.texte?'<div class="sv-citation">'+e(s.proposition.texte)+'</div>':'')+photos(s.proposition.photos)+
        '<p>Si cela vous convient, nous continuons. Sinon, dites-nous ce que vous souhaitez changer.</p>'+
        '<div class="sv-actions"><button class="btn" type="button" data-a="valider">Je valide</button><button class="btn sec" type="button" data-a="ouvrir-modifier">Je souhaite changer quelque chose</button></div>'+
        '<div data-zone="modifier" hidden style="display:grid;gap:.7rem"><label for="sv-message">Ce que vous souhaitez changer</label><textarea id="sv-message" maxlength="2000" placeholder="Par exemple : garder plutôt la poche de la chemise, utiliser le pull vert pour les oreilles…"></textarea><div class="sv-actions"><button class="btn" type="button" data-a="modifier">Envoyer ma demande</button></div></div>';
    }else if(s.etape==='confection'&&s.termine){
      t='<h2>Votre '+e(s.objetNom.toLowerCase())+' est terminé</h2><p>'+(s.retour&&s.retour.colis?'Nous le préparons avec les tissus restants et une carte signée&nbsp;: il part dans les prochains jours, vous recevez le numéro de suivi dès le dépôt.':'Il part dès que vous nous avez indiqué où le recevoir, juste en dessous.')+'</p>';
    }else if(s.etape==='confection'){
      t='<h2>Nous cousons à la main</h2><p>Votre '+e(s.objetNom.toLowerCase())+' est entre les mains de l’atelier'+(s.delai?'&nbsp;: comptez '+e(s.delai)+'.':'.')+'</p><p class="sv-gris">Il part dès qu’il est terminé&nbsp;: vous recevez une photo, puis le numéro de suivi.</p>';
    }else if(s.etape==='expediee'){
      var x=s.expedition||{},rc=s.retour&&s.retour.colis;
      t='<h2>En route vers vous</h2><p>Déposé le '+e(date(x.date||s.depuis))+(x.numero?', numéro de suivi <b>'+e(x.numero)+'</b>':'')+'. Il voyage avec les tissus restants et une carte signée'+(rc&&rc.vers?', jusqu’à <b>'+e(rc.vers)+'</b>':'')+'.</p>'+
        (rc&&rc.statut==='REACHED_DELIVERY_PICKUP_POINT'?'<p class="sv-info"><b>Il vous attend au point relais.</b> Munissez-vous d’une pièce d’identité.</p>':rc&&rc.etat?'<p class="sv-info">'+e(rc.etat)+'</p>':'')+
        '<div class="sv-actions">'+(x.lien?'<a class="btn" href="'+e(x.lien)+'" target="_blank" rel="noopener">Suivre le colis</a>':'')+'<button class="btn sec" type="button" data-a="recu">Je l’ai bien reçu</button></div>';
    }else if(s.etape==='livree'){
      t='<h2>Votre souvenir est arrivé</h2><p>Merci de nous avoir confié ses vêtements. Nous espérons qu’il vous accompagnera longtemps.</p>'+(s.avis?'<p class="sv-gris">Si vous le souhaitez, votre avis aidera d’autres familles à franchir le pas.</p><div class="sv-actions"><a class="btn sec" href="'+e(s.avis)+'">Donner mon avis</a></div>':'');
    }else if(s.etape==='annulee'){
      t='<h2>Commande annulée</h2><p>'+(s.remboursement?'Le remboursement intégral de '+eur(s.remboursement.montant)+' a été lancé le '+e(date(s.remboursement.date))+'. Il apparaît sous 5 à 10 jours selon votre banque.':'Nous procédons au remboursement intégral.')+'</p><p class="sv-gris">Si nous avions reçu ses vêtements, ils vous sont renvoyés à nos frais.</p>';
    }
    return '<div class="sv-carte or"><p class="sv-sur">Maintenant</p>'+t+a+'</div>';
  }

  /* Où recevoir le souvenir : point relais (choisi dans la liste proche de chez soi) ou adresse de livraison. */
  var ouvrirRetour=false;
  function carteRetour(s){
    var r=s.retour;if(!r||r.colis||!r.modifiable)return '';
    var relais=r.mode!=='domicile',dest=r.destination,v=r.saisie||{};
    var resume=dest?(relais&&dest.point?'<b>'+e(dest.point.nom)+'</b><br>'+e(dest.point.adresse):'<b>'+e((dest.adresse||{}).prenom+' '+(dest.adresse||{}).nom)+'</b><br>'+e((dest.adresse||{}).rue+((dest.adresse||{}).complement?', '+dest.adresse.complement:'')+', '+(dest.adresse||{}).cp+' '+(dest.adresse||{}).ville)):'';
    var titre=relais?'Où retirer votre souvenir':'Où livrer votre souvenir';
    var h='<div class="sv-carte'+(r.attendu||!dest?' or':'')+'" id="retour"><p class="sv-sur">Livraison</p><h2>'+titre+'</h2>';
    if(dest&&!ouvrirRetour){
      return h+'<p class="sv-citation" style="white-space:normal">'+resume+'</p><p class="sv-gris">'+(relais?'Point relais Mondial Relay. ':'')+'Vous pouvez le modifier jusqu’à son départ.</p><div class="sv-actions"><button class="btn sec" type="button" data-a="ouvrir-retour">Modifier</button></div></div>';
    }
    var champ=function(n,l,val,o){return '<label class="sv-champ"><span>'+l+'</span><input name="'+n+'" value="'+e(val||'')+'" '+(o||'')+'></label>';};
    return h+(r.attendu?'<p><b>Votre souvenir est prêt&nbsp;!</b> Il part dès que c’est indiqué.</p>':'<p>'+(relais?'Choisissez le point relais Mondial Relay où vous le retirerez, près de chez vous. Le retour est inclus.':'Indiquez l’adresse où nous le livrons.')+' Vous pouvez le faire dès maintenant&nbsp;: il partira seul une fois terminé.</p>')+
      '<form class="sv-form" data-form="retour" novalidate>'+
      '<div class="sv-ligne">'+champ('prenom','Prénom',v.prenom,'autocomplete="given-name" required')+champ('nom','Nom',v.nom,'autocomplete="family-name" required')+'</div>'+
      champ('telephone','Téléphone portable',v.telephone,'type="tel" autocomplete="tel" required inputmode="tel"')+
      champ('rue','Adresse',v.rue,'autocomplete="address-line1" required')+
      champ('complement','Complément (facultatif)',v.complement,'autocomplete="address-line2"')+
      '<div class="sv-ligne">'+champ('cp','Code postal',v.cp,'autocomplete="postal-code" inputmode="numeric" maxlength="5" required')+champ('ville','Ville',v.ville,'autocomplete="address-level2" required')+'</div>'+
      (relais?'<div class="sv-actions"><button class="btn sec" type="button" data-a="chercher-points">Voir les points relais proches</button></div><div data-zone="points"></div>':'')+
      '<p class="sv-gris">'+(relais?'Votre téléphone sert au transporteur pour vous prévenir de l’arrivée.':'Votre téléphone sert au transporteur pour la livraison.')+'</p>'+
      '<p class="sv-erreur" data-zone="erreur-retour" hidden></p>'+
      '<div class="sv-actions"><button class="btn" type="submit">'+(relais?'Choisir ce point relais':'Enregistrer mon adresse')+'</button>'+(dest?'<button class="btn sec" type="button" data-a="fermer-retour">Annuler</button>':'')+'</div></form></div>';
  }
  function valeurs(f){var o={c:c};[].forEach.call(f.querySelectorAll('input'),function(i){if(i.type==='radio'){if(i.checked)o[i.name]=i.value;}else o[i.name]=i.value.trim();});return o;}
  function chercherPoints(f){
    var o=valeurs(f),zone=f.querySelector('[data-zone=points]'),err=f.querySelector('[data-zone=erreur-retour]');
    if(!/^\d{5}$/.test(o.cp||'')){err.hidden=false;err.textContent='Indiquez votre code postal (5 chiffres) pour voir les points relais.';f.querySelector('[name=cp]').focus();return;}
    err.hidden=true;zone.innerHTML='<p class="sv-gris">Recherche des points relais…</p>';
    fetch(API+'/suivi/points?c='+encodeURIComponent(c)+'&cp='+encodeURIComponent(o.cp)+'&ville='+encodeURIComponent(o.ville||'')+'&rue='+encodeURIComponent(o.rue||''))
      .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.erreur||'');return j;});})
      .then(function(j){
        if(!j.points.length){zone.innerHTML='<p class="sv-erreur">Aucun point relais trouvé près de ce code postal. Vérifiez-le, ou écrivez-nous à '+CONTACT+'.</p>';return;}
        zone.innerHTML='<fieldset class="sv-poids sv-points"><legend>Points relais près de chez vous</legend>'+j.points.map(function(p,i){return '<label><input type="radio" name="point" value="'+e(p.code)+'"'+(i===0?' checked':'')+'> <span><b>'+e(p.nom)+'</b><br><span class="sv-gris">'+e(p.adresse)+(p.distance!=null?' · '+(p.distance<1000?Math.round(p.distance)+' m':(p.distance/1000).toFixed(1).replace('.',',')+' km'):'')+'</span></span></label>';}).join('')+'</fieldset>';
      })
      .catch(function(er){zone.innerHTML='<p class="sv-erreur">'+e(er.message||'La recherche n’a pas abouti. Réessayez dans un instant.')+'</p>';});
  }
  function envoyerRetour(f,s){
    var b=f.querySelector('button[type=submit]'),err=f.querySelector('[data-zone=erreur-retour]'),o=valeurs(f);
    var manque=['prenom','nom','telephone','rue','cp','ville'].filter(function(k){return !o[k];});
    if(manque.length){err.hidden=false;err.textContent='Merci de remplir tous les champs (sauf le complément).';f.querySelector('[name='+manque[0]+']').focus();return;}
    if(!/^\d{5}$/.test(o.cp)){err.hidden=false;err.textContent='Le code postal doit compter 5 chiffres.';f.querySelector('[name=cp]').focus();return;}
    if(s.retour.mode!=='domicile'&&!o.point){err.hidden=false;err.textContent='Touchez « Voir les points relais proches », puis choisissez-en un.';return;}
    err.hidden=true;b.disabled=true;var t=b.textContent;b.textContent='Un instant…';
    fetch(API+'/suivi/destination',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)})
      .then(function(r){return r.json().then(function(j){if(!r.ok&&!j.suivi)throw new Error(j.erreur||'');return j;});})
      .then(function(j){ouvrirRetour=false;afficher(j.suivi,j.ok?j.message:j.erreur);var q=d.getElementById('retour');if(q)q.scrollIntoView({behavior:'smooth',block:'start'});})
      .catch(function(er){b.disabled=false;b.textContent=t;err.hidden=false;err.textContent=er.message||'L’enregistrement n’a pas abouti. Réessayez dans un instant.';});
  }

  /* Étiquette d'envoi prépayée (Mondial Relay) : formulaire, préparation, téléchargement, trajet du colis. */
  var attente=0,minuteur=null;
  function etiquette(s){
    var x=s.etiquette,trouver='<a href="'+e(x.trouver)+'" target="_blank" rel="noopener">Trouver un point '+e(x.offre)+' près de chez moi</a>';
    if(x.possible){
      var v=x.saisie||{},champ=function(n,l,val,o){o=o||'';return '<label class="sv-champ"><span>'+l+'</span><input name="'+n+'" value="'+e(val)+'" '+o+'></label>';};
      return '<h2 id="etiquette">Envoyez-nous ses vêtements, c’est offert</h2>'+
        '<p>Quand vous êtes prêt, créez votre étiquette prépayée. Vous l’imprimez, la collez sur le colis et le déposez dans <b>n’importe quel point '+e(x.offre)+'</b> près de chez vous.</p>'+
        '<form class="sv-form" data-form="etiquette" novalidate>'+
        '<div class="sv-ligne">'+champ('prenom','Prénom',v.prenom,'autocomplete="given-name" required')+champ('nom','Nom',v.nom,'autocomplete="family-name" required')+'</div>'+
        champ('telephone','Téléphone portable',v.telephone,'type="tel" autocomplete="tel" required inputmode="tel"')+
        champ('rue','Adresse',v.rue,'autocomplete="address-line1" required')+
        champ('complement','Complément (facultatif)','','autocomplete="address-line2"')+
        '<div class="sv-ligne">'+champ('cp','Code postal',v.cp,'autocomplete="postal-code" inputmode="numeric" maxlength="5" required')+champ('ville','Ville',v.ville,'autocomplete="address-level2" required')+'</div>'+
        '<fieldset class="sv-poids"><legend>Poids approximatif du colis</legend>'+x.poids.map(function(p){return '<label><input type="radio" name="poids" value="'+e(p.valeur)+'"'+(p.valeur==='2'?' checked':'')+'> '+e(p.libelle)+'</label>';}).join('')+'</fieldset>'+
        '<p class="sv-gris">Votre adresse et votre téléphone figurent sur l’étiquette comme expéditeur&nbsp;: ils servent seulement au transporteur. Envoi depuis la France métropolitaine.</p>'+
        '<p class="sv-erreur" data-zone="erreur-etiquette" hidden></p>'+
        '<div class="sv-actions"><button class="btn" type="submit">Créer mon étiquette prépayée</button></div></form>'+
        '<p class="sv-gris">'+e(s.emballage)+'</p>';
    }
    if(x.statut==='attente'){
      return '<h2 id="etiquette">Votre étiquette se prépare</h2><p>Encore quelques instants&nbsp;: elle s’affiche ici et vous arrive par e-mail.</p>';
    }
    if(x.arrivee){
      return '<h2 id="etiquette">Votre colis est arrivé</h2><p>Il est à notre point de réception depuis le '+e(date(x.arrivee))+'. Nous allons le chercher et vous envoyons une photo des vêtements dès qu’ils sont à l’atelier.</p>';
    }
    var colis=x.colis&&x.colis.etat?'<p class="sv-info"><b>'+e(x.colis.etat)+'</b>'+(x.colis.numero?' · suivi '+e(x.colis.numero):'')+(x.colis.lien?' · <a href="'+e(x.colis.lien)+'" target="_blank" rel="noopener">suivre le colis</a>':'')+'</p>':'';
    return '<h2 id="etiquette">Votre étiquette prépayée est prête</h2>'+colis+
      '<ol class="sv-etapes"><li><b>Préparez le colis.</b> '+e(s.emballage)+'</li><li><b>Imprimez et collez l’étiquette</b> bien à plat sur le dessus, sans scotch sur le code-barres.</li><li><b>Déposez-le dans un point '+e(x.offre)+'</b>, n’importe lequel. Gardez le reçu de dépôt.</li></ol>'+
      '<div class="sv-actions"><a class="btn" href="'+e(x.pdf)+'" target="_blank" rel="noopener">Télécharger mon étiquette (PDF)</a></div>'+
      '<p class="sv-gris">'+trouver+'. Elle vous a aussi été envoyée par e-mail. Pas d’imprimante&nbsp;? Écrivez-nous à '+CONTACT+', nous trouvons une solution.</p>';
  }
  function envoyerEtiquette(f,s){
    var b=f.querySelector('button[type=submit]'),err=f.querySelector('[data-zone=erreur-etiquette]'),o={c:c};
    [].forEach.call(f.querySelectorAll('input'),function(i){if(i.type==='radio'){if(i.checked)o[i.name]=i.value;}else o[i.name]=i.value.trim();});
    var manque=['prenom','nom','telephone','rue','cp','ville'].filter(function(k){return !o[k];});
    if(manque.length){err.hidden=false;err.textContent='Merci de remplir tous les champs (sauf le complément).';f.querySelector('[name='+manque[0]+']').focus();return;}
    if(!/^\d{5}$/.test(o.cp)){err.hidden=false;err.textContent='Le code postal doit compter 5 chiffres.';f.querySelector('[name=cp]').focus();return;}
    err.hidden=true;b.disabled=true;b.textContent='Création de votre étiquette…';
    fetch(API+'/suivi/etiquette',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)})
      .then(function(r){return r.json().then(function(j){if(!r.ok&&!j.suivi)throw new Error(j.erreur||'');return j;});})
      .then(function(j){afficher(j.suivi,j.ok?'Votre étiquette prépayée est créée. Vous la recevez aussi par e-mail.':j.erreur);var p=d.getElementById('etiquette');if(p)p.scrollIntoView({behavior:'smooth',block:'start'});})
      .catch(function(er){b.disabled=false;b.textContent='Créer mon étiquette prépayée';err.hidden=false;err.textContent=er.message||'La création n’a pas abouti. Réessayez dans un instant, ou écrivez-nous à contact@maison-lignee.fr.';});
  }

  function afficher(s,message){
    clearTimeout(minuteur);
    // Étiquette en préparation : la page redemande toutes les 4 secondes, pendant 2 minutes au plus.
    if(s.etiquette&&s.etiquette.statut==='attente'&&attente<30){attente++;minuteur=setTimeout(function(){fetch(API+'/suivi?c='+encodeURIComponent(c)).then(function(r){return r.json();}).then(function(j){if(j&&j.numero)afficher(j);}).catch(function(){});},4000);}
    var idx=s.etapes.map(function(x){return x.cle;}).indexOf(s.etapeFrise||s.etape);
    var h=d.querySelector('.heros-texte h1');
    if(h&&s.prenom)h.innerHTML=e(s.prenom)+', votre souvenir <em>pas à pas.</em>';
    var frise=s.etape==='annulee'?'':'<ol class="sv-frise" aria-label="Étapes de la commande">'+s.etapes.map(function(x,i){
      return '<li class="'+(i<idx?'fait':i===idx?'ici':'')+'"'+(i===idx?' aria-current="step"':'')+'><span>'+e(x.nom)+(x.date&&i<=idx?'<small>'+e(court(x.date))+'</small>':'')+'</span></li>';}).join('')+'</ol>';
    var lignes=(s.lignes||[]).map(function(l){return '<div><span>'+e(l.libelle)+(l.quantite>1?' × '+l.quantite:'')+'</span><span>'+eur(l.montant)+'</span></div>';}).join('');
    var choix=(s.choix||[]).map(function(x){return '<div><span class="sv-gris">'+e(x[0])+'</span><span style="text-align:right;white-space:pre-line">'+e(x[1])+'</span></div>';}).join('');
    var journal=(s.journal||[]).filter(function(j){return j.texte||j.titre||(j.photos&&j.photos.length);}).map(function(j){
      return '<li class="'+(j.par==='client'?'client':'')+'"><span class="sv-gris">'+e(date(j.date,true))+(j.etape?' · <b>'+e((s.etapes.filter(function(x){return x.cle===j.etape;})[0]||{nom:j.etape==='annulee'?'Annulée':''}).nom)+'</b>':'')+'</span>'+(j.titre?'<b>'+e(j.titre)+'</b>':'')+(j.texte?'<div style="white-space:pre-line">'+e(j.texte)+'</div>':'')+photos(j.photos)+'</li>';}).join('');

    z.innerHTML=(message?'<p class="sv-info" role="status">'+e(message)+'</p>':'')+
      '<div class="sv-carte"><p class="sv-sur">Commande '+e(s.numero)+'</p><h2>'+e(s.objetNom)+(s.quantite>1?' × '+s.quantite:'')+'</h2><p class="sv-gris">Commandée le '+e(date(s.date))+' · retour '+(s.livraison==='domicile'?'à domicile':'en point relais')+'</p>'+frise+'</div>'+
      maintenant(s)+carteRetour(s)+
      (journal?'<div class="sv-carte"><p class="sv-sur">Les nouvelles de l’atelier</p><ul class="sv-journal">'+journal+'</ul></div>':'')+
      '<details class="sv-carte"><summary style="cursor:pointer"><b>Le détail de votre commande</b></summary><div class="sv-lignes" style="margin-top:.8rem">'+lignes+(s.livraison!=='domicile'?'<div><span>Retour en point relais</span><span>inclus</span></div>':'')+'<div><b>Total payé TTC</b><b>'+eur(s.total)+'</b></div>'+choix+'</div></details>'+
      (s.peutAnnuler?'<div class="sv-carte"><p class="sv-gris">Tant que la confection n’a pas commencé, vous pouvez annuler&nbsp;: vous êtes remboursé intégralement (<a href="cgv">CGV</a>, article&nbsp;7). <button class="sv-lien" type="button" data-a="ouvrir-annuler">Annuler ma commande</button></p>'+
        '<div data-zone="annuler" hidden style="display:grid;gap:.7rem"><p>Voulez-vous vraiment annuler&nbsp;? Le remboursement de '+eur(s.total)+' est lancé tout de suite'+(s.etape!=='payee'?', et ses vêtements vous sont renvoyés à nos frais':'')+'.</p><label for="sv-pourquoi" class="sv-gris">Un mot pour nous (facultatif)</label><textarea id="sv-pourquoi" maxlength="1000"></textarea><div class="sv-actions"><button class="btn" type="button" data-a="annuler" style="background:#9B3B2E;border-color:#9B3B2E">Oui, annuler et être remboursé</button><button class="btn sec" type="button" data-a="fermer-annuler">Non, je garde ma commande</button></div></div></div>':'')+
      '<p class="note">Une question&nbsp;? Écrivez-nous à '+CONTACT+' en indiquant votre numéro '+e(s.numero)+', ou <a href="contact#formulaire">demandez à être rappelé</a>. Gardez cette page&nbsp;: son lien vous est personnel.</p>';

    var fe=z.querySelector('form[data-form=etiquette]');if(fe)fe.addEventListener('submit',function(ev){ev.preventDefault();envoyerEtiquette(fe,s);});
    var fr=z.querySelector('form[data-form=retour]');if(fr)fr.addEventListener('submit',function(ev){ev.preventDefault();envoyerRetour(fr,s);});
    [].forEach.call(z.querySelectorAll('[data-a]'),function(b){b.addEventListener('click',function(){
      var a=b.getAttribute('data-a'),zone=function(n){return z.querySelector('[data-zone='+n+']');};
      if(a==='ouvrir-retour'){ouvrirRetour=true;afficher(s);var q=d.getElementById('retour');if(q)q.scrollIntoView({behavior:'smooth',block:'start'});}
      else if(a==='fermer-retour'){ouvrirRetour=false;afficher(s);}
      else if(a==='chercher-points'){chercherPoints(b.closest('form'));}
      else if(a==='ouvrir-modifier'){zone('modifier').hidden=false;z.querySelector('#sv-message').focus();}
      else if(a==='ouvrir-annuler'){zone('annuler').hidden=false;}
      else if(a==='fermer-annuler'){zone('annuler').hidden=true;}
      else if(a==='modifier'){var m=z.querySelector('#sv-message').value.trim();if(m.length<3){z.querySelector('#sv-message').focus();return;}action('modifier',m,b);}
      else if(a==='annuler'){action('annuler',(z.querySelector('#sv-pourquoi')||{}).value,b);}
      else action(a,'',b);
    });});
    if(location.hash==='#etiquette'&&!message){var q=d.getElementById('etiquette');if(q)setTimeout(function(){q.scrollIntoView({behavior:'smooth'});},300);}
    if(location.hash==='#retour'&&!message){var rr=d.getElementById('retour');if(rr)setTimeout(function(){rr.scrollIntoView({behavior:'smooth'});},300);}
    if(location.hash==='#proposition'&&s.proposition){var p=d.getElementById('proposition');if(p)setTimeout(function(){p.scrollIntoView({behavior:'smooth'});},300);}
  }

  charger();
})();
