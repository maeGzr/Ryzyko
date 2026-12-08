// Ryzyko – audits.js (v2 : audits de conformité NIS2 / ISO 27001)
// ----------------------------------------------------------------------------
// Chargé après app.js : il réutilise ses fonctions ($, creerElement, creerIcone,
// appelerAPI, formaterDate, notifier, pluriel…).
//
// Routes de l'API utilisées :
//   GET    /api/referentiels -> grilles de contrôle NIS2 et ISO 27001
//   GET    /api/audits       -> liste (avec score, niveau, prochain_audit, rappel)
//   GET    /api/audits/:id   -> un audit avec ses réponses
//   POST   /api/audits       -> création
//   PUT    /api/audits/:id   -> modification
//   DELETE /api/audits/:id   -> suppression
//
// Sommaire
//   1. Constantes et état
//   2. Chargement
//   3. Rappels (bandeau en haut de page)
//   4. Frise chronologique
//   5. Tableau des audits
//   6. Fenêtre d'audit (grille de contrôles et note en direct)
//   7. Suppression
//   8. Démarrage
// ----------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// 1. Constantes et état
// ---------------------------------------------------------------------------

const URL_AUDITS = '/api/audits';

const NOMS_REFERENTIEL = { NIS2: 'NIS2', ISO27001: 'ISO 27001' };

// Les 4 réponses possibles pour un contrôle (mêmes valeurs que le backend).
const REPONSES = [
  { valeur: 'conforme', libelle: 'Conforme', court: 'C' },
  { valeur: 'partiel', libelle: 'Partiel', court: 'P' },
  { valeur: 'non_conforme', libelle: 'Non conforme', court: 'NC' },
  { valeur: 'non_applicable', libelle: 'Non applicable', court: 'N/A' },
];
const POINTS = { conforme: 1, partiel: 0.5, non_conforme: 0, non_applicable: null };

// Couleur d'une note : on réutilise les classes vert / orange / rouge de la criticité.
const CLASSE_NIVEAU_AUDIT = {
  'Conforme': 'faible',
  'Partiellement conforme': 'moyen',
  'Non conforme': 'eleve',
};

const LIBELLE_RAPPEL = {
  a_jour: 'À jour',
  bientot: 'Bientôt',
  depasse: 'En retard',
  remplace: 'Remplacé',
};

const fenetreAudit = $('fenetre-audit');
const formulaireAudit = $('formulaire-audit');
const grilleControles = $('grille-controles');
const filtreEntreprise = $('filtre-entreprise');
const filtreReferentiel = $('filtre-referentiel');

let referentiels = []; // grilles reçues de /api/referentiels
let intervalleMois = 6;
let audits = []; // derniers audits reçus de l'API
let idAuditEnModification = null;


// ---------------------------------------------------------------------------
// 2. Chargement
// ---------------------------------------------------------------------------

