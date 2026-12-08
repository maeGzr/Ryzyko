// Ryzyko – app.js (membre B : Front)
// ----------------------------------------------------------------------------
// Logique de l'interface, en JavaScript vanilla (aucun framework, aucun build).
//
// La page est servie par le même serveur Express que l'API (port 3000). Les
// appels partent donc vers des URL relatives (« /api/risques ») : le navigateur
// et l'API sont sur la même origine, aucun réglage CORS n'est nécessaire.
//
// Routes de l'API utilisées (champs identiques à la table « risques ») :
//   GET    /api/risques     -> 200 + tableau des risques
//   POST   /api/risques     -> 201 + risque créé, ou 400 si données invalides
//   PUT    /api/risques/:id -> 200 + risque modifié, 400 ou 404
//   DELETE /api/risques/:id -> 204 sans contenu, ou 404
// En cas d'erreur, le backend répond { "erreur": "message" }.
//
// Sommaire
//   1. Constantes et éléments de la page
//   2. Fonctions utilitaires
//   3. Appels vers l'API
//   4. Criticité
//   5. Chargement et affichage de la liste
//   6. Recherche, filtres et tri
//   7. Tableau de bord (indicateurs, matrice, priorités, répartition)
//   8. Formulaire de création et de modification
//   9. Suppression
//  10. Export CSV
//  11. Notifications, logo, raccourcis clavier
//  12. Démarrage
// ----------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// 1. Constantes et éléments de la page
// ---------------------------------------------------------------------------

const URL_API = '/api/risques';

// Bornes de la criticité : vert de 1 à 6, orange de 7 à 14, rouge de 15 à 25.
const SEUIL_MOYEN = 7;
const SEUIL_ELEVE = 15;

const LIBELLE_NIVEAU = { faible: 'Faible', moyen: 'Moyen', eleve: 'Élevé' };

// Valeurs fixées par le contrat d'API (identiques à celles acceptées par le backend).
const CATEGORIES = ['Technique', 'Humain', 'Juridique', 'Financier'];
const STATUTS = ['Identifié', 'En traitement', 'Maîtrisé', 'Accepté'];

// v2 : délai de traitement (en jours) selon la dangerosité. Mêmes valeurs que le backend.
const DELAI_TRAITEMENT = { eleve: 30, moyen: 90, faible: 180 };
// Une échéance est signalée « proche » quand il reste 7 jours ou moins.
const JOURS_ECHEANCE_PROCHE = 7;

// Un risque « Maîtrisé » ou « Accepté » est considéré comme traité.
const STATUTS_TRAITES = ['Maîtrisé', 'Accepté'];

// Classe CSS de chaque statut (écrite sans accent ni espace).
const CLASSE_STATUT = {
  'Identifié': 'identifie',
  'En traitement': 'en-traitement',
  'Maîtrisé': 'maitrise',
  'Accepté': 'accepte',
};

// Libellés des notes de 1 à 5, affichés à côté des boutons du formulaire.
const ECHELLE = {
  probabilite: ['Rare', 'Peu probable', 'Possible', 'Probable', 'Quasi certain'],
  impact: ['Négligeable', 'Mineur', 'Modéré', 'Majeur', 'Critique'],
};

// Champs texte du formulaire : leur name est le nom de la colonne dans la table.
const CHAMPS_TEXTE = ['titre', 'description', 'categorie', 'statut', 'proprietaire', 'mesure'];

// Petit raccourci pour retrouver un élément de la page par son id.
const $ = (id) => document.getElementById(id);

// Liste et outils
const corpsRisques = $('corps-risques');
const compteur = $('compteur');
const champRecherche = $('recherche');
const filtreCategorie = $('filtre-categorie');
const filtreNiveau = $('filtre-niveau');
const filtreStatut = $('filtre-statut');
const filtreOrigine = $('filtre-origine');
const selecteurTri = $('tri');
const boutonReinitialiser = $('bouton-reinitialiser');
const enTetesTri = document.querySelectorAll('.tableau th[data-tri]');
const NB_COLONNES = document.querySelector('.tableau thead tr').cells.length;

// Formulaire
const fenetre = $('fenetre-formulaire');
const formulaire = $('formulaire');
const titreFormulaire = $('titre-formulaire');
const messageFormulaire = $('message-formulaire');
const boutonEnregistrer = $('bouton-enregistrer');
const apercuCalcul = $('apercu-calcul');
const apercuBadge = $('apercu-badge');
const miniMatrice = $('mini-matrice');
const conseilMesure = $('conseil-mesure');

// Tableau de bord
const matrice = $('matrice');
const boutonMatriceEffacer = $('matrice-effacer');
const cartesNiveau = document.querySelectorAll('.indicateur[data-niveau]');

// Suppression et notifications
const fenetreSuppression = $('fenetre-suppression');
const texteSuppression = $('texte-suppression');
const notification = $('notification');


// ---------------------------------------------------------------------------
// État de la page
// ---------------------------------------------------------------------------

// Derniers risques reçus de l'API : c'est la référence pour tout l'affichage.
let risques = [];

// id du risque en cours de modification, ou null pour une création.
let idEnModification = null;

// Case de la matrice utilisée comme filtre : { probabilite, impact }, ou null.
let celluleChoisie = null;

// v2 : true tant que l'échéance du formulaire suit la criticité (pas modifiée à la main).
let echeanceAutomatique = true;

// id du dernier risque créé ou modifié, mis en surbrillance quelques secondes.
let idSurligne = null;


// ---------------------------------------------------------------------------
// 2. Fonctions utilitaires
// ---------------------------------------------------------------------------

// Crée un élément <balise> avec une classe CSS et un contenu (texte ou éléments).
// Le texte passe toujours par textContent : une donnée venant de la base n'est
// jamais interprétée comme du HTML, ce qui bloque les injections de script (XSS).
function creerElement(balise, classe, ...contenus) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  for (const contenu of contenus) {
    if (contenu instanceof Node) element.append(contenu);
    else if (contenu !== undefined && contenu !== null) element.append(String(contenu));
  }
  return element;
}

// Renvoie le texte d'un champ, ou « — » s'il est vide.
function texteOuTiret(valeur) {
  const texte = String(valeur ?? '').trim();
  return texte || '—';
}

// Convertit une valeur en nombre, ou renvoie null si elle est absente ou non numérique.
function enNombre(valeur) {
  if (valeur === null || valeur === undefined || valeur === '') return null;
  const nombre = Number(valeur);
  return Number.isFinite(nombre) ? nombre : null;
}

