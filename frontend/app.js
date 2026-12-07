// Ryzyko – app.js (membre B : Front)
// ----------------------------------------------------------------------------
// Logique de l'interface, en JavaScript vanilla (aucun framework).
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
// ----------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Constantes et éléments de la page
// ---------------------------------------------------------------------------

const URL_API = '/api/risques';

// Bornes de la criticité : vert en dessous de 7, orange de 7 à 14, rouge à partir de 15.
const SEUIL_MOYEN = 7;
const SEUIL_ELEVE = 15;

const LIBELLE_NIVEAU = {
  faible: 'Faible',
  moyen: 'Moyen',
  eleve: 'Élevé',
};

// Classe CSS de chaque statut (écrite sans accent ni espace).
const CLASSE_STATUT = {
  'Identifié': 'statut--identifie',
  'En traitement': 'statut--en-traitement',
  'Maîtrisé': 'statut--maitrise',
  'Accepté': 'statut--accepte',
};

// Nombre de colonnes du tableau (pour les lignes de message, qui n'en occupent qu'une).
const NB_COLONNES = document.querySelector('.tableau thead tr').cells.length;

// Petit raccourci pour retrouver un élément de la page par son id.
const $ = (id) => document.getElementById(id);

// Éléments de la liste.
const corpsRisques = $('corps-risques');
const compteur = $('compteur');
const champRecherche = $('recherche');
const filtreNiveau = $('filtre-niveau');
const filtreStatut = $('filtre-statut');
const selecteurTri = $('tri');
const boutonActualiser = $('bouton-actualiser');
const boutonNouveau = $('bouton-nouveau');

// Éléments du formulaire. Les champs sont retrouvés par leur attribut name.
const fenetre = $('fenetre-formulaire');
const formulaire = $('formulaire');
const titreFormulaire = $('titre-formulaire');
const messageFormulaire = $('message-formulaire');
const boutonAnnuler = $('bouton-annuler');
const boutonEnregistrer = $('bouton-enregistrer');
const champTitre = formulaire.elements.titre;
const champProbabilite = formulaire.elements.probabilite;
const champImpact = formulaire.elements.impact;
const aperuCalcul = $('aperu-calcul');
const aperuBadge = $('aperu-badge');

// Éléments de la synthèse.
const statistiques = {
  total: $('stat-total'),
  faible: $('stat-faible'),
  moyen: $('stat-moyen'),
  eleve: $('stat-eleve'),
};

// Bandeau de notification.
const notification = $('notification');

// Matrice probabilité × impact et fenêtre de confirmation de suppression.
const matrice = $('matrice');
const boutonMatriceEffacer = $('matrice-effacer');
const fenetreSuppression = $('fenetre-suppression');
const texteSuppression = $('texte-suppression');


// ---------------------------------------------------------------------------
// État de la page
// ---------------------------------------------------------------------------

// Derniers risques reçus de l'API : c'est la référence pour afficher la liste.
let risques = [];

// id du risque en cours de modification dans le formulaire, ou null pour une création.
let idEnModification = null;

// Case de la matrice utilisée comme filtre : { probabilite, impact }, ou null.
let celluleChoisie = null;


// ---------------------------------------------------------------------------
// Fonctions utilitaires
// ---------------------------------------------------------------------------

// Crée un élément <balise>, avec une classe CSS et un contenu (texte ou élément).
// Le texte passe toujours par textContent : une donnée venant de la base n'est
// jamais interprétée comme du HTML, ce qui bloque les injections de script (XSS).
function creerElement(balise, classe, contenu) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  if (contenu instanceof Node) element.append(contenu);
  else if (contenu !== undefined) element.textContent = contenu;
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

