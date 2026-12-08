// Ryzyko – tableau-de-bord.js (v2 : tableau de bord de conformité)
// ----------------------------------------------------------------------------
// Chargé après app.js et audits.js : il lit leurs variables « risques » et
// « audits » et ne fait aucun appel à l'API. Les graphiques sont dessinés en SVG,
// sans librairie.
//
//   - indicateurs : entreprises auditées, note moyenne, audits en retard, écarts ouverts ;
//   - évolution de la note : une courbe par entreprise, pour NIS2 ou ISO 27001 ;
//   - comparaison : dernière note NIS2 et ISO 27001 de chaque entreprise.
//
// Couleurs : une couleur par entreprise, attribuée dans un ordre fixe (par nom),
// pour qu'une entreprise garde sa couleur quand le référentiel change.
// ----------------------------------------------------------------------------

const SVG_NS = 'http://www.w3.org/2000/svg';
const NB_COULEURS_SERIES = 8;
let referentielGraphique = 'NIS2';

// Crée un élément SVG avec ses attributs.
function svg(balise, attributs = {}, ...enfants) {
  const element = document.createElementNS(SVG_NS, balise);
  for (const [cle, valeur] of Object.entries(attributs)) element.setAttribute(cle, valeur);
  for (const enfant of enfants) element.append(enfant);
  return element;
}

// Dernier audit de chaque couple entreprise + référentiel (rappel ≠ « remplace »).
function derniersAudits() {
  return audits.filter((a) => a.rappel !== 'remplace');
}

function afficherTableauConformite() {
  if (typeof audits === 'undefined') return;
  afficherKpis();
  afficherEvolution();
  afficherComparaison();
}

// --- Indicateurs -------------------------------------------------------------

function afficherKpis() {
  const derniers = derniersAudits();
  const entreprises = new Set(audits.map((a) => cleEntreprise(a.entreprise)));
  const moyenne = derniers.length ? Math.round(derniers.reduce((t, a) => t + a.score, 0) / derniers.length) : null;
  const enRetard = derniers.filter((a) => a.rappel === 'depasse').length;
  const ecartsOuverts = risques.filter((r) => r.origine && !STATUTS_TRAITES.includes(r.statut)).length;

  const tuile = (libelle, valeur, detail, classe = '') =>
    creerElement('article', `kpi ${classe}`, creerElement('p', 'kpi__libelle', libelle), creerElement('p', 'kpi__valeur', valeur), creerElement('p', 'kpi__detail', detail));

  $('kpis-conformite').replaceChildren(
    tuile('Entreprises auditées', entreprises.size, pluriel(audits.length, 'audit') + ' au total'),
    tuile('Note moyenne', moyenne === null ? '–' : `${moyenne} %`, 'derniers audits, NIS2 et ISO confondus',
      moyenne === null ? '' : `kpi--${CLASSE_NIVEAU_AUDIT[moyenne >= 80 ? 'Conforme' : moyenne >= 50 ? 'Partiellement conforme' : 'Non conforme']}`),
    tuile('Audits en retard', enRetard, 'plus de 6 mois depuis le dernier audit', enRetard ? 'kpi--eleve' : ''),
    tuile("Écarts d'audit ouverts", ecartsOuverts, 'risques créés par un audit, non traités', ecartsOuverts ? 'kpi--moyen' : ''),
  );
}

// --- Infobulle (survol des points et des barres) --------------------------------

function montrerInfobulle(evenement, lignes) {
  const bulle = $('infobulle');
  bulle.replaceChildren(...lignes.map((l, i) => creerElement(i === 0 ? 'strong' : 'span', '', l)));
  bulle.hidden = false;
  const zone = bulle.parentElement.getBoundingClientRect();
  const x = evenement.clientX - zone.left + 14;
  const y = evenement.clientY - zone.top + 14;
  bulle.style.left = `${Math.min(x, zone.width - bulle.offsetWidth - 8)}px`;
  bulle.style.top = `${y}px`;
}

function cacherInfobulle() {
  $('infobulle').hidden = true;
}

function brancherInfobulle(element, lignes) {
  element.addEventListener('pointerenter', (e) => montrerInfobulle(e, lignes));
  element.addEventListener('pointermove', (e) => montrerInfobulle(e, lignes));
  element.addEventListener('pointerleave', cacherInfobulle);
  element.setAttribute('tabindex', '0');
  element.setAttribute('aria-label', lignes.join(', '));
  element.addEventListener('focus', () => {
    const r = element.getBoundingClientRect();
    montrerInfobulle({ clientX: r.right, clientY: r.top }, lignes);
  });
  element.addEventListener('blur', cacherInfobulle);
}

// --- Évolution de la note (courbes) -------------------------------------------