// Lit une date renvoyée par l'API (« 2026-12-07 » ou « 2026-12-07 14:30:00 »)
// et renvoie son horodatage, ou 0 si elle est illisible.
function enDate(valeur) {
  const date = new Date(String(valeur ?? '').replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

// Formate une date pour l'affichage : 07/12/2026.
function formaterDate(valeur) {
  if (!valeur) return '—';
  const texte = String(valeur);

  // Date seule : on la découpe soi-même. new Date() la lirait en heure de Greenwich
  // et pourrait l'afficher la veille selon le fuseau horaire.
  const dateSeule = texte.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateSeule) return `${dateSeule[3]}/${dateSeule[2]}/${dateSeule[1]}`;

  const horodatage = enDate(texte);
  return horodatage ? new Date(horodatage).toLocaleDateString('fr-FR') : texte;
}

// v2 : date du jour + nbJours, au format AAAA-MM-JJ (heure locale).
function dansNJours(nbJours) {
  const d = new Date();
  d.setDate(d.getDate() + nbJours);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// v2 : nombre de jours entre aujourd'hui et une date AAAA-MM-JJ (négatif si elle est passée).
function joursAvant(texte) {
  const [a, m, j] = String(texte).split('-').map(Number);
  const maintenant = new Date();
  const aujourdhui = Date.UTC(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  return Math.round((Date.UTC(a, m - 1, j) - aujourdhui) / 86400000);
}

// Minuscules et sans accents : « electrique » trouve « Électrique ».
function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD') // sépare les accents des lettres (é devient e + ´)
    .replace(/[̀-ͯ]/g, '') // retire les accents
    .toLowerCase();
}

// « 1 risque », « 3 risques »
function pluriel(nombre, mot) {
  return `${nombre} ${mot}${nombre > 1 ? 's' : ''}`;
}

// Icône SVG en trait (mêmes réglages que les icônes écrites dans index.html).
function creerIcone(chemin) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icone');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', chemin);
  svg.append(path);
  return svg;
}

const ICONE_MODIFIER = 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4';
const ICONE_SUPPRIMER = 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13';


// ---------------------------------------------------------------------------
// 3. Appels vers l'API
// ---------------------------------------------------------------------------

// Envoie une requête à l'API et renvoie la réponse convertie en objet JavaScript.
// Si l'appel échoue, la promesse est rejetée avec le message du serveur.
async function appelerAPI(chemin, options) {
  let reponse;

  try {
    reponse = await fetch(chemin, options);
  } catch {
    // fetch échoue quand le serveur ne répond pas (arrêté, mauvais port…).
    afficherConnexion(false);
    throw new Error("Impossible de joindre le serveur. Vérifiez qu'il est démarré (npm start dans le dossier backend).");
  }
  afficherConnexion(true);

  // v2 : session expirée ou absente -> retour à la page de connexion.
  if (reponse.status === 401) {
    allerALaConnexion();
    throw new Error('Votre session a expiré. Reconnectez-vous.');
  }

  if (!reponse.ok) {
    throw new Error(await lireMessageErreur(reponse));
  }

  // Une réponse peut être vide (code 204) : on ne la convertit pas en JSON.
  const texte = await reponse.text();
  return texte ? JSON.parse(texte) : null;
}

// Extrait le message d'une réponse refusée par l'API (code 400 ou 404).
async function lireMessageErreur(reponse) {
  const texte = await reponse.text();

  try {
    const corps = JSON.parse(texte) || {};
    // Notre backend répond { "erreur": "…" }. Les autres clés sont gardées par sécurité.
    for (const cle of ['erreur', 'error', 'message', 'erreurs']) {
      const valeur = corps[cle];
      if (typeof valeur === 'string' && valeur) return valeur;
      if (Array.isArray(valeur) && valeur.length) return valeur.join(' · ');
    }
  } catch {
    // Réponse non JSON (page HTML d'Express) : on garde seulement le code.
  }

  if (reponse.status === 404) return "Ce risque n'existe plus (il a peut-être été supprimé).";
  return `Le serveur a refusé la demande (erreur ${reponse.status}).`;
}

const OPTIONS_JSON = { headers: { 'Content-Type': 'application/json' } };

const api = {
  lister: () => appelerAPI(URL_API),
  creer: (donnees) => appelerAPI(URL_API, { ...OPTIONS_JSON, method: 'POST', body: JSON.stringify(donnees) }),
  modifier: (id, donnees) =>
    appelerAPI(`${URL_API}/${id}`, { ...OPTIONS_JSON, method: 'PUT', body: JSON.stringify(donnees) }),
  supprimer: (id) => appelerAPI(`${URL_API}/${id}`, { method: 'DELETE' }),
};

// Pastille « API connectée » / « Serveur injoignable » dans l'en-tête.
function afficherConnexion(ok) {
  $('connexion').className = `connexion ${ok ? 'connexion--ok' : 'connexion--ko'}`;
  $('connexion-texte').textContent = ok ? 'API connectée' : 'Serveur injoignable';
}


// ---------------------------------------------------------------------------
// 4. Criticité
// ---------------------------------------------------------------------------

// Criticité d'un risque : renvoyée par le backend (probabilite × impact).
// Si le champ manque, on la recalcule de la même façon.
function criticiteDe(risque) {
  const recue = enNombre(risque.criticite);
  if (recue !== null) return recue;
  return (enNombre(risque.probabilite) ?? 0) * (enNombre(risque.impact) ?? 0);
}

// Position actuelle d'un risque : son risque résiduel s'il est renseigné (le
// risque après traitement), sinon son évaluation de départ. C'est elle qui
// place le risque dans la matrice et compte dans les cartes Élevés / Moyens /
// Faibles : un risque maîtrisé réduit à 1 × 1 passe donc dans le vert.
function positionActuelle(risque) {
  const p = enNombre(risque.probabilite_residuelle);
  const i = enNombre(risque.impact_residuel);
  if (p !== null && i !== null) return { probabilite: p, impact: i };
  return { probabilite: enNombre(risque.probabilite), impact: enNombre(risque.impact) };
}

function criticiteActuelle(risque) {
  const { probabilite, impact } = positionActuelle(risque);
  return (probabilite ?? 0) * (impact ?? 0);
}

// « faible » (1 à 6), « moyen » (7 à 14) ou « eleve » (15 à 25).
function niveauDe(criticite) {
  if (criticite >= SEUIL_ELEVE) return 'eleve';
  if (criticite >= SEUIL_MOYEN) return 'moyen';
  return 'faible';
}

// Badge coloré : par exemple « 12 Moyen » sur fond orange.
function remplirBadge(badge, criticite) {
  const niveau = niveauDe(criticite);
  badge.className = `badge badge--${niveau}`;
  badge.replaceChildren(creerElement('strong', 'badge__valeur', criticite), LIBELLE_NIVEAU[niveau]);
  badge.title = `Criticité ${criticite} sur 25 : risque ${LIBELLE_NIVEAU[niveau].toLowerCase()}`;
}

function creerBadge(criticite) {
  const badge = creerElement('span');
  remplirBadge(badge, criticite);
  return badge;
}

function creerStatut(statut) {
  if (!statut) return document.createTextNode('—');
  return creerElement('span', `statut statut--${CLASSE_STATUT[statut] ?? ''}`, statut);
}


// v2 : état de l'échéance d'un risque. null si le risque est traité ou sans échéance.
// Sinon { jours, etat } avec etat = « depasse », « proche » ou « ok ».
function etatEcheance(risque) {
  if (!risque.echeance || STATUTS_TRAITES.includes(risque.statut)) return null;
  const jours = joursAvant(risque.echeance);
  return { jours, etat: jours < 0 ? 'depasse' : jours <= JOURS_ECHEANCE_PROCHE ? 'proche' : 'ok' };
}