async function chargerAudits() {
  try {
    if (referentiels.length === 0) {
      const infos = await appelerAPI('/api/referentiels');
      referentiels = infos.referentiels;
      intervalleMois = infos.intervalle_mois;
      creerChoixReferentiel();
    }
    audits = await appelerAPI(URL_AUDITS);
    afficherAudits();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

function afficherAudits() {
  majFiltreEntreprises();
  afficherRappels();
  afficherFrise();
  afficherTableauAudits();
}

// Audits qui passent les deux filtres de la section.
function auditsFiltres() {
  return audits.filter(
    (a) =>
      (!filtreEntreprise.value || cleEntreprise(a.entreprise) === filtreEntreprise.value) &&
      (!filtreReferentiel.value || a.referentiel === filtreReferentiel.value),
  );
}

// « ACME » et « acme » désignent la même entreprise (même règle que le backend).
function cleEntreprise(nom) {
  return String(nom).trim().toLowerCase();
}

// Remplit le filtre et la liste de suggestions avec les entreprises déjà auditées.
function majFiltreEntreprises() {
  const noms = new Map();
  for (const a of audits) if (!noms.has(cleEntreprise(a.entreprise))) noms.set(cleEntreprise(a.entreprise), a.entreprise);
  const tries = [...noms].sort((x, y) => x[1].localeCompare(y[1], 'fr'));

  const valeur = filtreEntreprise.value;
  filtreEntreprise.replaceChildren(new Option('Toutes les entreprises', ''), ...tries.map(([cle, nom]) => new Option(nom, cle)));
  filtreEntreprise.value = noms.has(valeur) ? valeur : '';

  $('liste-entreprises').replaceChildren(...tries.map(([, nom]) => new Option(nom)));
}


// ---------------------------------------------------------------------------
// 3. Rappels (bandeau en haut de page)
// ---------------------------------------------------------------------------

function afficherRappels() {
  const zone = $('rappels');
  const aRefaire = audits
    .filter((a) => a.rappel === 'depasse' || a.rappel === 'bientot')
    .sort((x, y) => x.jours_restants - y.jours_restants);

  zone.hidden = aRefaire.length === 0;
  if (zone.hidden) return;

  const enRetard = aRefaire.filter((a) => a.rappel === 'depasse').length;
  zone.className = `rappels ${enRetard ? 'rappels--retard' : 'rappels--bientot'}`;

  const titre = creerElement(
    'p',
    'rappels__titre',
    creerIcone('M12 8v5m0 3h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'),
    [
      enRetard ? `${pluriel(enRetard, 'audit')} en retard` : '',
      aRefaire.length > enRetard ? `${pluriel(aRefaire.length - enRetard, 'audit')} à prévoir dans les 30 jours` : '',
    ].filter(Boolean).join(' · '),
  );

  const liste = creerElement('ul', 'rappels__liste');
  for (const a of aRefaire) {
    const delai = a.jours_restants < 0
      ? `en retard de ${pluriel(-a.jours_restants, 'jour')}`
      : a.jours_restants === 0 ? "prévu aujourd'hui" : `dans ${pluriel(a.jours_restants, 'jour')}`;

    const bouton = creerElement('button', 'bouton bouton--petit bouton--secondaire', 'Auditer');
    bouton.type = 'button';
    bouton.addEventListener('click', () => refaireAudit(a));

    liste.append(
      creerElement(
        'li',
        `rappels__element rappels__element--${a.rappel}`,
        creerElement('strong', '', a.entreprise),
        creerElement('span', 'categorie', NOMS_REFERENTIEL[a.referentiel]),
        creerElement('span', 'rappels__delai', `${formaterDate(a.prochain_audit)} · ${delai}`),
        bouton,
      ),
    );
  }
  zone.replaceChildren(titre, liste);
}


// ---------------------------------------------------------------------------
// 4. Frise chronologique
// ---------------------------------------------------------------------------
// Un rail par couple entreprise + référentiel. Sur chaque rail : un point par
// audit (couleur = niveau, chiffre = note) et un point creux pour le prochain
// audit prévu. Une ligne verticale marque aujourd'hui.

const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

// Date AAAA-MM-JJ -> nombre de jours depuis 1970 (sans effet de fuseau horaire).
function enJours(texte) {
  const [a, m, j] = texte.split('-').map(Number);
  return Date.UTC(a, m - 1, j) / 86400000;
}

function aujourdhuiISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function afficherFrise() {
  const frise = $('frise');
  const liste = auditsFiltres();

  if (liste.length === 0) {
    const bouton = creerElement('button', 'bouton bouton--primaire', 'Réaliser un premier audit');
    bouton.type = 'button';
    bouton.addEventListener('click', () => ouvrirAudit());
    frise.replaceChildren(
      creerElement(
        'div',
        'frise__vide',
        creerElement('span', 'etat-vide__titre', audits.length ? 'Aucun audit pour ce filtre' : 'Aucun audit pour le moment'),
        creerElement('span', 'etat-vide__texte', 'Chaque audit apparaîtra ici avec sa note et la date du suivant.'),
        audits.length ? '' : bouton,
      ),
    );
    return;
  }

  // Bornes : du premier audit jusqu'à la dernière échéance (ou aujourd'hui), avec un peu de marge.
  const aujourdhui = aujourdhuiISO();
  const dates = liste.flatMap((a) => [a.date_audit, a.prochain_audit]).concat(aujourdhui);
  const premier = new Date(Math.min(...dates.map(enJours)) * 86400000);
  const dernier = new Date(Math.max(...dates.map(enJours)) * 86400000);
  // On commence au 1er du mois et on finit à la fin du mois suivant la dernière date.
  const debut = Date.UTC(premier.getUTCFullYear(), premier.getUTCMonth(), 1) / 86400000;
  const fin = Date.UTC(dernier.getUTCFullYear(), dernier.getUTCMonth() + 2, 0) / 86400000;
  const position = (texte) => `${(((enJours(texte) - debut) / (fin - debut)) * 100).toFixed(2)}%`;

  // Axe des mois (au plus 12 étiquettes pour rester lisible)
  const axe = creerElement('div', 'frise__axe');
  const nbMois = Math.round((fin - debut) / 30.44);
  const pas = Math.max(1, Math.ceil(nbMois / 12));
  const d = new Date(debut * 86400000);
  let anneePrecedente = null;
  for (let i = 0; i <= nbMois; i += pas) {
    const mois = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1));
    if (mois.getTime() / 86400000 > fin) break;
    const iso = mois.toISOString().slice(0, 10);
    const etiquette = creerElement(
      'span',
      'frise__mois',
      // L'année n'est écrite que sur la première étiquette et quand elle change.
      mois.getUTCFullYear() !== anneePrecedente
        ? `${MOIS_COURTS[mois.getUTCMonth()]} ${mois.getUTCFullYear()}`
        : MOIS_COURTS[mois.getUTCMonth()],
    );
    anneePrecedente = mois.getUTCFullYear();
    etiquette.style.left = position(iso);
    axe.append(etiquette);
  }
  const auj = creerElement('span', 'frise__aujourdhui-libelle', "Aujourd'hui");
  auj.style.left = position(aujourdhui);
  axe.append(auj);

  // Regroupe les audits par rail
  const rails = new Map();
  for (const a of [...liste].sort((x, y) => x.date_audit.localeCompare(y.date_audit) || x.id - y.id)) {
    const cle = `${cleEntreprise(a.entreprise)}|${a.referentiel}`;
    if (!rails.has(cle)) rails.set(cle, []);
    rails.get(cle).push(a);
  }

  const lignes = [...rails.values()]
    .sort((x, y) => x[0].entreprise.localeCompare(y[0].entreprise, 'fr') || x[0].referentiel.localeCompare(y[0].referentiel))
    .map((rail) => creerRail(rail, position, aujourdhui));

  frise.replaceChildren(
    creerElement('div', 'frise__ligne frise__ligne--axe', creerElement('span'), axe),
    ...lignes,
  );
}

