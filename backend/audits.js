// audits.js : API des audits de conformité NIS2 / ISO 27001 (v2)
// ----------------------------------------------------------------------------
//   GET    /api/referentiels  -> 200 + grilles de contrôle (référentiels.js)
//   GET    /api/audits        -> 200 + tableau des audits (sans le détail des réponses)
//   GET    /api/audits/:id    -> 200 ou 404 (avec les réponses)
//   POST   /api/audits        -> 201 + audit créé, ou 400
//   PUT    /api/audits/:id    -> 200, 400 ou 404
//   DELETE /api/audits/:id    -> 204 ou 404
//
// Champs calculés renvoyés avec chaque audit :
//   score          0 à 100 (conforme = 1 point, partiel = 0,5, non conforme = 0,
//                  non applicable = exclu)
//   niveau         « Conforme » (80 et plus), « Partiellement conforme » (50 à 79),
//                  « Non conforme » (moins de 50)
//   prochain_audit date de l'audit + 6 mois
//   rappel         « a_jour », « bientot » (30 jours ou moins), « depasse », ou
//                  « remplace » quand un audit plus récent existe pour la même
//                  entreprise et le même référentiel
// ----------------------------------------------------------------------------
const express = require('express');
const db = require('./db');
const { REFERENTIELS, STATUTS_CONTROLE, controlesDe } = require('./referentiels');

const router = express.Router();

const INTERVALLE_MOIS = 6;
const JOURS_ALERTE = 30;

// --- Dates (toujours au format AAAA-MM-JJ) ---------------------------------