function texteDelai(jours) {
  if (jours < 0) return `En retard de ${pluriel(-jours, 'jour')}`;
  if (jours === 0) return "Aujourd'hui";
  return `Dans ${pluriel(jours, 'jour')}`;
}

// Cellule « Échéance » : date et, si besoin, pastille « En retard » ou « Dans 3 jours ».
function creerCelluleEcheance(risque) {
  const etat = etatEcheance(risque);
  const bloc = creerElement('div', `echeance${etat ? '' : ' echeance--traite'}`, formaterDate(risque.echeance));
  if (etat && etat.etat !== 'ok') {
    bloc.append(creerElement('span', `echeance__etat echeance__etat--${etat.etat === 'depasse' ? 'depasse' : 'bientot'}`, texteDelai(etat.jours)));
  }
  if (!etat && risque.echeance) bloc.title = 'Risque traité : plus de délai à surveiller';
  const cellule = creerElement('td', 'cellule-echeance', bloc);
  cellule.dataset.label = 'Échéance';
  return cellule;
}


// ---------------------------------------------------------------------------
// 5. Chargement et affichage de la liste
// ---------------------------------------------------------------------------

// Demande la liste à l'API puis met toute la page à jour.
async function chargerRisques() {
  if (risques.length === 0) afficherSquelette();
  compteur.textContent = 'Mise à jour…';

  try {
    const liste = await api.lister();
    if (!Array.isArray(liste)) throw new Error("L'API n'a pas renvoyé un tableau de risques.");
    risques = liste;
    afficherTout();
  } catch (erreur) {
    if (risques.length === 0) {
      afficherLigneMessage(erreur.message, 'erreur');
      compteur.textContent = '';
    } else {
      afficherTout(); // on garde la liste déjà affichée
      notifier(erreur.message, 'erreur');
    }
  }
}

function afficherTout() {
  afficherListe();
  afficherTableauDeBord();
  // v2 : l'indicateur « écarts d'audit ouverts » dépend du registre (tableau-de-bord.js)
  if (typeof afficherTableauConformite === 'function') afficherTableauConformite();
}

// Redessine le tableau et le compteur avec les filtres en cours.
function afficherListe() {
  const resultat = trier(filtrer(risques));
  corpsRisques.replaceChildren(...resultat.map(creerLigne));

  if (risques.length === 0) {
    afficherEtatVide();
  } else if (resultat.length === 0) {
    afficherLigneMessage('Aucun risque ne correspond à ces filtres.');
  }

  compteur.textContent =
    resultat.length === risques.length
      ? pluriel(risques.length, 'risque') + ' au registre'
      : `${resultat.length} sur ${pluriel(risques.length, 'risque')}`;

  boutonReinitialiser.hidden = !filtresActifs();
  majEnTetesTri();
  majCartesNiveau();
  afficherMatrice();
}

// Lignes grises animées pendant le premier chargement.
function afficherSquelette() {
  const lignes = [];
  for (let n = 0; n < 4; n++) {
    const cellule = creerElement('td', '', creerElement('span', 'squelette'));
    cellule.colSpan = NB_COLONNES;
    lignes.push(creerElement('tr', 'ligne-squelette', cellule));
  }
  corpsRisques.replaceChildren(...lignes);
}

// Une seule ligne de message (liste filtrée vide ou erreur).
function afficherLigneMessage(texte, type = '') {
  const cellule = creerElement('td', `ligne-message ${type ? 'ligne-message--' + type : ''}`, texte);
  cellule.colSpan = NB_COLONNES;
  corpsRisques.replaceChildren(creerElement('tr', '', cellule));
}

// Registre vide : un message d'accueil et un bouton pour créer le premier risque.
function afficherEtatVide() {
  const bouton = creerElement('button', 'bouton bouton--primaire', 'Ajouter le premier risque');
  bouton.type = 'button';
  bouton.addEventListener('click', () => ouvrirFormulaire());

  const cellule = creerElement(
    'td',
    'ligne-message',
    creerElement('strong', 'etat-vide__titre', 'Le registre est vide'),
    creerElement('span', 'etat-vide__texte', 'Recensez votre premier risque : il apparaîtra ici et dans la matrice.'),
    bouton,
  );
  cellule.colSpan = NB_COLONNES;
  corpsRisques.replaceChildren(creerElement('tr', '', cellule));
}

// Cellule de texte secondaire, coupée avec « … » si elle est trop longue.
// data-label sert d'intitulé quand le tableau s'affiche en cartes sur mobile.
// v2 : mesure de traitement + avancement du plan d'action (ex. « Plan : 1 / 3 »).
function creerCelluleMesure(risque) {
  const cellule = creerCellule(risque.mesure, 'Mesure', 'cellule-secondaire cellule-mesure');
  const total = enNombre(risque.nb_actions) ?? 0;
  if (total > 0) {
    const faites = enNombre(risque.nb_actions_terminees) ?? 0;
    const plan = creerElement('span', `plan-liste${faites === total ? ' plan-liste--fini' : ''}`, `Plan : ${faites} / ${pluriel(total, 'action')}`);
    plan.title = `${faites} action(s) terminée(s) sur ${total}`;
    cellule.append(plan);
  }
  return cellule;
}

function creerCellule(valeur, intitule, classe = 'cellule-secondaire') {
  const cellule = creerElement('td', classe, texteOuTiret(valeur));
  cellule.title = texteOuTiret(valeur);
  cellule.dataset.label = intitule;
  return cellule;
}

// Construit une ligne <tr> du tableau pour un risque.
function creerLigne(risque) {
  const criticite = criticiteDe(risque);

  // Colonne « Risque » : titre cliquable, catégorie et description.
  const titre = creerElement('button', 'risque__titre', texteOuTiret(risque.titre));
  titre.type = 'button';
  titre.title = 'Modifier ce risque';
  titre.addEventListener('click', () => ouvrirFormulaire(risque));

  const blocRisque = creerElement('div', 'risque', titre);
  const infos = creerElement('div', 'risque__infos');
  if (risque.categorie) infos.append(creerElement('span', 'categorie', risque.categorie));
  // v2 : risque créé par un écart d'audit (NIS2 ou ISO 27001)
  if (risque.origine) {
    const referentiel = risque.origine.split('|')[1] === 'ISO27001' ? 'ISO 27001' : 'NIS2';
    const pastille = creerElement('span', 'categorie categorie--audit', `Audit ${referentiel}`);
    pastille.title = "Risque créé automatiquement à partir d'un écart d'audit";
    infos.append(pastille);
  }
  if (risque.description) {
    const description = creerElement('span', 'risque__description', risque.description);
    description.title = risque.description;
    infos.append(description);
  }
  blocRisque.append(infos);

  // Colonne « Criticité » : badge + détail du calcul.
  const celluleCriticite = creerElement(
    'td',
    'cellule-criticite',
    creerBadge(criticite),
    creerElement('span', 'calcul', `P${texteOuTiret(risque.probabilite)} × I${texteOuTiret(risque.impact)}`),
  );
  celluleCriticite.dataset.label = 'Criticité';
  // v2 : criticité résiduelle (après le plan d'action), si elle a été évaluée
  const residuelle = enNombre(risque.criticite_residuelle);
  if (residuelle !== null) {
    const bloc = creerElement('span', `residuel-liste residuel-liste--${niveauDe(residuelle)}`, `→ ${residuelle} résiduel`);
    bloc.title = `Risque résiduel après traitement : P${risque.probabilite_residuelle} × I${risque.impact_residuel} = ${residuelle}`;
    celluleCriticite.append(bloc);
  }

  const celluleStatut = creerElement('td', '', creerStatut(risque.statut));
  celluleStatut.dataset.label = 'Statut';

  const ligne = creerElement('tr', `ligne ligne--${niveauDe(criticite)}`);
  if (risque.id === idSurligne) ligne.classList.add('ligne--surlignee');
  ligne.append(
    creerElement('td', 'cellule-risque', blocRisque),
    celluleCriticite,
    celluleStatut,
    creerCellule(risque.proprietaire, 'Propriétaire'),
    creerCelluleMesure(risque),
    creerCelluleEcheance(risque),
    creerCellule(formaterDate(risque.date_creation), 'Créé le', 'cellule-date'),
    creerCelluleActions(risque),
  );
  return ligne;
}