function creerRail(rail, position, aujourdhui) {
  const dernier = rail[rail.length - 1];
  const piste = creerElement('div', 'frise__piste');

  // Trait plein entre le premier et le dernier audit, pointillé jusqu'à l'échéance.
  const trait = creerElement('span', 'frise__trait');
  trait.style.left = position(rail[0].date_audit);
  trait.style.right = `calc(100% - ${position(dernier.date_audit)})`;
  const attente = creerElement('span', `frise__attente frise__attente--${dernier.rappel}`);
  attente.style.left = position(dernier.date_audit);
  attente.style.right = `calc(100% - ${position(dernier.prochain_audit)})`;
  const ligneAujourdhui = creerElement('span', 'frise__aujourdhui');
  ligneAujourdhui.style.left = position(aujourdhui);
  piste.append(ligneAujourdhui, trait, attente);

  for (const a of rail) {
    const point = creerElement('button', `frise__point frise__point--${CLASSE_NIVEAU_AUDIT[a.niveau]}`, a.score);
    point.type = 'button';
    point.style.left = position(a.date_audit);
    point.title = `${formaterDate(a.date_audit)} · ${a.score} % · ${a.niveau}${a.auditeur ? ` · par ${a.auditeur}` : ''}`;
    point.setAttribute('aria-label', `Ouvrir l'audit du ${point.title}`);
    point.addEventListener('click', () => ouvrirAudit(a));
    piste.append(point);
  }

  // Prochain audit prévu (point creux)
  const echeance = creerElement('button', `frise__echeance frise__echeance--${dernier.rappel}`);
  echeance.type = 'button';
  echeance.style.left = position(dernier.prochain_audit);
  echeance.title = `Prochain audit : ${formaterDate(dernier.prochain_audit)} (${LIBELLE_RAPPEL[dernier.rappel].toLowerCase()}). Cliquer pour auditer.`;
  echeance.setAttribute('aria-label', echeance.title);
  echeance.addEventListener('click', () => refaireAudit(dernier));
  piste.append(echeance);

  // Évolution de la note entre les deux derniers audits
  let evolution = '';
  if (rail.length > 1) {
    const ecart = dernier.score - rail[rail.length - 2].score;
    evolution = creerElement(
      'span',
      `frise__evolution ${ecart > 0 ? 'frise__evolution--hausse' : ecart < 0 ? 'frise__evolution--baisse' : ''}`,
      ecart > 0 ? `▲ +${ecart}` : ecart < 0 ? `▼ ${ecart}` : '= 0',
    );
    evolution.title = 'Évolution de la note depuis l’audit précédent';
  }

  const libelle = creerElement(
    'div',
    'frise__libelle',
    creerElement('strong', '', dernier.entreprise),
    creerElement('span', 'frise__referentiel', NOMS_REFERENTIEL[dernier.referentiel], evolution),
  );
  return creerElement('div', 'frise__ligne', libelle, piste);
}