// Lit une date renvoyée par l'API (« 2026-12-07 », « 2026-12-07 14:30:00 »…)
// et renvoie son horodatage, ou 0 si elle est illisible.
function enDate(valeur) {
  const date = new Date(String(valeur ?? '').replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

// Formate une date pour l'affichage : 07/12/2026. Une date illisible est affichée telle quelle.
function formaterDate(valeur) {
  if (!valeur) return '—';
  const texte = String(valeur);

  // Date seule : on la découpe soi-même. new Date() la lirait en heure de Greenwich
  // et l'afficherait la veille dans certains fuseaux horaires.
  const dateSeule = texte.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateSeule) return `${dateSeule[3]}/${dateSeule[2]}/${dateSeule[1]}`;

  const horodatage = enDate(texte);
  return horodatage ? new Date(horodatage).toLocaleDateString('fr-FR') : texte;
}

// Met le texte en minuscules et sans accents : « panne » trouve « Panne »,
// « electrique » trouve « électrique ».
function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD') // sépare les accents des lettres (é devient e + ´)
    .replace(/[\u0300-\u036f]/g, '') // retire les accents
    .toLowerCase();
}


// ---------------------------------------------------------------------------
// Appels vers l'API
// ---------------------------------------------------------------------------

// Envoie une requête à l'API et renvoie la réponse convertie en objet JavaScript.
// Si l'appel échoue, la promesse est rejetée avec une Error dont le message
// vient du serveur chaque fois que c'est possible.
async function appelerAPI(chemin, options) {
  let reponse;

  try {
    reponse = await fetch(chemin, options);
  } catch {
    // fetch échoue quand le serveur ne répond pas (arrêté, mauvais port…).
    throw new Error("Impossible de joindre le serveur. Vérifiez qu'il est démarré (npm start dans le dossier backend).");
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

    // Le contrat ne fixe pas la forme d'une erreur. On accepte les trois écritures
    // les plus courantes : { "error": "…" }, { "message": "…" } et { "erreurs": ["…"] }.
    for (const cle of ['erreur', 'error', 'message', 'erreurs']) {
      const valeur = corps[cle];
      if (typeof valeur === 'string' && valeur) return valeur;
      if (Array.isArray(valeur)) {
        const textes = valeur.filter((item) => typeof item === 'string');
        if (textes.length) return textes.join(' · ');
      }
    }
  } catch {
    // Réponse non JSON (par exemple une page HTML renvoyée par Express) :
    // on ignore le contenu et on garde seulement le code de statut.
  }

  return `Le serveur a refusé la demande (erreur ${reponse.status}).`;
}

// En-tête commun aux envois de JSON (POST et PUT).
const OPTIONS_JSON = { headers: { 'Content-Type': 'application/json' } };

const api = {
  // GET /api/risques : renvoie le tableau de tous les risques.
  lister: () => appelerAPI(URL_API),

  // POST /api/risques : crée un risque et renvoie la copie enregistrée.
  creer: (donnees) => appelerAPI(URL_API, { ...OPTIONS_JSON, method: 'POST', body: JSON.stringify(donnees) }),

  // PUT /api/risques/:id : remplace un risque par les données envoyées.
  modifier: (id, donnees) =>
    appelerAPI(`${URL_API}/${id}`, { ...OPTIONS_JSON, method: 'PUT', body: JSON.stringify(donnees) }),

  // DELETE /api/risques/:id : supprime un risque (réponse vide).
  supprimer: (id) => appelerAPI(`${URL_API}/${id}`, { method: 'DELETE' }),
};


// ---------------------------------------------------------------------------
// Criticité
// ---------------------------------------------------------------------------

// Criticité d'un risque. Elle est calculée par le backend (probabilite × impact) ;
// si le champ manque dans la réponse, on le recalcule ici de la même façon.
function criticiteDe(risque) {
  const recue = enNombre(risque.criticite);
  if (recue !== null) return recue;
  return (enNombre(risque.probabilite) ?? 0) * (enNombre(risque.impact) ?? 0);
}

// Niveau de criticité : « faible » (1 à 6), « moyen » (7 à 14) ou « eleve » (15 à 25).
function niveauDe(criticite) {
  if (criticite >= SEUIL_ELEVE) return 'eleve';
  if (criticite >= SEUIL_MOYEN) return 'moyen';
  return 'faible';
}


// ---------------------------------------------------------------------------
// Liste des risques
// ---------------------------------------------------------------------------