// Colonne « Actions » : boutons icônes Modifier et Supprimer.
function creerCelluleActions(risque) {
  const modifier = creerElement('button', 'bouton-icone', creerIcone(ICONE_MODIFIER));
  modifier.type = 'button';
  modifier.title = 'Modifier';
  modifier.setAttribute('aria-label', `Modifier le risque « ${risque.titre} »`);
  modifier.addEventListener('click', () => ouvrirFormulaire(risque));

  const supprimer = creerElement('button', 'bouton-icone bouton-icone--danger', creerIcone(ICONE_SUPPRIMER));
  supprimer.type = 'button';
  supprimer.title = 'Supprimer';
  supprimer.setAttribute('aria-label', `Supprimer le risque « ${risque.titre} »`);
  supprimer.addEventListener('click', () => supprimerRisque(risque));

  return creerElement('td', 'cellule-actions', modifier, supprimer);
}


// ---------------------------------------------------------------------------
// 6. Recherche, filtres et tri
// ---------------------------------------------------------------------------

function filtresActifs() {
  return Boolean(
    champRecherche.value.trim() || filtreCategorie.value || filtreNiveau.value || filtreStatut.value || filtreOrigine.value ||
      celluleChoisie,
  );
}

// Garde uniquement les risques qui correspondent à la recherche et aux filtres.
function filtrer(liste) {
  const terme = normaliser(champRecherche.value.trim());

  return liste.filter((risque) => {
    if (filtreCategorie.value && risque.categorie !== filtreCategorie.value) return false;
    // v2 : risques créés par un audit (colonne origine remplie) ou saisis à la main
    if (filtreOrigine.value && (filtreOrigine.value === 'audit') !== Boolean(risque.origine)) return false;
    if (filtreNiveau.value && niveauDe(criticiteActuelle(risque)) !== filtreNiveau.value) return false;
    if (filtreStatut.value === 'retard') {
      if (etatEcheance(risque)?.etat !== 'depasse') return false;
    } else if (filtreStatut.value && risque.statut !== filtreStatut.value) return false;
    const position = positionActuelle(risque);
    if (
      celluleChoisie &&
      (position.probabilite !== celluleChoisie.probabilite || position.impact !== celluleChoisie.impact)
    ) {
      return false;
    }
    if (terme) {
      const texte = normaliser(
        [risque.titre, risque.description, risque.categorie, risque.proprietaire, risque.mesure, risque.statut].join(' '),
      );
      if (!texte.includes(terme)) return false;
    }
    return true;
  });
}

// Fonctions de comparaison, dans l'ordre croissant. En cas d'égalité : id croissant.
const COMPARAISONS = {
  criticite: (a, b) => criticiteDe(a) - criticiteDe(b),
  titre: (a, b) => String(a.titre ?? '').localeCompare(String(b.titre ?? ''), 'fr', { sensitivity: 'base' }),
  date: (a, b) => enDate(a.date_creation) - enDate(b.date_creation) || a.id - b.id,
  statut: (a, b) => STATUTS.indexOf(a.statut) - STATUTS.indexOf(b.statut),
  // Sans échéance : toujours en fin de liste dans l'ordre croissant.
  echeance: (a, b) => String(a.echeance || '9999').localeCompare(String(b.echeance || '9999')),
};

// Le sélecteur de tri contient « cle-sens », par exemple « criticite-desc ».
function lireTri() {
  const [cle, sens] = selecteurTri.value.split('-');
  return { cle: COMPARAISONS[cle] ? cle : 'criticite', sens: sens === 'asc' ? 1 : -1 };
}

function trier(liste) {
  const { cle, sens } = lireTri();
  return [...liste].sort((a, b) => sens * COMPARAISONS[cle](a, b) || a.id - b.id);
}

// Clic sur un en-tête de colonne : trie par cette colonne, un second clic inverse l'ordre.
function trierParColonne(cle) {
  const actuel = lireTri();
  let sens;
  if (actuel.cle === cle) sens = actuel.sens === 1 ? 'desc' : 'asc';
  else sens = cle === 'titre' || cle === 'statut' ? 'asc' : 'desc';
  selecteurTri.value = `${cle}-${sens}`;
  afficherListe();
}

// Flèche ▲ / ▼ sur la colonne triée.
function majEnTetesTri() {
  const { cle, sens } = lireTri();
  for (const th of enTetesTri) {
    const actif = th.dataset.tri === cle;
    th.setAttribute('aria-sort', actif ? (sens === 1 ? 'ascending' : 'descending') : 'none');
  }
}

function reinitialiserFiltres() {
  champRecherche.value = '';
  filtreCategorie.value = '';
  filtreNiveau.value = '';
  filtreStatut.value = '';
  filtreOrigine.value = '';
  celluleChoisie = null;
  afficherListe();
}


// ---------------------------------------------------------------------------
// 7. Tableau de bord
// ---------------------------------------------------------------------------

function afficherTableauDeBord() {
  afficherAlertesEcheances();
  afficherIndicateurs();
  afficherPriorites();
  afficherRepartition();
  afficherStatuts();
}