// ---------------------------------------------------------------------------
// 5. Tableau des audits
// ---------------------------------------------------------------------------

function creerBadgeNote(audit) {
  const badge = creerElement(
    'span',
    `badge badge--${CLASSE_NIVEAU_AUDIT[audit.niveau]}`,
    creerElement('strong', 'badge__valeur', `${audit.score} %`),
    audit.niveau,
  );
  badge.title = `Note : ${audit.score} / 100`;
  return badge;
}

function creerRappel(audit) {
  const bloc = creerElement('div', 'echeance', creerElement('span', '', formaterDate(audit.prochain_audit)));
  if (audit.rappel !== 'a_jour') {
    bloc.append(creerElement('span', `echeance__etat echeance__etat--${audit.rappel}`, LIBELLE_RAPPEL[audit.rappel]));
  }
  return bloc;
}

function afficherTableauAudits() {
  const corps = $('corps-audits');
  const liste = auditsFiltres();
  if (liste.length === 0) {
    const cellule = creerElement('td', 'ligne-message', 'Aucun audit enregistré.');
    cellule.colSpan = 6;
    corps.replaceChildren(creerElement('tr', '', cellule));
    return;
  }

  corps.replaceChildren(
    ...liste.map((a) => {
      const nom = creerElement('button', 'risque__titre', a.entreprise);
      nom.type = 'button';
      nom.title = "Ouvrir l'audit";
      nom.addEventListener('click', () => ouvrirAudit(a));
      const blocNom = creerElement('div', 'risque', nom);
      if (a.auditeur) blocNom.append(creerElement('div', 'risque__infos', `par ${a.auditeur}`));

      const refaire = creerElement('button', 'bouton-icone', creerIcone('M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7'));
      refaire.type = 'button';
      refaire.title = 'Nouvel audit à partir de celui-ci';
      refaire.setAttribute('aria-label', `Refaire l'audit ${NOMS_REFERENTIEL[a.referentiel]} de ${a.entreprise}`);
      refaire.addEventListener('click', () => refaireAudit(a));

      const supprimer = creerElement('button', 'bouton-icone bouton-icone--danger', creerIcone(ICONE_SUPPRIMER));
      supprimer.type = 'button';
      supprimer.title = 'Supprimer';
      supprimer.setAttribute('aria-label', `Supprimer l'audit du ${formaterDate(a.date_audit)} de ${a.entreprise}`);
      supprimer.addEventListener('click', () => supprimerAudit(a));

      const ligne = creerElement('tr', `ligne ligne--${CLASSE_NIVEAU_AUDIT[a.niveau]}`);
      if (a.rappel === 'remplace') ligne.classList.add('ligne--ancienne');
      const cellules = [
        [creerElement('td', 'cellule-risque', blocNom), null],
        [creerElement('td', '', creerElement('span', 'categorie', NOMS_REFERENTIEL[a.referentiel])), 'Référentiel'],
        [creerElement('td', 'cellule-date-audit', formaterDate(a.date_audit)), 'Date'],
        [creerElement('td', '', creerBadgeNote(a)), 'Note'],
        [creerElement('td', '', creerRappel(a)), 'Prochain audit'],
        [creerElement('td', 'cellule-actions', refaire, supprimer), null],
      ];
      for (const [cellule, libelle] of cellules) {
        if (libelle) cellule.dataset.label = libelle;
        ligne.append(cellule);
      }
      return ligne;
    }),
  );
}


