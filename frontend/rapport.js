// Ryzyko – rapport.js (v2 : rapport d'audit imprimable)
// ----------------------------------------------------------------------------
// Page autonome : rapport.html?audit=ID. Elle lit GET /api/audits/:id/rapport et
// construit le rapport (note, synthèse par section, écarts avec preuves, plan
// d'action des risques liés). Le bouton « Imprimer » ouvre la boîte d'impression
// du navigateur, où l'on choisit « Enregistrer au format PDF ».
// Aucune librairie : tout le texte passe par textContent (pas d'injection HTML).
// ----------------------------------------------------------------------------

const page = document.getElementById('rapport');

const LIBELLE_STATUT = {
  conforme: 'Conforme',
  partiel: 'Partiel',
  non_conforme: 'Non conforme',
  non_applicable: 'Non applicable',
};

// Classes de couleur : vert, orange, rouge (mêmes seuils que l'application).
function classeNote(score) {
  if (score === null || score === undefined) return 'neutre';
  if (score >= 80) return 'faible';
  if (score >= 50) return 'moyen';
  return 'eleve';
}

function classeCriticite(c) {
  if (c >= 15) return 'eleve';
  if (c >= 7) return 'moyen';
  return 'faible';
}

function el(balise, classe, ...contenus) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  for (const c of contenus) {
    if (c instanceof Node) e.append(c);
    else if (c !== undefined && c !== null && c !== '') e.append(String(c));
  }
  return e;
}

function date(texte) {
  if (!texte) return '—';
  const m = String(texte).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(texte);
}

function tableau(entetes, lignes) {
  const t = el('table');
  const tete = el('tr');
  for (const e of entetes) tete.append(el('th', '', e));
  t.append(el('thead', '', tete));
  const corps = el('tbody');
  for (const cellules of lignes) {
    const tr = el('tr');
    for (const c of cellules) tr.append(c instanceof Node && c.tagName === 'TD' ? c : el('td', '', c));
    corps.append(tr);
  }
  t.append(corps);
  return t;
}