// v2 : bandeau des risques non traités dont l'échéance est dépassée ou proche.
function afficherAlertesEcheances() {
  const zone = $('alertes-echeances');
  const alertes = risques
    .map((risque) => ({ risque, etat: etatEcheance(risque) }))
    .filter(({ etat }) => etat && etat.etat !== 'ok')
    .sort((a, b) => a.etat.jours - b.etat.jours || criticiteDe(b.risque) - criticiteDe(a.risque));

  zone.hidden = alertes.length === 0;
  if (zone.hidden) return;

  const enRetard = alertes.filter(({ etat }) => etat.etat === 'depasse').length;
  zone.className = `rappels ${enRetard ? 'rappels--retard' : 'rappels--bientot'}`;
  const resume = [
    enRetard ? `${pluriel(enRetard, 'risque')} en retard de traitement` : '',
    alertes.length > enRetard ? `${pluriel(alertes.length - enRetard, 'échéance')} dans les ${JOURS_ECHEANCE_PROCHE} jours` : '',
  ].filter(Boolean).join(' · ');

  const liste = creerElement('ul', 'rappels__liste');
  for (const { risque, etat } of alertes.slice(0, 5)) {
    const bouton = creerElement('button', 'bouton bouton--petit bouton--secondaire', 'Ouvrir');
    bouton.type = 'button';
    bouton.addEventListener('click', () => ouvrirFormulaire(risque));
    liste.append(
      creerElement(
        'li',
        `rappels__element rappels__element--${etat.etat === 'depasse' ? 'depasse' : 'bientot'}`,
        creerBadge(criticiteDe(risque)),
        creerElement('strong', '', texteOuTiret(risque.titre)),
        creerElement('span', 'rappels__delai', `${formaterDate(risque.echeance)} · ${texteDelai(etat.jours).toLowerCase()}`),
        bouton,
      ),
    );
  }
  if (alertes.length > 5) {
    const voir = creerElement('button', 'bouton bouton--petit bouton--fantome', `Voir les ${alertes.length} risques`);
    voir.type = 'button';
    voir.addEventListener('click', () => {
      selecteurTri.value = 'echeance-asc';
      afficherListe();
      $('titre-liste').scrollIntoView({ behavior: 'smooth' });
    });
    liste.append(creerElement('li', '', voir));
  }

  zone.replaceChildren(
    creerElement(
      'p',
      'rappels__titre',
      creerIcone('M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z'),
      resume,
    ),
    liste,
  );
}

// Cartes du haut : total, % traités et nombre de risques par niveau.
function afficherIndicateurs() {
  const total = risques.length;
  const comptes = { faible: 0, moyen: 0, eleve: 0 };
  for (const risque of risques) comptes[niveauDe(criticiteActuelle(risque))] += 1;

  const traites = risques.filter((r) => STATUTS_TRAITES.includes(r.statut)).length;
  const pourcentage = total ? Math.round((traites / total) * 100) : 0;

  $('stat-total').textContent = total;
  $('stat-traites').textContent = `${pourcentage} % maîtrisés ou acceptés`;
  $('jauge-traites').style.width = `${pourcentage}%`;

  for (const niveau of ['faible', 'moyen', 'eleve']) {
    $(`stat-${niveau}`).textContent = comptes[niveau];
    $(`jauge-${niveau}`).style.width = total ? `${(comptes[niveau] / total) * 100}%` : '0';
  }
}

// Une carte de niveau est « enfoncée » quand le filtre de criticité correspond.
function majCartesNiveau() {
  for (const carte of cartesNiveau) {
    carte.setAttribute('aria-pressed', carte.dataset.niveau === filtreNiveau.value);
  }
}

function choisirNiveau(niveau) {
  filtreNiveau.value = filtreNiveau.value === niveau ? '' : niveau;
  afficherListe();
}

// Les 5 risques non traités les plus critiques.
function afficherPriorites() {
  const liste = $('priorites');
  const aTraiter = risques
    .filter((r) => !STATUTS_TRAITES.includes(r.statut))
    .sort((a, b) => criticiteActuelle(b) - criticiteActuelle(a) || a.id - b.id) // v2 : niveau actuel (résiduel s'il existe)
    .slice(0, 5);

  if (aTraiter.length === 0) {
    liste.replaceChildren(
      creerElement('li', 'priorites__vide', risques.length ? 'Tous les risques sont traités. Bravo !' : 'Aucun risque pour le moment.'),
    );
    return;
  }

  liste.replaceChildren(
    ...aTraiter.map((risque) => {
      const bouton = creerElement(
        'button',
        'priorite',
        creerBadge(criticiteActuelle(risque)),
        creerElement('span', 'priorite__titre', texteOuTiret(risque.titre)),
        creerElement('span', 'priorite__proprietaire', risque.proprietaire || 'Sans propriétaire'),
      );
      const etat = etatEcheance(risque);
      if (etat) {
        bouton.append(creerElement('span', `priorite__echeance priorite__echeance--${etat.etat}`, texteDelai(etat.jours)));
        bouton.title = `Modifier ce risque · échéance le ${formaterDate(risque.echeance)}`;
      }
      bouton.type = 'button';
      if (!bouton.title) bouton.title = 'Modifier ce risque';
      bouton.addEventListener('click', () => ouvrirFormulaire(risque));
      return creerElement('li', '', bouton);
    }),
  );
}

// Barres horizontales : nombre de risques par catégorie (cliquables pour filtrer).
function afficherRepartition() {
  const conteneur = $('repartition-categories');
  const max = Math.max(1, ...CATEGORIES.map((c) => risques.filter((r) => r.categorie === c).length));

  conteneur.replaceChildren(
    ...CATEGORIES.map((categorie) => {
      const nombre = risques.filter((r) => r.categorie === categorie).length;
      const barre = creerElement('span', 'repartition__barre');
      barre.style.width = `${(nombre / max) * 100}%`;

      const bouton = creerElement(
        'button',
        'repartition__ligne',
        creerElement('span', 'repartition__nom', categorie),
        creerElement('span', 'repartition__piste', barre),
        creerElement('span', 'repartition__nombre', nombre),
      );
      bouton.type = 'button';
      bouton.setAttribute('aria-pressed', filtreCategorie.value === categorie);
      bouton.title = `Afficher seulement la catégorie ${categorie}`;
      bouton.addEventListener('click', () => {
        filtreCategorie.value = filtreCategorie.value === categorie ? '' : categorie;
        afficherTout();
      });
      return creerElement('li', '', bouton);
    }),
  );
}

// Barre empilée : part de chaque statut, avec sa légende.
function afficherStatuts() {
  const total = risques.length;
  const barre = $('barre-statuts');
  const legende = $('legende-statuts');
  barre.replaceChildren();
  legende.replaceChildren();

  for (const statut of STATUTS) {
    const nombre = risques.filter((r) => r.statut === statut).length;
    const classe = CLASSE_STATUT[statut];
    if (nombre > 0) {
      const segment = creerElement('span', `barre-statuts__segment barre-statuts__segment--${classe}`);
      segment.style.flexGrow = nombre;
      segment.title = `${statut} : ${nombre}`;
      barre.append(segment);
    }
    legende.append(
      creerElement('li', '', creerElement('span', `legende__pastille legende__pastille--${classe}`), `${statut} `, creerElement('strong', '', nombre)),
    );
  }
  barre.classList.toggle('barre-statuts--vide', total === 0);
  barre.setAttribute('aria-label', STATUTS.map((s) => `${s} : ${risques.filter((r) => r.statut === s).length}`).join(', '));
}

// Construit les 25 cases une seule fois : probabilité 5 en haut, impact 1 à gauche.
function creerMatrice() {
  for (let p = 5; p >= 1; p--) {
    matrice.append(creerElement('span', 'matrice__axe', p));
    for (let i = 1; i <= 5; i++) {
      const bouton = creerElement('button', `matrice__case matrice__case--${niveauDe(p * i)}`);
      bouton.type = 'button';
      bouton.dataset.p = p;
      bouton.dataset.i = i;
      bouton.addEventListener('click', () => choisirCellule(p, i));
      matrice.append(bouton);
    }
  }
  matrice.append(creerElement('span'));
  for (let i = 1; i <= 5; i++) matrice.append(creerElement('span', 'matrice__axe', i));
}