// ---------------------------------------------------------------------------
// 6. Fenêtre d'audit (grille de contrôles et note en direct)
// ---------------------------------------------------------------------------

function creerChoixReferentiel() {
  const zone = $('choix-referentiel');
  for (const ref of referentiels) {
    const radio = creerElement('input');
    radio.type = 'radio';
    radio.name = 'referentiel';
    radio.value = ref.code;
    radio.addEventListener('change', () => creerGrille(ref.code, lireReponses()));
    const nb = ref.sections.reduce((total, s) => total + s.controles.length, 0);
    zone.append(
      creerElement(
        'label',
        'carte-referentiel',
        radio,
        creerElement('strong', '', ref.nom),
        creerElement('span', '', `${ref.description} · ${nb} contrôles`),
      ),
    );
  }
}

// Construit la grille du référentiel choisi. reponses : { idControle: statut }.
function creerGrille(code, reponses = {}) {
  const ref = referentiels.find((r) => r.code === code);
  if (!ref) {
    grilleControles.replaceChildren(creerElement('p', 'panneau__info grille-controles__vide', 'Choisissez un référentiel pour afficher la grille de contrôles.'));
    majNoteAudit();
    return;
  }

  // Chaque section est un bloc repliable (<details>) : avec 118 contrôles pour
  // ISO 27001, on ne déplie que les sections qui restent à évaluer.
  const sections = ref.sections.map((section, rang) => {
    const lignes = section.controles.map((c) => {
      const choix = creerElement('div', 'reponses');
      choix.setAttribute('role', 'radiogroup');
      choix.setAttribute('aria-label', `${c.reference} ${c.libelle}`);
      for (const r of REPONSES) {
        const radio = creerElement('input');
        radio.type = 'radio';
        radio.name = `controle-${c.id}`;
        radio.value = r.valeur;
        radio.dataset.controle = c.id;
        radio.checked = reponses[c.id] === r.valeur;
        radio.addEventListener('change', majNoteAudit);
        const etiquette = creerElement('label', `reponse reponse--${r.valeur}`, radio, creerElement('span', '', r.court));
        etiquette.title = r.libelle;
        choix.append(etiquette);
      }
      return creerElement(
        'div',
        'controle',
        creerElement('span', 'controle__reference', c.reference),
        creerElement('span', 'controle__libelle', c.libelle),
        choix,
      );
    });
    // Raccourci : donner la même réponse à toute la section (ex. N/A pour les mesures physiques).
    const raccourcis = creerElement('div', 'groupe-controles__raccourcis', creerElement('span', '', 'Toute la section :'));
    for (const r of REPONSES) {
      const bouton = creerElement('button', `reponse-rapide reponse-rapide--${r.valeur}`, r.court);
      bouton.type = 'button';
      bouton.title = `Marquer toute la section « ${r.libelle.toLowerCase()} »`;
      bouton.addEventListener('click', () => {
        for (const radio of bloc.querySelectorAll(`input[value="${r.valeur}"]`)) radio.checked = true;
        for (const ligne of bloc.querySelectorAll('.controle--manquant')) ligne.classList.remove('controle--manquant');
        majNoteAudit();
      });
      raccourcis.append(bouton);
    }

    const bloc = creerElement(
      'details',
      'groupe-controles',
      creerElement(
        'summary',
        'groupe-controles__titre',
        creerElement('span', 'groupe-controles__nom', section.titre),
        creerElement('span', 'groupe-controles__avancement'),
      ),
      raccourcis,
      ...lignes,
    );
    // Ouverte si elle contient encore des contrôles à évaluer (la première au minimum).
    bloc.open = rang === 0 || section.controles.some((c) => !reponses[c.id]);
    return bloc;
  });

  // Barre d'outils de la grille
  const afficherAFaire = creerElement('label', 'grille-controles__option');
  const caseAFaire = creerElement('input');
  caseAFaire.type = 'checkbox';
  caseAFaire.addEventListener('change', () => grilleControles.classList.toggle('grille-controles--a-faire', caseAFaire.checked));
  afficherAFaire.append(caseAFaire, ' Masquer les contrôles déjà évalués');
  const toutDeplier = creerElement('button', 'bouton bouton--petit bouton--fantome', 'Tout déplier');
  toutDeplier.type = 'button';
  toutDeplier.addEventListener('click', () => grilleControles.querySelectorAll('details').forEach((d) => (d.open = true)));
  const toutReplier = creerElement('button', 'bouton bouton--petit bouton--fantome', 'Tout replier');
  toutReplier.type = 'button';
  toutReplier.addEventListener('click', () => grilleControles.querySelectorAll('details').forEach((d) => (d.open = false)));
  const outils = creerElement('div', 'grille-controles__outils', afficherAFaire, toutDeplier, toutReplier);
  grilleControles.classList.remove('grille-controles--a-faire');

  const legende = creerElement(
    'p',
    'panneau__info grille-controles__legende',
    REPONSES.map((r) => `${r.court} = ${r.libelle.toLowerCase()}`).join(' · '),
    ' — conforme = 1 point, partiel = 0,5, non conforme = 0, non applicable n’est pas compté.',
  );
  grilleControles.replaceChildren(legende, outils, ...sections);
  majNoteAudit();
}