function aujourdhui() {
  const d = new Date();
  return formater(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function formater(annee, mois, jour) {
  return `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

// Vérifie qu'une chaîne est une vraie date (refuse 2026-02-30).
function estDateValide(texte) {
  if (typeof texte !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
  const [a, m, j] = texte.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

// 31/08 + 6 mois = 28/02 (ou 29/02) : on reste sur le dernier jour du mois.
function ajouterMois(texte, nbMois) {
  const [a, m, j] = texte.split('-').map(Number);
  const total = a * 12 + (m - 1) + nbMois;
  const annee = Math.floor(total / 12);
  const mois = (total % 12) + 1;
  const dernierJour = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  return formater(annee, mois, Math.min(j, dernierJour));
}

function joursEntre(debut, fin) {
  return Math.round((Date.parse(fin) - Date.parse(debut)) / 86400000);
}

// --- Score ------------------------------------------------------------------

function calculerScore(reponses) {
  let points = 0;
  let applicables = 0;
  for (const statut of Object.values(reponses)) {
    const valeur = STATUTS_CONTROLE[statut];
    if (valeur === null) continue; // non applicable
    points += valeur;
    applicables += 1;
  }
  // Tout est « non applicable » : rien à reprocher, score de 100.
  return applicables === 0 ? 100 : Math.round((points / applicables) * 100);
}

function niveauDe(score) {
  if (score >= 80) return 'Conforme';
  if (score >= 50) return 'Partiellement conforme';
  return 'Non conforme';
}

// --- Validation -------------------------------------------------------------

function valider(body) {
  const b = body || {};
  const entreprise = typeof b.entreprise === 'string' ? b.entreprise.trim() : '';
  if (!entreprise) return { erreur: "Le nom de l'entreprise est obligatoire." };

  const controles = controlesDe(b.referentiel);
  if (!controles) {
    return { erreur: 'Référentiel invalide (' + REFERENTIELS.map((r) => r.code).join(', ') + ').' };
  }

  if (!estDateValide(b.date_audit)) return { erreur: "La date de l'audit doit être au format AAAA-MM-JJ." };
  if (b.date_audit > aujourdhui()) return { erreur: "La date de l'audit ne peut pas être dans le futur." };

  const r = b.reponses;
  if (!r || typeof r !== 'object' || Array.isArray(r)) {
    return { erreur: 'Les réponses doivent être un objet { contrôle: statut }.' };
  }
  const reponses = {};
  const manquants = [];
  for (const id of controles) {
    if (typeof r[id] !== 'string' || !Object.hasOwn(STATUTS_CONTROLE, r[id])) manquants.push(id);
    else reponses[id] = r[id];
  }
  if (manquants.length) {
    return { erreur: `${manquants.length} contrôle(s) sans réponse ou avec une réponse invalide : ${manquants.join(', ')}.` };
  }

  return {
    donnees: {
      entreprise,
      referentiel: b.referentiel,
      date_audit: b.date_audit,
      auditeur: typeof b.auditeur === 'string' && b.auditeur.trim() ? b.auditeur.trim() : null,
      reponses: JSON.stringify(reponses),
      score: calculerScore(reponses),
      observations: typeof b.observations === 'string' && b.observations.trim() ? b.observations.trim() : null,
    },
  };
}

// --- Lecture ----------------------------------------------------------------

// Ajoute les champs calculés. « derniers » contient l'id du dernier audit de
// chaque couple entreprise + référentiel.
function enrichir(audit, derniers, avecReponses) {
  const prochain = ajouterMois(audit.date_audit, INTERVALLE_MOIS);
  const jours = joursEntre(aujourdhui(), prochain);
  let rappel = 'a_jour';
  if (!derniers.has(audit.id)) rappel = 'remplace';
  else if (jours < 0) rappel = 'depasse';
  else if (jours <= JOURS_ALERTE) rappel = 'bientot';

  const resultat = {
    ...audit,
    niveau: niveauDe(audit.score),
    prochain_audit: prochain,
    jours_restants: jours,
    rappel,
  };
  if (avecReponses) resultat.reponses = JSON.parse(audit.reponses);
  else delete resultat.reponses;
  return resultat;
}

// id du dernier audit (date la plus récente, puis id le plus grand) par
// entreprise (sans tenir compte des majuscules) et par référentiel.
function idsDerniersAudits() {
  const lignes = db
    .prepare(
      `SELECT id FROM audits a
       WHERE NOT EXISTS (
         SELECT 1 FROM audits b
         WHERE lower(b.entreprise) = lower(a.entreprise) AND b.referentiel = a.referentiel
           AND (b.date_audit > a.date_audit OR (b.date_audit = a.date_audit AND b.id > a.id))
       )`
    )
    .all();
  return new Set(lignes.map((l) => l.id));
}

function lireAudit(id) {
  const audit = db.prepare('SELECT * FROM audits WHERE id = ?').get(id);
  return audit ? enrichir(audit, idsDerniersAudits(), true) : null;
}

// --- Routes -----------------------------------------------------------------

router.get('/referentiels', (req, res) => {
  res.status(200).json({
    referentiels: REFERENTIELS,
    statuts: Object.keys(STATUTS_CONTROLE),
    intervalle_mois: INTERVALLE_MOIS,
    jours_alerte: JOURS_ALERTE,
  });
});

router.get('/audits', (req, res) => {
  const derniers = idsDerniersAudits();
  const audits = db.prepare('SELECT * FROM audits ORDER BY date_audit DESC, id DESC').all();
  res.status(200).json(audits.map((a) => enrichir(a, derniers, false)));
});

router.get('/audits/:id', (req, res) => {
  const audit = lireAudit(req.params.id);
  if (!audit) return res.status(404).json({ erreur: 'Audit introuvable.' });
  res.status(200).json(audit);
});

router.post('/audits', (req, res) => {
  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  const info = db
    .prepare(
      `INSERT INTO audits (entreprise, referentiel, date_audit, auditeur, reponses, score, observations)
       VALUES (@entreprise, @referentiel, @date_audit, @auditeur, @reponses, @score, @observations)`
    )
    .run(donnees);
  res.status(201).json(lireAudit(info.lastInsertRowid));
});

router.put('/audits/:id', (req, res) => {
  const existe = db.prepare('SELECT id FROM audits WHERE id = ?').get(req.params.id);
  if (!existe) return res.status(404).json({ erreur: 'Audit introuvable.' });

  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  db.prepare(
    `UPDATE audits SET entreprise = @entreprise, referentiel = @referentiel, date_audit = @date_audit,
       auditeur = @auditeur, reponses = @reponses, score = @score, observations = @observations
     WHERE id = @id`
  ).run({ ...donnees, id: req.params.id });
  res.status(200).json(lireAudit(req.params.id));
});

router.delete('/audits/:id', (req, res) => {
  const info = db.prepare('DELETE FROM audits WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ erreur: 'Audit introuvable.' });
  res.status(204).end();
});

module.exports = router;