// Sélectionne une case (un second clic la désélectionne). Sans argument : retire le filtre.
function choisirCellule(probabilite = null, impact = null) {
  const dejaChoisie = celluleChoisie?.probabilite === probabilite && celluleChoisie?.impact === impact;
  celluleChoisie = probabilite === null || dejaChoisie ? null : { probabilite, impact };
  afficherListe();
}

// Nombre de risques dans chaque case et case sélectionnée.
function afficherMatrice() {
  const comptes = {};
  for (const risque of risques) {
    // v2 : un risque traité est placé selon son risque résiduel (voir positionActuelle).
    const { probabilite, impact } = positionActuelle(risque);
    const cle = `${probabilite}-${impact}`;
    comptes[cle] = (comptes[cle] ?? 0) + 1;
  }

  for (const bouton of matrice.querySelectorAll('.matrice__case')) {
    const p = Number(bouton.dataset.p);
    const i = Number(bouton.dataset.i);
    const nombre = comptes[`${p}-${i}`] ?? 0;
    const choisie = celluleChoisie?.probabilite === p && celluleChoisie?.impact === i;
    const description = `Probabilité ${p} × impact ${i} = criticité ${p * i} : ${pluriel(nombre, 'risque')}`;

    bouton.textContent = nombre || '';
    bouton.classList.toggle('matrice__case--vide', nombre === 0);
    bouton.disabled = nombre === 0 && !choisie; // une case vide n'aurait rien à filtrer
    bouton.setAttribute('aria-pressed', choisie);
    bouton.setAttribute('aria-label', description);
    bouton.title = description;
  }
  boutonMatriceEffacer.hidden = celluleChoisie === null;
}


// ---------------------------------------------------------------------------
// 8. Formulaire de création et de modification
// ---------------------------------------------------------------------------

// Crée les 5 boutons radio d'une note (probabilité ou impact) et la mini-matrice.
function creerChoixNotes() {
  for (const nom of ['probabilite', 'impact']) {
    const conteneur = $(`choix-${nom}`);
    for (let note = 1; note <= 5; note++) {
      const radio = creerElement('input');
      radio.type = 'radio';
      radio.name = nom;
      radio.value = note;
      radio.id = `${nom}-${note}`;
      radio.addEventListener('change', majApercu);

      const label = creerElement('label', `note__bouton note__bouton--${note}`, note);
      label.htmlFor = radio.id;
      label.title = `${note} : ${ECHELLE[nom][note - 1]}`;
      conteneur.append(radio, label);
    }
  }

  for (let p = 5; p >= 1; p--) {
    for (let i = 1; i <= 5; i++) {
      const caseMini = creerElement('span', `mini-matrice__case mini-matrice__case--${niveauDe(p * i)}`);
      caseMini.dataset.p = p;
      caseMini.dataset.i = i;
      miniMatrice.append(caseMini);
    }
  }
}

// Ouvre la fenêtre. Sans argument : formulaire vide (création).
// Avec un risque : formulaire pré-rempli (modification).
function ouvrirFormulaire(risque = null) {
  formulaire.reset();
  idEnModification = risque ? risque.id : null;

  titreFormulaire.textContent = risque ? `Modifier le risque n° ${risque.id}` : 'Nouveau risque';
  boutonEnregistrer.textContent = libelleBoutonEnregistrer();

  // Chaque champ porte le même nom (attribut name) que la colonne de la table.
  // v2 : un risque existant garde son échéance ; un nouveau risque la reçoit selon la criticité.
  echeanceAutomatique = !risque;
  if (risque) {
    for (const nom of CHAMPS_TEXTE) formulaire.elements[nom].value = risque[nom] ?? '';
    formulaire.elements.echeance.value = risque.echeance ?? '';
    // Pour un groupe de boutons radio, .value coche le bouton qui a cette valeur.
    formulaire.elements.probabilite.value = String(risque.probabilite ?? '');
    formulaire.elements.impact.value = String(risque.impact ?? '');
    formulaire.elements.probabilite_residuelle.value = String(risque.probabilite_residuelle ?? '');
    formulaire.elements.impact_residuel.value = String(risque.impact_residuel ?? '');
  }

  // v2 : plan d'action du risque (plans.js)
  afficherPlanAction(risque);

  effacerErreurs();
  majApercu();
  fenetre.showModal();
  formulaire.elements.titre.focus();
}

function fermerFormulaire() {
  fenetre.close();
}

// Appelée à chaque fermeture, y compris avec la touche Échap.
function reinitialiserFormulaire() {
  formulaire.reset();
  idEnModification = null;
  effacerErreurs();
  majApercu();
}

// Calcul de la criticité en direct : texte, badge et case allumée dans la mini-matrice.
function majApercu() {
  const probabilite = formulaire.elements.probabilite.value;
  const impact = formulaire.elements.impact.value;
  const complet = probabilite !== '' && impact !== '';

  $('texte-probabilite').textContent = probabilite ? `· ${ECHELLE.probabilite[probabilite - 1]}` : '';
  $('texte-impact').textContent = impact ? `· ${ECHELLE.impact[impact - 1]}` : '';
  apercuCalcul.textContent = `${probabilite || '–'} × ${impact || '–'}`;

  if (complet) {
    remplirBadge(apercuBadge, Number(probabilite) * Number(impact));
  } else {
    apercuBadge.className = 'badge badge--neutre';
    apercuBadge.replaceChildren('–');
  }

  for (const caseMini of miniMatrice.children) {
    caseMini.classList.toggle(
      'mini-matrice__case--active',
      complet && caseMini.dataset.p === probabilite && caseMini.dataset.i === impact,
    );
  }

  majEcheanceConseillee(complet ? Number(probabilite) * Number(impact) : null);
  majResiduel(complet ? Number(probabilite) * Number(impact) : null);

  // Conseil (non bloquant) : un risque élevé sans mesure de traitement.
  const eleve = complet && Number(probabilite) * Number(impact) >= SEUIL_ELEVE;
  conseilMesure.hidden = !(eleve && !formulaire.elements.mesure.value.trim());
}

// v2 : propose l'échéance selon la criticité. Tant que l'utilisateur n'a pas choisi
// une date lui-même, le champ suit la criticité ; sinon un bouton permet de l'appliquer.
function majEcheanceConseillee(criticite) {
  const champ = formulaire.elements.echeance;
  const aide = $('aide-echeance');
  const bouton = $('bouton-echeance-conseillee');

  if (criticite === null) {
    aide.textContent = "Choisissez la probabilité et l'impact : l'échéance sera proposée selon la criticité.";
    bouton.hidden = true;
    if (echeanceAutomatique) champ.value = '';
    return;
  }

  const niveau = niveauDe(criticite);
  const conseillee = dansNJours(DELAI_TRAITEMENT[niveau]);
  if (echeanceAutomatique) champ.value = conseillee;
  aide.textContent = `Délai conseillé pour un risque ${LIBELLE_NIVEAU[niveau].toLowerCase()} : ${DELAI_TRAITEMENT[niveau]} jours, soit le ${formaterDate(conseillee)}.`;
  bouton.hidden = champ.value === conseillee;
  bouton.dataset.date = conseillee;
}