function lireReponses() {
  const reponses = {};
  for (const radio of grilleControles.querySelectorAll('input[type="radio"]:checked')) {
    reponses[radio.dataset.controle] = radio.value;
  }
  return reponses;
}

// Avancement et note de chaque section, affichés dans son titre.
function majSections() {
  for (const bloc of grilleControles.querySelectorAll('.groupe-controles')) {
    const total = bloc.querySelectorAll('.controle').length;
    const coches = [...bloc.querySelectorAll('input[type="radio"]:checked')].map((r) => r.value);
    let points = 0;
    let applicables = 0;
    for (const statut of coches) {
      if (POINTS[statut] === null) continue;
      points += POINTS[statut];
      applicables += 1;
    }
    const zone = bloc.querySelector('.groupe-controles__avancement');
    const complet = coches.length === total;
    zone.textContent = `${coches.length} / ${total}` + (applicables ? ` · ${Math.round((points / applicables) * 100)} %` : '');
    zone.className = `groupe-controles__avancement${complet ? ' groupe-controles__avancement--complet' : ''}`;
  }
}

// Même calcul que le backend : on l'affiche avant l'enregistrement.
function majNoteAudit() {
  majSections();
  const total = grilleControles.querySelectorAll('.controle').length;
  const reponses = Object.values(lireReponses());
  let points = 0;
  let applicables = 0;
  for (const statut of reponses) {
    if (POINTS[statut] === null) continue;
    points += POINTS[statut];
    applicables += 1;
  }

  const complet = total > 0 && reponses.length === total;
  const score = applicables ? Math.round((points / applicables) * 100) : reponses.length ? 100 : null;
  const niveau = score === null ? null : score >= 80 ? 'Conforme' : score >= 50 ? 'Partiellement conforme' : 'Non conforme';

  $('audit-score').textContent = score === null ? '–' : `${score} %`;
  const badge = $('audit-niveau');
  badge.className = `badge badge--${niveau ? CLASSE_NIVEAU_AUDIT[niveau] : 'neutre'}`;
  badge.textContent = niveau ? (complet ? niveau : `${niveau} (provisoire)`) : 'À évaluer';

  // Nombre d'écarts qui deviendront des risques
  const ecarts = reponses.filter((r) => r === 'non_conforme' || r === 'partiel').length;
  $('audit-ecarts').textContent = ecarts
    ? `${pluriel(ecarts, 'écart')} pour l'instant : non conforme = probabilité 4 × impact 4 (élevé), partiel = 3 × 3 (moyen). Pas de doublon si l'audit est refait.`
    : "Non conforme : probabilité 4 × impact 4 (élevé) · Partiel : 3 × 3 (moyen). Pas de doublon si l'audit est refait.";

  $('audit-jauge').style.width = total ? `${(reponses.length / total) * 100}%` : '0%';
  $('audit-progression').textContent = total ? `${reponses.length} / ${total} contrôles évalués` : '';

  const date = formulaireAudit.elements.date_audit.value;
  $('audit-echeance').textContent = date ? `Prochain audit : ${formaterDate(ajouterMoisISO(date, intervalleMois))}` : '';
}