// Demande la liste à l'API puis l'affiche.
async function chargerRisques() {
  if (risques.length === 0) {
    afficherLigneMessage('Chargement des risques…');
  }
  compteur.textContent = 'Mise à jour…';

  try {
    const liste = await api.lister();
    if (!Array.isArray(liste)) {
      throw new Error("L'API n'a pas renvoyé un tableau de risques.");
    }
    risques = liste;
    afficherListe();
  } catch (erreur) {
    if (risques.length === 0) {
      afficherLigneMessage(erreur.message, 'erreur');
      compteur.textContent = '';
    } else {
      // On garde la liste déjà affichée et on prévient l'utilisateur.
      afficherListe();
      notifier(erreur.message, 'erreur');
    }
  }
}

// Redessine le tableau, le compteur et la synthèse avec les filtres en cours.
function afficherListe() {
  const resultat = trier(filtrer(risques));
  corpsRisques.replaceChildren(...resultat.map(creerLigne));

  if (risques.length === 0) {
    afficherLigneMessage('Aucun risque enregistré. Cliquez sur « Nouveau risque » pour en ajouter un.');
  } else if (resultat.length === 0) {
    afficherLigneMessage('Aucun risque ne correspond à ces filtres.');
  }

  const pluriel = risques.length > 1 ? 's' : '';
  compteur.textContent = `${resultat.length} risque${pluriel} affiché${pluriel} sur ${risques.length}`;
  afficherStatistiques();
}

// Remplace le tableau par une seule ligne de message (chargement, liste vide ou erreur).
function afficherLigneMessage(texte, classe = '') {
  const cellule = creerElement('td', classe, texte);
  cellule.colSpan = NB_COLONNES;
  corpsRisques.replaceChildren(creerElement('tr', '', cellule));
}

// Cellule de texte secondaire : « — » si elle est vide, coupée avec « … » si elle
// est trop longue. Le texte complet reste disponible dans l'infobulle (attribut title).
function creerCellule(valeur) {
  const cellule = creerElement('td', 'cellule-secondaire', texteOuTiret(valeur));
  cellule.title = texteOuTiret(valeur);
  return cellule;
}

// Badge coloré de criticité : par exemple « 12 Moyen » sur fond orange.
function creerBadge(criticite) {
  const badge = creerElement('span');
  remplirBadge(badge, criticite);
  return badge;
}

// Remplit un badge existant. Le formulaire le réutilise pour son calcul en direct.
function remplirBadge(badge, criticite) {
  const niveau = niveauDe(criticite);
  badge.className = `badge badge--${niveau}`;
  badge.replaceChildren(creerElement('strong', 'badge__valeur', criticite), ` ${LIBELLE_NIVEAU[niveau]}`);
  badge.title = `Criticité ${criticite} sur 25 : risque ${LIBELLE_NIVEAU[niveau].toLowerCase()}`;
}

// Étiquette du statut de traitement, dans une couleur qui lui est propre.
function creerStatut(statut) {
  if (!statut) return document.createTextNode('—');
  return creerElement('span', `statut ${CLASSE_STATUT[statut] ?? ''}`, statut);
}

// Construit une ligne <tr> du tableau pour un risque.
function creerLigne(risque) {
  const probabilite = enNombre(risque.probabilite);
  const impact = enNombre(risque.impact);

  // Colonne « Risque » : le titre, avec la description en dessous quand il y en a une.
  const blocRisque = creerElement('div', 'risque');
  blocRisque.append(creerElement('strong', 'risque__titre', texteOuTiret(risque.titre)));
  if (risque.description) {
    blocRisque.append(creerElement('span', 'risque__description', risque.description));
  }

  // La classe de niveau colore le bord gauche de la ligne (voir style.css).
  const ligne = creerElement('tr', `ligne--${niveauDe(criticiteDe(risque))}`);
  ligne.append(
    creerElement('td', '', blocRisque),
    creerCellule(risque.categorie),
    creerElement(
      'td',
      'cellule-evaluation',
      probabilite !== null && impact !== null ? `${probabilite} × ${impact}` : '—',
    ),
    creerElement('td', '', creerBadge(criticiteDe(risque))),
    creerElement('td', '', creerStatut(risque.statut)),
    creerCellule(risque.proprietaire),
    creerCellule(risque.mesure),
    creerCellule(formaterDate(risque.date_creation)),
    creerCelluleActions(risque),
  );
  return ligne;
}