// v2 : compare la criticité résiduelle à la criticité initiale dans le formulaire.
function majResiduel(initiale) {
  const zone = $('residuel-comparaison');
  const p = formulaire.elements.probabilite_residuelle.value;
  const i = formulaire.elements.impact_residuel.value;
  if (!p || !i) {
    zone.replaceChildren(p || i ? 'Choisissez les deux notes.' : '');
    return;
  }
  const residuelle = Number(p) * Number(i);
  const contenu = ['= ', creerBadge(residuelle)];
  if (initiale !== null) {
    const ecart = residuelle - initiale;
    contenu.push(
      creerElement(
        'span',
        ecart <= 0 ? 'residuel__gain' : 'residuel__alerte',
        ecart < 0 ? ` ${ecart} par rapport au risque initial` : ecart === 0 ? ' inchangé' : ` +${ecart} : plus élevé que le risque initial`,
      ),
    );
  }
  zone.replaceChildren(...contenu);
}

// Lit le formulaire. Les clés de l'objet sont les noms des colonnes de la table.
function lireFormulaire() {
  const donnees = Object.fromEntries(new FormData(formulaire));
  for (const nom in donnees) donnees[nom] = String(donnees[nom]).trim();
  return donnees;
}

function estNoteValide(valeur) {
  const nombre = Number(valeur);
  return valeur !== undefined && valeur !== '' && Number.isInteger(nombre) && nombre >= 1 && nombre <= 5;
}

// Vérifie les règles du contrat avant d'appeler l'API.
// Renvoie un objet { nomDuChamp: message }, vide si tout est correct.
function validerFormulaire(donnees) {
  const erreurs = {};
  if (!donnees.titre) erreurs.titre = 'Le titre est obligatoire.';
  if (!CATEGORIES.includes(donnees.categorie)) erreurs.categorie = 'Choisissez une catégorie.';
  if (!estNoteValide(donnees.probabilite)) erreurs.probabilite = 'Choisissez une probabilité de 1 à 5.';
  if (!estNoteValide(donnees.impact)) erreurs.impact = 'Choisissez un impact de 1 à 5.';
  if (!donnees.echeance) erreurs.echeance = "Choisissez une échéance de traitement.";
  if (Boolean(donnees.probabilite_residuelle) !== Boolean(donnees.impact_residuel)) {
    erreurs.probabilite_residuelle = 'Pour le risque résiduel, choisissez la probabilité et l’impact (ou aucun des deux).';
  }
  return erreurs;
}

// Affiche chaque erreur sous son champ et met le premier champ en erreur au focus.
function afficherErreursChamps(erreurs) {
  effacerErreurs();
  for (const [nom, texte] of Object.entries(erreurs)) {
    formulaire.querySelector(`[data-erreur="${nom}"]`).textContent = texte;
    const champ = formulaire.elements[nom];
    const elements = champ instanceof RadioNodeList ? [...champ] : [champ];
    for (const element of elements) element.setAttribute('aria-invalid', 'true');
  }
  const premier = Object.keys(erreurs)[0];
  const champ = formulaire.elements[premier];
  (champ instanceof RadioNodeList ? champ[0] : champ).focus();
}

// Erreur générale (refus de l'API), affichée en haut du formulaire.
function afficherErreurFormulaire(texte) {
  messageFormulaire.textContent = texte;
  messageFormulaire.hidden = false;
}

function effacerErreurs() {
  messageFormulaire.hidden = true;
  for (const zone of formulaire.querySelectorAll('[data-erreur]')) zone.textContent = '';
  for (const champ of formulaire.querySelectorAll('[aria-invalid]')) champ.removeAttribute('aria-invalid');
}

// Dès que l'utilisateur corrige un champ, son message d'erreur disparaît.
function effacerErreurChamp(evenement) {
  const nom = evenement.target.name;
  if (!nom) return;
  const zone = formulaire.querySelector(`[data-erreur="${nom}"]`);
  if (zone) zone.textContent = '';
  for (const element of formulaire.querySelectorAll(`[name="${nom}"]`)) element.removeAttribute('aria-invalid');
}

function libelleBoutonEnregistrer() {
  return idEnModification === null ? 'Enregistrer le risque' : 'Enregistrer les modifications';
}

// Empêche un double envoi pendant que l'API répond.
// À appeler après lireFormulaire() : un champ désactivé est ignoré par FormData.
function verrouillerFormulaire(verrouille) {
  for (const champ of formulaire.elements) champ.disabled = verrouille;
  boutonEnregistrer.textContent = verrouille ? 'Enregistrement…' : libelleBoutonEnregistrer();
}

// Envoi du formulaire : crée le risque (POST) ou enregistre les modifications (PUT).
async function enregistrerRisque(evenement) {
  evenement.preventDefault(); // sans ceci, le navigateur rechargerait la page

  const donnees = lireFormulaire();
  const erreurs = validerFormulaire(donnees);
  if (Object.keys(erreurs).length > 0) {
    afficherErreursChamps(erreurs);
    return;
  }

  // L'API attend des nombres entiers pour les deux notes.
  donnees.probabilite = Number(donnees.probabilite);
  donnees.impact = Number(donnees.impact);
  // v2 : risque résiduel facultatif, envoyé en nombre ou null
  donnees.probabilite_residuelle = donnees.probabilite_residuelle ? Number(donnees.probabilite_residuelle) : null;
  donnees.impact_residuel = donnees.impact_residuel ? Number(donnees.impact_residuel) : null;

  effacerErreurs();
  verrouillerFormulaire(true);
  try {
    let enregistre;
    if (idEnModification === null) {
      enregistre = await api.creer(donnees);
      notifier(`Risque « ${donnees.titre} » ajouté au registre.`);
    } else {
      enregistre = await api.modifier(idEnModification, donnees);
      notifier(`Risque « ${donnees.titre} » mis à jour.`);
    }
    verrouillerFormulaire(false);
    fermerFormulaire();
    surligner(enregistre?.id);
    await chargerRisques();
  } catch (erreur) {
    // L'API a refusé les données (400) ou le risque n'existe plus (404).
    verrouillerFormulaire(false);
    afficherErreurFormulaire(erreur.message);
  }
}

// Met une ligne en évidence quelques secondes après une création ou une modification.
function surligner(id) {
  idSurligne = id ?? null;
  setTimeout(() => {
    idSurligne = null;
    document.querySelector('.ligne--surlignee')?.classList.remove('ligne--surlignee');
  }, 2500);
}


// ---------------------------------------------------------------------------
// 9. Suppression
// ---------------------------------------------------------------------------

// Ouvre la fenêtre de confirmation et renvoie true si l'utilisateur confirme.
// Échap ou « Annuler » ferment la fenêtre : la réponse est alors false.
function demanderConfirmation(risque) {
  texteSuppression.replaceChildren(
    'Le risque ',
    creerElement('strong', '', `« ${risque.titre} »`),
    ' sera supprimé définitivement du registre.',
  );
  fenetreSuppression.returnValue = '';
  return new Promise((resoudre) => {
    fenetreSuppression.addEventListener('close', () => resoudre(fenetreSuppression.returnValue === 'confirmer'), {
      once: true,
    });
    fenetreSuppression.showModal();
  });
}