// Même règle que le backend : 31/08 + 6 mois = 28/02 ou 29/02.
function ajouterMoisISO(texte, nbMois) {
  const [a, m, j] = texte.split('-').map(Number);
  const total = a * 12 + (m - 1) + nbMois;
  const annee = Math.floor(total / 12);
  const mois = (total % 12) + 1;
  const dernierJour = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  return `${annee}-${String(mois).padStart(2, '0')}-${String(Math.min(j, dernierJour)).padStart(2, '0')}`;
}

// audit : un audit existant à modifier, ou null pour un nouvel audit.
// modele : valeurs de départ d'un nouvel audit (entreprise, référentiel, réponses).
async function ouvrirAudit(audit = null, modele = null) {
  if (referentiels.length === 0) await chargerAudits();
  if (referentiels.length === 0) return;

  let detail = null;
  if (audit) {
    try {
      detail = await appelerAPI(`${URL_AUDITS}/${audit.id}`);
    } catch (erreur) {
      notifier(erreur.message, 'erreur');
      return;
    }
  }

  const source = detail || modele || {};
  idAuditEnModification = detail ? detail.id : null;
  const champs = formulaireAudit.elements;
  champs.entreprise.value = source.entreprise ?? '';
  champs.date_audit.value = detail ? detail.date_audit : aujourdhuiISO();
  champs.date_audit.max = aujourdhuiISO();
  champs.auditeur.value = source.auditeur ?? '';
  champs.observations.value = detail ? detail.observations ?? '' : '';
  const code = source.referentiel ?? '';
  for (const radio of formulaireAudit.querySelectorAll('input[name="referentiel"]')) radio.checked = radio.value === code;
  creerGrille(code, source.reponses ?? {});

  $('titre-audit').textContent = detail
    ? `Audit du ${formaterDate(detail.date_audit)}`
    : modele ? `Nouvel audit · ${modele.entreprise}` : 'Nouvel audit';
  $('audit-enregistrer').textContent = detail ? 'Enregistrer les modifications' : "Enregistrer l'audit";
  $('audit-creer-risques').checked = true;
  const message = $('message-audit');
  message.hidden = !(detail?.controles_manquants);
  if (detail?.controles_manquants) {
    message.textContent = `Cet audit a été fait avec une grille plus courte : ${pluriel(detail.controles_manquants, 'contrôle')} à évaluer avant de pouvoir l'enregistrer de nouveau.`;
  }
  fenetreAudit.showModal();
  if (!champs.entreprise.value) champs.entreprise.focus();
}