// Colonne « Actions » : les boutons Modifier et Supprimer de la ligne.
function creerCelluleActions(risque) {
  const modifier = creerElement('button', 'bouton bouton--petit bouton--secondaire', 'Modifier');
  modifier.type = 'button';
  modifier.setAttribute('aria-label', `Modifier le risque « ${risque.titre} »`);
  modifier.addEventListener('click', () => ouvrirFormulaire(risque));

  const supprimer = creerElement('button', 'bouton bouton--petit bouton--danger', 'Supprimer');
  supprimer.type = 'button';
  supprimer.setAttribute('aria-label', `Supprimer le risque « ${risque.titre} »`);
  supprimer.addEventListener('click', () => supprimerRisque(risque));

  const cellule = creerElement('td', 'cellule-actions');
  cellule.append(modifier, supprimer);
  return cellule;
}


// ---------------------------------------------------------------------------
// Recherche, filtres et tri
// ---------------------------------------------------------------------------

// Garde uniquement les risques qui correspondent à la recherche et aux deux filtres.
function filtrer(liste) {
  const terme = normaliser(champRecherche.value.trim());
  const niveau = filtreNiveau.value;
  const statut = filtreStatut.value;

  return liste.filter((risque) => {
    if (niveau && niveauDe(criticiteDe(risque)) !== niveau) return false;
    if (statut && risque.statut !== statut) return false;
    if (
      celluleChoisie &&
      (enNombre(risque.probabilite) !== celluleChoisie.probabilite || enNombre(risque.impact) !== celluleChoisie.impact)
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

// Chaque tri porte sur un champ ; en cas d'égalité, les risques sont classés par id croissant.
const TRIS = {
  // Du plus critique au moins critique.
  criticite: (a, b) => criticiteDe(b) - criticiteDe(a) || a.id - b.id,
  // Ordre alphabétique, indépendamment des accents et des majuscules.
  titre: (a, b) =>
    String(a.titre ?? '').localeCompare(String(b.titre ?? ''), 'fr', { sensitivity: 'base' }) || a.id - b.id,
  // Du plus récent au plus ancien.
  date: (a, b) => enDate(b.date_creation) - enDate(a.date_creation) || a.id - b.id,
};

function trier(liste) {
  return liste.sort(TRIS[selecteurTri.value] ?? TRIS.criticite);
}


// ---------------------------------------------------------------------------
// Statistiques
// ---------------------------------------------------------------------------

// Met à jour les quatre cartes : total et nombre de risques par niveau de criticité.
function afficherStatistiques() {
  const comptes = { faible: 0, moyen: 0, eleve: 0 };
  for (const risque of risques) {
    comptes[niveauDe(criticiteDe(risque))] += 1;
  }

  statistiques.total.textContent = risques.length;
  statistiques.faible.textContent = comptes.faible;
  statistiques.moyen.textContent = comptes.moyen;
  statistiques.eleve.textContent = comptes.eleve;
  afficherMatrice();
}


// ---------------------------------------------------------------------------
// Matrice probabilité × impact
// ---------------------------------------------------------------------------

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

// Met à jour le nombre de risques de chaque case et la case sélectionnée.
function afficherMatrice() {
  const comptes = {};
  for (const risque of risques) {
    const cle = `${enNombre(risque.probabilite)}-${enNombre(risque.impact)}`;
    comptes[cle] = (comptes[cle] ?? 0) + 1;
  }

  for (const bouton of matrice.querySelectorAll('.matrice__case')) {
    const p = Number(bouton.dataset.p);
    const i = Number(bouton.dataset.i);
    const nombre = comptes[`${p}-${i}`] ?? 0;
    const choisie = celluleChoisie?.probabilite === p && celluleChoisie?.impact === i;
    const description = `Probabilité ${p}, impact ${i}, criticité ${p * i} : ${nombre} risque${nombre > 1 ? 's' : ''}`;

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
// Formulaire de création et de modification
// ---------------------------------------------------------------------------

// Ouvre la fenêtre. Sans argument, le formulaire est vide (création).
// Avec un risque, il est rempli avec ses valeurs (modification).
function ouvrirFormulaire(risque = null) {
  idEnModification = risque ? risque.id : null;

  titreFormulaire.textContent = risque ? `Modifier le risque #${risque.id}` : 'Ajouter un risque';
  boutonEnregistrer.textContent = libelleBoutonEnregistrer();

  // Chaque champ porte le même nom (attribut name) que la colonne de la table :
  // on copie simplement la valeur de chaque colonne dans le champ correspondant.
  for (const champ of formulaire.elements) {
    if (champ.name) champ.value = risque?.[champ.name] ?? '';
  }

  masquerErreurFormulaire();
  majAperuCriticite();
  fenetre.showModal();
  champTitre.focus();
}

// Ferme la fenêtre. L'événement « close » déclenche ensuite reinitialiserFormulaire().
function fermerFormulaire() {
  fenetre.close();
}

// Remet le formulaire à zéro. Appelée à chaque fermeture, y compris avec la touche Échap.
function reinitialiserFormulaire() {
  formulaire.reset();
  idEnModification = null;
  masquerErreurFormulaire();
  majAperuCriticite();
}

// Affiche le calcul de la criticité en direct sous les deux notes.
function majAperuCriticite() {
  const probabilite = champProbabilite.value;
  const impact = champImpact.value;
  const complet = probabilite !== '' && impact !== '';

  aperuCalcul.textContent = complet ? `${probabilite} × ${impact}` : '– × –';
  if (complet) {
    remplirBadge(aperuBadge, Number(probabilite) * Number(impact));
  } else {
    aperuBadge.className = 'badge badge--neutre';
    aperuBadge.replaceChildren('–');
  }
}

// Lit le formulaire et construit l'objet à envoyer à l'API.
// Les clés de l'objet sont les noms des champs, donc les noms des colonnes de la table.
function lireFormulaire() {
  const donnees = Object.fromEntries(new FormData(formulaire)); // toutes les valeurs sont des textes

  for (const nom in donnees) {
    donnees[nom] = donnees[nom].trim();
  }
  return donnees;
}

// Une note (probabilité ou impact) est un nombre entier de 1 à 5.
function estNoteValide(valeur) {
  const nombre = Number(valeur);
  return valeur !== '' && Number.isInteger(nombre) && nombre >= 1 && nombre <= 5;
}

// Vérifie les règles du cahier des charges avant d'appeler l'API.
// Renvoie un tableau de messages d'erreur, vide si tout est correct.
function validerFormulaire(donnees) {
  const erreurs = [];

  if (!donnees.titre) erreurs.push('Le titre est obligatoire.');
  if (!donnees.categorie) erreurs.push('La catégorie est obligatoire.');
  if (!estNoteValide(donnees.probabilite)) erreurs.push('La probabilité doit être un nombre entier de 1 à 5.');
  if (!estNoteValide(donnees.impact)) erreurs.push("L'impact doit être un nombre entier de 1 à 5.");

  return erreurs;
}

// Affiche une ou plusieurs erreurs dans le formulaire.
function afficherErreurFormulaire(messages) {
  const textes = Array.isArray(messages) ? messages : [messages];
  const liste = creerElement('ul', 'message__liste');
  for (const texte of textes) {
    liste.append(creerElement('li', '', texte));
  }
  messageFormulaire.replaceChildren(liste);
  messageFormulaire.className = 'message message--erreur';
  messageFormulaire.hidden = false;
}

function masquerErreurFormulaire() {
  messageFormulaire.hidden = true;
}

// Texte du bouton selon le mode du formulaire : création ou modification.
function libelleBoutonEnregistrer() {
  return idEnModification === null ? 'Enregistrer le risque' : 'Mettre à jour';
}

// Empêche un double envoi pendant que l'API répond, puis réactive le formulaire.
// À appeler après lireFormulaire() : un champ désactivé est ignoré par FormData.
function verrouillerFormulaire(verrouille) {
  for (const champ of formulaire.elements) {
    champ.disabled = verrouille;
  }
  boutonEnregistrer.textContent = verrouille ? 'Enregistrement…' : libelleBoutonEnregistrer();
}

// Appelée à l'envoi du formulaire : crée le risque ou enregistre les modifications.
async function enregistrerRisque(evenement) {
  evenement.preventDefault(); // sans ceci, le navigateur recharge la page

  const donnees = lireFormulaire();
  const erreurs = validerFormulaire(donnees);
  if (erreurs.length > 0) {
    afficherErreurFormulaire(erreurs);
    return;
  }

  // Les deux notes sont envoyées comme des nombres, le reste comme du texte.
  donnees.probabilite = Number(donnees.probabilite);
  donnees.impact = Number(donnees.impact);

  masquerErreurFormulaire();
  verrouillerFormulaire(true);
  try {
    if (idEnModification === null) {
      await api.creer(donnees);
      notifier(`Risque « ${donnees.titre} » créé.`);
    } else {
      await api.modifier(idEnModification, donnees);
      notifier(`Risque « ${donnees.titre} » mis à jour.`);
    }
    fermerFormulaire();
    await chargerRisques();
  } catch (erreur) {
    // L'API a refusé les données (400) ou le risque n'existe plus (404).
    afficherErreurFormulaire(erreur.message);
  } finally {
    verrouillerFormulaire(false);
  }
}

// Ouvre la fenêtre de confirmation et renvoie true si la suppression est confirmée.
// Échap ou « Annuler » ferment la fenêtre sans valeur : la réponse est alors false.
function demanderConfirmation(risque) {
  texteSuppression.textContent = `« ${risque.titre} » sera supprimé définitivement.`;
  fenetreSuppression.returnValue = '';
  return new Promise((resoudre) => {
    fenetreSuppression.addEventListener(
      'close',
      () => resoudre(fenetreSuppression.returnValue === 'confirmer'),
      { once: true },
    );
    fenetreSuppression.showModal();
  });
}

// Supprime un risque après confirmation, puis rafraîchit la liste.
async function supprimerRisque(risque) {
  if (!(await demanderConfirmation(risque))) return;

  try {
    await api.supprimer(risque.id);
    notifier(`Risque « ${risque.titre} » supprimé.`);
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
  // On recharge la liste dans tous les cas : le risque a pu disparaître entre-temps.
  await chargerRisques();
}


// ---------------------------------------------------------------------------
// Bandeau de notification
// ---------------------------------------------------------------------------

let minuteurNotification = null;

// Affiche un message quelques secondes en bas à droite de l'écran.
// type vaut « succes » (par défaut) ou « erreur » ; une erreur reste plus longtemps affichée.
function notifier(texte, type = 'succes') {
  notification.textContent = texte;
  notification.className = `notification notification--${type}`;
  notification.hidden = false;

  // Si un message était déjà affiché, son minuteur de disparition est remplacé.
  clearTimeout(minuteurNotification);
  minuteurNotification = setTimeout(() => {
    notification.hidden = true;
  }, type === 'erreur' ? 8000 : 4000);
}


// ---------------------------------------------------------------------------
// Logo de secours
// ---------------------------------------------------------------------------

// Le logo est dans le dossier /assets, à la racine du dépôt. Si le serveur ne le
// sert pas, on remplace l'image cassée par un simple « R ».
function gererLogo() {
  const logo = $('logo');
  const secours = $('logo-secours');
  const basculer = () => {
    logo.hidden = true;
    secours.hidden = false;
  };

  logo.addEventListener('error', basculer);
  // L'image a pu échouer avant que ce script ne s'exécute.
  if (logo.complete && logo.naturalWidth === 0) {
    basculer();
  }
}


// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------

// Branche les événements et charge la liste au premier affichage.
function demarrer() {
  champRecherche.addEventListener('input', afficherListe);
  filtreNiveau.addEventListener('change', afficherListe);
  filtreStatut.addEventListener('change', afficherListe);
  selecteurTri.addEventListener('change', afficherListe);
  boutonActualiser.addEventListener('click', chargerRisques);

  // Formulaire
  // ouvrirFormulaire est enveloppée pour ne pas recevoir l'événement clic à la place du risque.
  boutonNouveau.addEventListener('click', () => ouvrirFormulaire());
  formulaire.addEventListener('submit', enregistrerRisque);
  boutonAnnuler.addEventListener('click', fermerFormulaire);
  fenetre.addEventListener('close', reinitialiserFormulaire);
  champProbabilite.addEventListener('change', majAperuCriticite);
  champImpact.addEventListener('change', majAperuCriticite);

  creerMatrice();
  boutonMatriceEffacer.addEventListener('click', () => choisirCellule());

  gererLogo();
  chargerRisques();
}

// Le script est chargé avec l'attribut « defer » : la page est déjà construite.
demarrer();