function construire(r) {
  const { audit, referentiel, sections, ecarts, risques } = r;
  document.title = `Rapport ${referentiel.nom} – ${audit.entreprise} – ${date(audit.date_audit)}`;

  // En-tête
  const logo = el('img', 'entete__logo');
  logo.src = '/assets/logo.png';
  logo.alt = 'Logo Ryzyko';
  logo.addEventListener('error', () => logo.remove());
  const entete = el(
    'header',
    'entete',
    el('div', '', el('p', 'entete__sur-titre', "Rapport d'audit de conformité"), el('h1', '', audit.entreprise), el('p', '', `${referentiel.nom} · ${referentiel.description}`)),
    logo,
  );

  const infos = el('dl', 'infos');
  for (const [terme, valeur] of [
    ["Date de l'audit", date(audit.date_audit)],
    ['Auditeur', audit.auditeur || '—'],
    ['Prochain audit', date(audit.prochain_audit)],
    ['Référentiel', referentiel.nom],
  ]) {
    infos.append(el('div', '', el('dt', '', terme), el('dd', '', valeur)));
  }

  // Synthèse : note et comptage des réponses
  const comptes = { conforme: 0, partiel: 0, non_conforme: 0, non_applicable: 0 };
  for (const s of Object.values(audit.reponses)) if (s in comptes) comptes[s] += 1;
  const note = el(
    'div',
    `note niveau--${classeNote(audit.score)}`,
    el('span', 'note__valeur', `${audit.score} %`),
    el('span', 'note__niveau', audit.niveau),
  );
  const compteurs = el('div', 'compteurs');
  for (const [cle, libelle] of Object.entries(LIBELLE_STATUT)) {
    compteurs.append(el('div', 'compteur', el('strong', '', comptes[cle]), el('span', '', libelle)));
  }
  const explication = el(
    'p',
    'preuve',
    'Note = points obtenus ÷ contrôles applicables × 100 (conforme = 1 point, partiel = 0,5, non conforme = 0 ; les contrôles non applicables ne sont pas comptés).',
  );

  // Note par section
  const listeSections = el('ul', 'sections');
  for (const s of sections) {
    const piste = el('div', 'section__piste');
    if (s.score !== null) {
      const barre = el('div', `section__barre niveau--${classeNote(s.score)}`);
      barre.style.width = `${Math.max(2, s.score)}%`;
      piste.append(barre);
    }
    listeSections.append(
      el(
        'li',
        'section',
        el('span', '', s.titre),
        piste,
        el('span', `section__note niveau--${classeNote(s.score)}`, s.score === null ? 'N/A' : `${s.score} %`),
        el('span', 'section__ecarts', s.ecarts ? `${s.ecarts} écart${s.ecarts > 1 ? 's' : ''}` : '—'),
      ),
    );
  }

  // Écarts relevés, avec commentaire et pièce jointe
  const blocEcarts = ecarts.length
    ? tableau(
        ['Réf.', 'Exigence', 'Constat', 'Commentaire et preuve'],
        ecarts.map((e) => {
          const preuve = el('td');
          if (e.preuve?.commentaire) preuve.append(el('div', '', e.preuve.commentaire));
          if (e.preuve?.fichier_nom) preuve.append(el('div', 'preuve', `Pièce jointe : ${e.preuve.fichier_nom}`));
          if (e.preuve?.auditeur) preuve.append(el('div', 'preuve', `Relevé par ${e.preuve.auditeur}`));
          if (!preuve.childNodes.length) preuve.append(el('span', 'vide', '—'));
          return [
            el('td', 'ref', e.reference),
            el('td', '', el('div', '', e.libelle), el('div', 'preuve', e.section)),
            el('td', '', el('span', `etiquette etiquette--${e.statut}`, LIBELLE_STATUT[e.statut])),
            preuve,
          ];
        }),
      )
    : el('p', 'vide', 'Aucun écart : tous les contrôles applicables sont conformes.');

  // Plan d'action : risques de l'entreprise pour ce référentiel et leurs actions
  const blocPlan = el('div');
  const ouverts = risques.filter((x) => !['Maîtrisé', 'Accepté'].includes(x.statut));
  if (risques.length === 0) {
    blocPlan.append(el('p', 'vide', "Aucun risque n'est lié à cet audit dans le registre."));
  } else {
    blocPlan.append(
      el('p', 'preuve', `${ouverts.length} risque(s) à traiter sur ${risques.length} issus des audits ${referentiel.nom} de l'entreprise.`),
    );
  }
  for (const r of risques) {
    const classe = classeCriticite(r.criticite);
    const meta = [`Statut : ${r.statut}`, `Échéance : ${date(r.echeance)}`];
    if (r.criticite_residuelle !== null) meta.push(`Risque résiduel visé : ${r.criticite_residuelle}`);
    const actions = r.actions.length
      ? tableau(
          ['Action', 'Responsable', 'Échéance', 'Statut'],
          r.actions.map((a) => [
            a.titre,
            a.responsable || '—',
            date(a.echeance),
            el('td', '', el('span', `etiquette etiquette--${a.statut === 'Terminée' ? 'terminee' : 'neutre'}`, a.statut)),
          ]),
        )
      : el('p', 'vide', r.mesure ? `Mesure prévue : ${r.mesure}` : 'Aucune action planifiée.');
    blocPlan.append(
      el(
        'section',
        `risque risque--${classe}`,
        el('div', 'risque__entete', el('h3', '', r.titre), el('span', `etiquette etiquette--${classe}`, `Criticité ${r.criticite}`)),
        el('p', 'risque__meta', meta.join(' · ')),
        actions,
      ),
    );
  }

  const genere = new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  page.replaceChildren(
    entete,
    infos,
    el('h2', '', 'Synthèse'),
    el('div', 'synthese', note, el('div', '', compteurs, explication)),
    el('h2', '', 'Note par section'),
    listeSections,
    el('h2', '', `Écarts relevés (${ecarts.length})`),
    blocEcarts,
    el('h2', '', "Plan d'action"),
    blocPlan,
    el('h2', '', 'Observations'),
    audit.observations ? el('p', 'observations', audit.observations) : el('p', 'vide', 'Aucune observation.'),
    el(
      'p',
      'pied',
      `Rapport généré par Ryzyko le ${genere}. Les intitulés des exigences sont des reformulations destinées à l'audit et ne remplacent pas le texte officiel.`,
    ),
  );
}

async function demarrer() {
  document.getElementById('bouton-imprimer').addEventListener('click', () => window.print());
  const id = new URLSearchParams(location.search).get('audit');
  if (!id || !/^\d+$/.test(id)) {
    page.replaceChildren(el('p', 'erreur', "Aucun audit indiqué. Ouvrez ce rapport depuis la liste des audits de Ryzyko."));
    return;
  }
  try {
    const reponse = await fetch(`/api/audits/${id}/rapport`);
    // v2 : sans session, retour à la page de connexion.
    if (reponse.status === 401) {
      location.href = `/connexion.html?retour=${encodeURIComponent(location.pathname + location.search)}`;
      return;
    }
    const donnees = await reponse.json();
    if (!reponse.ok) throw new Error(donnees.erreur || `Erreur ${reponse.status}`);
    construire(donnees);
  } catch (erreur) {
    page.replaceChildren(el('p', 'erreur', `Impossible de charger le rapport : ${erreur.message}`));
  }
}

demarrer();