// Nouvel audit pré-rempli avec l'entreprise, le référentiel et les réponses
// du précédent : l'auditeur n'a plus qu'à mettre à jour ce qui a changé.
async function refaireAudit(audit) {
  try {
    const detail = await appelerAPI(`${URL_AUDITS}/${audit.id}`);
    await ouvrirAudit(null, {
      entreprise: detail.entreprise,
      referentiel: detail.referentiel,
      auditeur: detail.auditeur,
      reponses: detail.reponses,
    });
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

async function enregistrerAudit(evenement) {
  evenement.preventDefault();
  const champs = formulaireAudit.elements;
  const referentiel = formulaireAudit.querySelector('input[name="referentiel"]:checked')?.value;
  const donnees = {
    entreprise: champs.entreprise.value.trim(),
    referentiel,
    date_audit: champs.date_audit.value,
    auditeur: champs.auditeur.value.trim(),
    observations: champs.observations.value.trim(),
    reponses: lireReponses(),
    creer_risques: $('audit-creer-risques').checked,
  };

  // Vérifications côté navigateur (le backend refait les mêmes).
  const message = $('message-audit');
  const total = grilleControles.querySelectorAll('.controle').length;
  let erreur = '';
  if (!donnees.entreprise) erreur = "Indiquez le nom de l'entreprise.";
  else if (!donnees.date_audit) erreur = "Indiquez la date de l'audit.";
  else if (!referentiel) erreur = 'Choisissez un référentiel (NIS2 ou ISO 27001).';
  else if (Object.keys(donnees.reponses).length < total) {
    const manquants = total - Object.keys(donnees.reponses).length;
    erreur = `Il reste ${pluriel(manquants, 'contrôle')} à évaluer.`;
    const premier = [...grilleControles.querySelectorAll('.controle')].find((c) => !c.querySelector('input:checked'));
    premier?.classList.add('controle--manquant');
    if (premier) premier.closest('details').open = true;
    premier?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (erreur) {
    message.textContent = erreur;
    message.hidden = false;
    return;
  }

  const bouton = $('audit-enregistrer');
  bouton.disabled = true;
  try {
    const options = { ...OPTIONS_JSON, body: JSON.stringify(donnees) };
    const resultat = idAuditEnModification
      ? await appelerAPI(`${URL_AUDITS}/${idAuditEnModification}`, { ...options, method: 'PUT' })
      : await appelerAPI(URL_AUDITS, { ...options, method: 'POST' });
    fenetreAudit.close();
    notifier(`Audit ${NOMS_REFERENTIEL[resultat.referentiel]} de « ${resultat.entreprise} » enregistré : ${resultat.score} %. Prochain audit le ${formaterDate(resultat.prochain_audit)}.${texteBilan(resultat.risques)}`);
    await chargerAudits();
    // Le registre et la matrice (app.js) affichent les risques créés par l'audit.
    await chargerRisques();
  } catch (e) {
    message.textContent = e.message;
    message.hidden = false;
  } finally {
    bouton.disabled = false;
  }
}


// Phrase de bilan sur le registre, par exemple « 3 risques créés, 1 maîtrisé ».
function texteBilan(bilan) {
  if (!bilan) return '';
  const morceaux = [];
  if (bilan.crees) morceaux.push(`${pluriel(bilan.crees, 'risque')} créé${bilan.crees > 1 ? 's' : ''}`);
  if (bilan.rouverts) morceaux.push(`${bilan.rouverts} rouvert${bilan.rouverts > 1 ? 's' : ''}`);
  if (bilan.maitrises) morceaux.push(`${bilan.maitrises} maîtrisé${bilan.maitrises > 1 ? 's' : ''}`);
  if (bilan.suivis) morceaux.push(`${bilan.suivis} déjà au registre`);
  return morceaux.length ? ` Registre : ${morceaux.join(', ')}.` : '';
}


// ---------------------------------------------------------------------------
// 7. Suppression (réutilise la fenêtre de confirmation des risques)
// ---------------------------------------------------------------------------

async function supprimerAudit(audit) {
  const titre = $('titre-suppression');
  const ancienTitre = titre.textContent;
  titre.textContent = 'Supprimer cet audit ?';
  texteSuppression.replaceChildren(
    "L'audit ",
    creerElement('strong', '', `${NOMS_REFERENTIEL[audit.referentiel]} de « ${audit.entreprise} »`),
    ` du ${formaterDate(audit.date_audit)} sera supprimé définitivement.`,
  );
  fenetreSuppression.returnValue = '';
  const confirme = await new Promise((resoudre) => {
    fenetreSuppression.addEventListener('close', () => resoudre(fenetreSuppression.returnValue === 'confirmer'), { once: true });
    fenetreSuppression.showModal();
  });
  titre.textContent = ancienTitre;
  if (!confirme) return;

  try {
    await appelerAPI(`${URL_AUDITS}/${audit.id}`, { method: 'DELETE' });
    notifier('Audit supprimé.');
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
  await chargerAudits();
}


// ---------------------------------------------------------------------------
// 8. Démarrage
// ---------------------------------------------------------------------------

function demarrerAudits() {
  $('bouton-audit').addEventListener('click', () => ouvrirAudit());
  $('audit-fermer').addEventListener('click', () => fenetreAudit.close());
  $('audit-annuler').addEventListener('click', () => fenetreAudit.close());
  formulaireAudit.addEventListener('submit', enregistrerAudit);
  formulaireAudit.elements.date_audit.addEventListener('input', majNoteAudit);
  grilleControles.addEventListener('change', (e) => e.target.closest('.controle')?.classList.remove('controle--manquant'));
  filtreEntreprise.addEventListener('change', afficherAudits);
  filtreReferentiel.addEventListener('change', afficherAudits);
  chargerAudits();
}

demarrerAudits();