function afficherEvolution() {
  const zone = $('graphique-evolution');
  const legende = $('legende-evolution');
  const liste = audits
    .filter((a) => a.referentiel === referentielGraphique)
    .sort((x, y) => x.date_audit.localeCompare(y.date_audit) || x.id - y.id);

  if (liste.length === 0) {
    zone.replaceChildren(creerElement('p', 'graphique__vide', `Aucun audit ${NOMS_REFERENTIEL[referentielGraphique]} pour le moment.`));
    legende.replaceChildren();
    return;
  }

  // Couleur fixe par entreprise : rang dans la liste de toutes les entreprises triées par nom.
  const toutes = [...new Set(audits.map((a) => cleEntreprise(a.entreprise)))].sort((x, y) => x.localeCompare(y, 'fr'));
  const couleur = (cle) => `var(--serie-${(toutes.indexOf(cle) % NB_COULEURS_SERIES) + 1})`;

  const series = new Map();
  for (const a of liste) {
    const cle = cleEntreprise(a.entreprise);
    if (!series.has(cle)) series.set(cle, { nom: a.entreprise, points: [] });
    series.get(cle).points.push(a);
  }

  // Géométrie
  const L = 560;
  const H = 240;
  const marge = { haut: 14, droite: 120, bas: 28, gauche: 38 };
  const debut = enJours(liste[0].date_audit) - 20;
  const fin = Math.max(enJours(liste[liste.length - 1].date_audit), enJours(aujourdhuiISO())) + 20;
  const x = (date) => marge.gauche + ((enJours(date) - debut) / (fin - debut)) * (L - marge.gauche - marge.droite);
  const y = (note) => marge.haut + (1 - note / 100) * (H - marge.haut - marge.bas);

  const dessin = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'graphique__svg', role: 'img', 'aria-label': `Évolution des notes ${NOMS_REFERENTIEL[referentielGraphique]}` });

  // Grille horizontale et seuils de niveau (50 % et 80 %)
  for (const note of [0, 25, 50, 75, 100]) {
    dessin.append(
      svg('line', { x1: marge.gauche, x2: L - marge.droite, y1: y(note), y2: y(note), class: 'graphique__grille' }),
      svg('text', { x: marge.gauche - 6, y: y(note) + 4, class: 'graphique__axe', 'text-anchor': 'end' }, `${note}`),
    );
  }
  for (const [note, texte] of [[80, 'Conforme'], [50, 'Partiel']]) {
    dessin.append(
      svg('line', { x1: marge.gauche, x2: L - marge.droite, y1: y(note), y2: y(note), class: 'graphique__seuil' }),
      svg('text', { x: L - marge.droite - 4, y: y(note) - 4, class: 'graphique__seuil-texte', 'text-anchor': 'end' }, `${texte} ≥ ${note} %`),
    );
  }

  // Axe du temps : une étiquette par trimestre au plus
  const d0 = new Date(debut * 86400000);
  for (let m = 0; m < 60; m += 3) {
    const mois = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1 + m, 1));
    const jours = mois.getTime() / 86400000;
    if (jours > fin) break;
    const iso = mois.toISOString().slice(0, 10);
    dessin.append(svg('text', { x: x(iso), y: H - 8, class: 'graphique__axe', 'text-anchor': 'middle' }, `${MOIS_COURTS[mois.getUTCMonth()]} ${String(mois.getUTCFullYear()).slice(2)}`));
  }

  // Ligne « aujourd'hui »
  const auj = aujourdhuiISO();
  dessin.append(svg('line', { x1: x(auj), x2: x(auj), y1: marge.haut, y2: H - marge.bas, class: 'graphique__aujourdhui' }));

  // Courbes, points et étiquette directe en bout de courbe
  const etiquettes = [];
  for (const [cle, serie] of series) {
    const c = couleur(cle);
    const chemin = serie.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date_audit).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
    dessin.append(svg('path', { d: chemin, class: 'graphique__courbe', style: `stroke: ${c}` }));
    for (const p of serie.points) {
      const groupe = svg('g', { class: 'graphique__point-groupe' },
        svg('circle', { cx: x(p.date_audit), cy: y(p.score), r: 12, class: 'graphique__cible' }),
        svg('circle', { cx: x(p.date_audit), cy: y(p.score), r: 4.5, class: 'graphique__point', style: `fill: ${c}` }));
      brancherInfobulle(groupe, [serie.nom, `${formaterDate(p.date_audit)} : ${p.score} %`, p.niveau]);
      groupe.addEventListener('click', () => ouvrirAudit(p));
      dessin.append(groupe);
    }
    const dernier = serie.points[serie.points.length - 1];
    etiquettes.push({ y: y(dernier.score), x: x(dernier.date_audit), nom: serie.nom, note: dernier.score });
  }
  // Étiquettes directes à droite, écartées pour ne pas se chevaucher (≤ 4 séries)
  if (series.size <= 4) {
    etiquettes.sort((a, b) => a.y - b.y);
    for (let i = 1; i < etiquettes.length; i++) etiquettes[i].y = Math.max(etiquettes[i].y, etiquettes[i - 1].y + 14);
    for (const e of etiquettes) {
      dessin.append(svg('text', { x: L - marge.droite + 8, y: e.y + 4, class: 'graphique__etiquette' }, `${e.nom.length > 16 ? e.nom.slice(0, 15) + '…' : e.nom} ${e.note} %`));
    }
  }

  zone.replaceChildren(dessin);
  legende.replaceChildren(
    ...[...series].map(([cle, serie]) =>
      creerElement('li', '', Object.assign(creerElement('span', 'legende__pastille legende__pastille--ligne'), { style: `background: ${couleur(cle)}` }), serie.nom),
    ),
  );
}