async function supprimerRisque(risque) {
  if (!(await demanderConfirmation(risque))) return;

  try {
    await api.supprimer(risque.id);
    notifier(`Risque « ${risque.titre} » supprimé.`);
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
  // On recharge dans tous les cas : le risque a pu disparaître entre-temps.
  await chargerRisques();
}


// ---------------------------------------------------------------------------
// 10. Export CSV
// ---------------------------------------------------------------------------

// Télécharge la liste affichée (avec les filtres) dans un fichier lisible par Excel.
function exporterCSV() {
  const liste = trier(filtrer(risques));
  if (liste.length === 0) {
    notifier('Rien à exporter : la liste affichée est vide.', 'erreur');
    return;
  }

  const colonnes = ['id', 'titre', 'description', 'categorie', 'probabilite', 'impact', 'criticite', 'niveau',
    'statut', 'proprietaire', 'mesure', 'echeance', 'date_creation'];

  // Une valeur est entourée de guillemets ; un guillemet interne est doublé.
  const cellule = (valeur) => `"${String(valeur ?? '').replace(/"/g, '""')}"`;

  const lignes = liste.map((risque) => {
    const complet = { ...risque, criticite: criticiteDe(risque), niveau: LIBELLE_NIVEAU[niveauDe(criticiteDe(risque))] };
    return colonnes.map((c) => cellule(complet[c])).join(';');
  });

  // « ; » comme séparateur et BOM UTF-8 au début : Excel en français ouvre le fichier
  // directement avec les bonnes colonnes et les accents.
  const contenu = '﻿' + [colonnes.join(';'), ...lignes].join('\r\n');
  const lien = creerElement('a');
  lien.href = URL.createObjectURL(new Blob([contenu], { type: 'text/csv;charset=utf-8' }));
  lien.download = `ryzyko-risques-${new Date().toISOString().slice(0, 10)}.csv`;
  lien.click();
  URL.revokeObjectURL(lien.href);
  notifier(`${pluriel(liste.length, 'risque')} exporté${liste.length > 1 ? 's' : ''} en CSV.`);
}


// ---------------------------------------------------------------------------
// 11. Notifications, logo, raccourcis clavier
// ---------------------------------------------------------------------------

let minuteurNotification = null;

// Affiche un message quelques secondes en bas à droite. type : « succes » ou « erreur ».
function notifier(texte, type = 'succes') {
  notification.textContent = texte;
  notification.className = `notification notification--${type}`;
  notification.hidden = false;
  clearTimeout(minuteurNotification);
  minuteurNotification = setTimeout(() => {
    notification.hidden = true;
  }, type === 'erreur' ? 7000 : 3500);
}

// Le logo est dans /assets à la racine du dépôt. Si le serveur ne le sert pas,
// on affiche à la place la petite jauge dessinée en SVG dans index.html.
function gererLogo() {
  const logo = $('logo');
  const basculer = () => {
    logo.hidden = true;
    // Pour un élément <svg>, il faut retirer l'attribut : la propriété .hidden n'existe pas.
    $('logo-secours').removeAttribute('hidden');
  };
  logo.addEventListener('error', basculer);
  if (logo.complete && logo.naturalWidth === 0) basculer();
}

// N : nouveau risque · / : aller dans la recherche (sauf pendant une saisie).
function gererRaccourcis(evenement) {
  const cible = evenement.target;
  const enSaisie = cible.matches('input, textarea, select') || cible.isContentEditable;
  // Toute fenêtre ouverte (risque, suppression, audit) bloque les raccourcis.
  const fenetreOuverte = document.querySelector('dialog[open]') !== null;
  if (enSaisie || fenetreOuverte || evenement.ctrlKey || evenement.metaKey || evenement.altKey) return;

  // v2 : pas de raccourci « nouveau risque » pour un compte client (lecture seule).
  if ((evenement.key === 'n' || evenement.key === 'N') && utilisateurConnecte?.role !== 'client') {
    evenement.preventDefault();
    ouvrirFormulaire();
  } else if (evenement.key === '/') {
    evenement.preventDefault();
    champRecherche.focus();
  }
}


// ---------------------------------------------------------------------------
// 12. Démarrage
// ---------------------------------------------------------------------------

function demarrer() {
  // Liste
  champRecherche.addEventListener('input', afficherListe);
  for (const filtre of [filtreNiveau, filtreStatut, filtreOrigine, selecteurTri]) filtre.addEventListener('change', afficherListe);
  filtreCategorie.addEventListener('change', afficherTout);
  boutonReinitialiser.addEventListener('click', () => {
    reinitialiserFiltres();
    afficherRepartition();
  });
  $('bouton-actualiser').addEventListener('click', chargerRisques);
  $('bouton-exporter').addEventListener('click', exporterCSV);
  for (const th of enTetesTri) {
    th.tabIndex = 0;
    th.addEventListener('click', () => trierParColonne(th.dataset.tri));
    th.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        trierParColonne(th.dataset.tri);
      }
    });
  }

  // Tableau de bord
  creerMatrice();
  boutonMatriceEffacer.addEventListener('click', () => choisirCellule());
  for (const carte of cartesNiveau) carte.addEventListener('click', () => choisirNiveau(carte.dataset.niveau));

  // Formulaire
  // La fonction est enveloppée pour ne pas recevoir l'événement « clic » à la place du risque.
  $('bouton-nouveau').addEventListener('click', () => ouvrirFormulaire());
  $('bouton-annuler').addEventListener('click', fermerFormulaire);
  $('bouton-fermer').addEventListener('click', fermerFormulaire);
  formulaire.addEventListener('submit', enregistrerRisque);
  formulaire.addEventListener('input', effacerErreurChamp);
  formulaire.elements.mesure.addEventListener('input', majApercu);
  formulaire.elements.probabilite_residuelle.addEventListener('change', majApercu);
  // v2 : passer un risque à « Maîtrisé » propose un risque résiduel s'il n'y en a
  // pas encore : probabilité 1 (la mesure est en place), même impact (l'incident
  // serait aussi grave s'il arrivait). On peut l'ajuster avant d'enregistrer.
  formulaire.elements.statut.addEventListener('change', () => {
    const champs = formulaire.elements;
    if (champs.statut.value !== 'Maîtrisé' || champs.probabilite_residuelle.value || champs.impact_residuel.value) return;
    champs.probabilite_residuelle.value = '1';
    champs.impact_residuel.value = champs.impact.value || '1';
    majApercu();
  });
  formulaire.elements.impact_residuel.addEventListener('change', majApercu);
  // v2 : une date choisie à la main n'est plus remplacée par la date conseillée.
  formulaire.elements.echeance.addEventListener('input', () => {
    echeanceAutomatique = false;
    majApercu();
  });
  $('bouton-echeance-conseillee').addEventListener('click', (e) => {
    formulaire.elements.echeance.value = e.currentTarget.dataset.date;
    echeanceAutomatique = true;
    majApercu();
  });
  fenetre.addEventListener('close', reinitialiserFormulaire);
  creerChoixNotes();

  document.addEventListener('keydown', gererRaccourcis);
  gererLogo();
  chargerRisques();
}

// Le script est chargé avec l'attribut « defer » : la page est déjà construite.
demarrer();
