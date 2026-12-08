// actions.js : plans d'action des risques (v2)
// ----------------------------------------------------------------------------
//   GET    /api/risques/:id/actions -> 200 + actions du risque, ou 404
//   POST   /api/risques/:id/actions -> 201 + action créée, 400 ou 404
//   PUT    /api/actions/:id         -> 200, 400 ou 404
//   DELETE /api/actions/:id         -> 204 ou 404
// Body : { titre, responsable, echeance (AAAA-MM-JJ), statut }
// statut : « À faire » (par défaut), « En cours » ou « Terminée ».
// ----------------------------------------------------------------------------
const express = require('express');
const db = require('./db');
const { peutVoirRisque } = require('./auth');

const router = express.Router();

const STATUTS_ACTION = ['À faire', 'En cours', 'Terminée'];

function estDateValide(texte) {
  if (typeof texte !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
  const [a, m, j] = texte.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

function valider(body) {
  const b = body || {};
  const titre = typeof b.titre === 'string' ? b.titre.trim() : '';
  if (!titre) return { erreur: "L'intitulé de l'action est obligatoire." };

  const echeance = b.echeance || null;
  if (echeance !== null && !estDateValide(echeance)) {
    return { erreur: "L'échéance de l'action doit être une date au format AAAA-MM-JJ." };
  }
  const statut = b.statut === undefined ? 'À faire' : b.statut;
  if (!STATUTS_ACTION.includes(statut)) {
    return { erreur: 'Statut invalide (' + STATUTS_ACTION.join(', ') + ').' };
  }
  const responsable = typeof b.responsable === 'string' && b.responsable.trim() ? b.responsable.trim() : null;
  return { donnees: { titre, responsable, echeance, statut } };
}

const risqueExiste = (id) => db.prepare('SELECT id FROM risques WHERE id = ?').get(id);
const lireAction = (id) => db.prepare('SELECT * FROM actions WHERE id = ?').get(id);

router.get('/risques/:id/actions', (req, res) => {
  // v2 : un compte client ne voit que les risques de son entreprise.
  const risque = db.prepare('SELECT id, origine, audit_id FROM risques WHERE id = ?').get(req.params.id);
  if (!risque || !peutVoirRisque(req, risque)) return res.status(404).json({ erreur: 'Risque introuvable.' });
  // Non terminées d'abord, puis par échéance (les actions sans date à la fin).
  const actions = db
    .prepare(
      `SELECT * FROM actions WHERE risque_id = ?
       ORDER BY statut = 'Terminée', echeance IS NULL, echeance, id`
    )
    .all(req.params.id);
  res.status(200).json(actions);
});

router.post('/risques/:id/actions', (req, res) => {
  if (!risqueExiste(req.params.id)) return res.status(404).json({ erreur: 'Risque introuvable.' });
  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  const info = db
    .prepare(
      `INSERT INTO actions (risque_id, titre, responsable, echeance, statut)
       VALUES (@risque_id, @titre, @responsable, @echeance, @statut)`
    )
    .run({ ...donnees, risque_id: req.params.id });
  res.status(201).json(lireAction(info.lastInsertRowid));
});

router.put('/actions/:id', (req, res) => {
  if (!lireAction(req.params.id)) return res.status(404).json({ erreur: 'Action introuvable.' });
  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  db.prepare(
    `UPDATE actions SET titre = @titre, responsable = @responsable, echeance = @echeance, statut = @statut
     WHERE id = @id`
  ).run({ ...donnees, id: req.params.id });
  res.status(200).json(lireAction(req.params.id));
});

router.delete('/actions/:id', (req, res) => {
  const info = db.prepare('DELETE FROM actions WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ erreur: 'Action introuvable.' });
  res.status(204).end();
});

module.exports = router;