// --- Comparaison NIS2 / ISO 27001 (barres groupées) -----------------------------

function afficherComparaison() {
  const zone = $('graphique-comparaison');
  const parEntreprise = new Map();
  for (const a of derniersAudits()) {
    const cle = cleEntreprise(a.entreprise);
    if (!parEntreprise.has(cle)) parEntreprise.set(cle, { nom: a.entreprise });
    parEntreprise.get(cle)[a.referentiel] = a;
  }
  if (parEntreprise.size === 0) {
    zone.replaceChildren(creerElement('p', 'graphique__vide', 'Aucun audit pour le moment.'));
    return;
  }

  const lignes = [...parEntreprise.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const L = 560;
  const hauteurBarre = 12;
  const ecart = 2; // espace entre les deux barres d'une entreprise
  const bloc = hauteurBarre * 2 + ecart + 18;
  const marge = { haut: 8, gauche: 150, droite: 70, bas: 22 };
  const H = marge.haut + lignes.length * bloc + marge.bas;
  const x = (note) => marge.gauche + (note / 100) * (L - marge.gauche - marge.droite);

  const dessin = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'graphique__svg', role: 'img', 'aria-label': 'Dernière note NIS2 et ISO 27001 par entreprise' });
  for (const note of [0, 50, 80, 100]) {
    dessin.append(
      svg('line', { x1: x(note), x2: x(note), y1: marge.haut, y2: H - marge.bas, class: note === 0 ? 'graphique__base' : 'graphique__grille' }),
      svg('text', { x: x(note), y: H - 6, class: 'graphique__axe', 'text-anchor': 'middle' }, `${note} %`),
    );
  }

  lignes.forEach((ligne, i) => {
    const haut = marge.haut + i * bloc + 6;
    dessin.append(svg('text', { x: marge.gauche - 10, y: haut + hauteurBarre + 4, class: 'graphique__nom', 'text-anchor': 'end' }, ligne.nom.length > 22 ? ligne.nom.slice(0, 21) + '…' : ligne.nom));
    ['NIS2', 'ISO27001'].forEach((code, j) => {
      const y = haut + j * (hauteurBarre + ecart);
      const audit = ligne[code];
      if (!audit) {
        dessin.append(svg('text', { x: x(0) + 6, y: y + hauteurBarre - 2, class: 'graphique__absent' }, `pas d'audit ${NOMS_REFERENTIEL[code]}`));
        return;
      }
      const largeur = Math.max(4, x(audit.score) - x(0));
      // Bout arrondi côté valeur seulement : un chemin plutôt qu'un rect aux 4 coins arrondis.
      const r = Math.min(4, largeur / 2);
      const x0 = x(0);
      const d = `M${x0},${y} H${x0 + largeur - r} Q${x0 + largeur},${y} ${x0 + largeur},${y + r} V${y + hauteurBarre - r} Q${x0 + largeur},${y + hauteurBarre} ${x0 + largeur - r},${y + hauteurBarre} H${x0} Z`;
      const groupe = svg('g', { class: 'graphique__barre-groupe' },
        svg('rect', { x: x0, y: y - 2, width: L - marge.droite - x0, height: hauteurBarre + 4, class: 'graphique__cible' }),
        svg('path', { d, style: `fill: var(--serie-${j + 1})` }),
        svg('text', { x: x0 + largeur + 6, y: y + hauteurBarre - 2, class: 'graphique__valeur' }, `${audit.score} %`));
      brancherInfobulle(groupe, [ligne.nom, `${NOMS_REFERENTIEL[code]} : ${audit.score} % (${audit.niveau})`, `audit du ${formaterDate(audit.date_audit)}`]);
      groupe.addEventListener('click', () => ouvrirAudit(audit));
      dessin.append(groupe);
    });
  });
  zone.replaceChildren(dessin);
}

function demarrerTableauConformite() {
  for (const bouton of document.querySelectorAll('.pastille-choix[data-referentiel]')) {
    bouton.addEventListener('click', () => {
      referentielGraphique = bouton.dataset.referentiel;
      for (const b of document.querySelectorAll('.pastille-choix[data-referentiel]')) b.setAttribute('aria-pressed', String(b === bouton));
      afficherEvolution();
    });
  }
  afficherTableauConformite();
}

demarrerTableauConformite();
