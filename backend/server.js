// server.js : serveur Express + API CRUD /api/risques + service du frontend
require('dotenv').config();
const path = require('path');
const express = require('express');
const db = require('./db');
const routesAudits = require('./audits');
const routesActions = require('./actions');
const auth = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

const CATEGORIES = ['Technique', 'Humain', 'Juridique', 'Financier'];
const STATUTS = ['Identifié', 'En traitement', 'Maîtrisé', 'Accepté'];

// v2 : délai de traitement selon la dangerosité (voir delais.js)
const { delaiTraitement, dansNJours } = require('./delais');

// Vérifie qu'une chaîne est une vraie date AAAA-MM-JJ (refuse 2026-02-30).
function estDateValide(texte) {
  if (typeof texte !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
  const [a, m, j] = texte.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

app.use(express.json());

// v2 : connexion. Les routes /api/connexion, /api/deconnexion et /api/moi sont
// publiques ; tout le reste de l'API exige une session (voir auth.js).
app.use('/api', auth.router);
app.use('/api', auth.protegerApi);
// Gestion des comptes, réservée aux administrateurs.
app.use('/api', auth.routesComptes);
// Les pages HTML renvoient vers /connexion.html sans session.
app.use(auth.protegerPages);

// Le frontend est servi par Express : même origine, donc pas de CORS
app.use(express.static(path.join(__dirname, '..', 'frontend')));
// Le logo et les captures (dossier assets/ à la racine) sont servis sous /assets
app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));

// La criticité n'est pas stockée : elle est calculée à chaque lecture
// v2 : on ajoute la criticité résiduelle et l'avancement du plan d'action.
const SELECT = `SELECT r.*, r.probabilite * r.impact AS criticite,
    r.probabilite_residuelle * r.impact_residuel AS criticite_residuelle,
    (SELECT COUNT(*) FROM actions a WHERE a.risque_id = r.id) AS nb_actions,
    (SELECT COUNT(*) FROM actions a WHERE a.risque_id = r.id AND a.statut = 'Terminée') AS nb_actions_terminees
  FROM risques r`;

// Valide le body. Renvoie { erreur } ou { donnees } (données nettoyées).
function valider(body) {
  const b = body || {};
  const titre = typeof b.titre === 'string' ? b.titre.trim() : '';
  if (!titre) return { erreur: 'Le titre est obligatoire.' };

  if (!CATEGORIES.includes(b.categorie)) {
    return { erreur: 'Catégorie invalide (' + CATEGORIES.join(', ') + ').' };
  }
  if (!Number.isInteger(b.probabilite) || b.probabilite < 1 || b.probabilite > 5) {
    return { erreur: 'La probabilité doit être un entier entre 1 et 5.' };
  }
  if (!Number.isInteger(b.impact) || b.impact < 1 || b.impact > 5) {
    return { erreur: "L'impact doit être un entier entre 1 et 5." };
  }
  const statut = b.statut === undefined ? 'Identifié' : b.statut;
  if (!STATUTS.includes(statut)) {
    return { erreur: 'Statut invalide (' + STATUTS.join(', ') + ').' };
  }

  // v2 : risque résiduel facultatif (les deux notes, ou aucune).
  const residuel = {};
  for (const [cle, libelle] of [['probabilite_residuelle', 'La probabilité résiduelle'], ['impact_residuel', "L'impact résiduel"]]) {
    const v = b[cle];
    if (v === undefined || v === null || v === '') residuel[cle] = null;
    else if (!Number.isInteger(v) || v < 1 || v > 5) return { erreur: `${libelle} doit être un entier entre 1 et 5.` };
    else residuel[cle] = v;
  }
  if ((residuel.probabilite_residuelle === null) !== (residuel.impact_residuel === null)) {
    return { erreur: 'Le risque résiduel demande une probabilité et un impact.' };
  }

  // Échéance : facultative. Absente ou vide, elle est calculée selon la criticité.
  let echeance = b.echeance;
  if (echeance === undefined || echeance === null || echeance === '') {
    echeance = dansNJours(delaiTraitement(b.probabilite * b.impact));
  } else if (!estDateValide(echeance)) {
    return { erreur: "L'échéance doit être une date au format AAAA-MM-JJ." };
  }

  return {
    donnees: {
      titre,
      description: b.description || null,
      categorie: b.categorie,
      probabilite: b.probabilite,
      impact: b.impact,
      proprietaire: b.proprietaire || null,
      statut,
      mesure: b.mesure || null,
      echeance,
      ...residuel,
    },
  };
}

// GET /api/risques : liste
app.get('/api/risques', (req, res) => {
  // v2 : un compte client ne voit que les risques de son entreprise.
  const risques = db.prepare(SELECT + ' ORDER BY r.id').all();
  res.status(200).json(risques.filter((r) => auth.peutVoirRisque(req, r)));
});

// GET /api/risques/:id : un risque
app.get('/api/risques/:id', (req, res) => {
  const risque = db.prepare(SELECT + ' WHERE r.id = ?').get(req.params.id);
  if (!risque || !auth.peutVoirRisque(req, risque)) return res.status(404).json({ erreur: 'Risque introuvable.' });
  res.status(200).json(risque);
});

// POST /api/risques : création
app.post('/api/risques', (req, res) => {
  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  const info = db
    .prepare(
      `INSERT INTO risques (titre, description, categorie, probabilite, impact, proprietaire, statut, mesure, echeance,
         probabilite_residuelle, impact_residuel)
       VALUES (@titre, @description, @categorie, @probabilite, @impact, @proprietaire, @statut, @mesure, @echeance,
         @probabilite_residuelle, @impact_residuel)`
    )
    .run(donnees);

  const cree = db.prepare(SELECT + ' WHERE r.id = ?').get(info.lastInsertRowid);
  res.status(201).json(cree);
});

// PUT /api/risques/:id : modification
app.put('/api/risques/:id', (req, res) => {
  const existe = db.prepare('SELECT id FROM risques WHERE id = ?').get(req.params.id);
  if (!existe) return res.status(404).json({ erreur: 'Risque introuvable.' });

  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  db.prepare(
    `UPDATE risques SET titre = @titre, description = @description, categorie = @categorie,
       probabilite = @probabilite, impact = @impact, proprietaire = @proprietaire,
       statut = @statut, mesure = @mesure, echeance = @echeance,
       probabilite_residuelle = @probabilite_residuelle, impact_residuel = @impact_residuel
     WHERE id = @id`
  ).run({ ...donnees, id: req.params.id });

  res.status(200).json(db.prepare(SELECT + ' WHERE r.id = ?').get(req.params.id));
});

// DELETE /api/risques/:id : suppression
app.delete('/api/risques/:id', (req, res) => {
  const info = db.prepare('DELETE FROM risques WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ erreur: 'Risque introuvable.' });
  // v2 : le plan d'action du risque disparaît avec lui.
  db.prepare('DELETE FROM actions WHERE risque_id = ?').run(req.params.id);
  res.status(204).end();
});

// v2 : audits de conformité NIS2 / ISO 27001 (voir audits.js)
app.use('/api', routesAudits);
// v2 : plans d'action des risques (voir actions.js)
app.use('/api', routesActions);
// v2 : demandes d'audit des clients et messagerie interne (voir messagerie.js)
app.use('/api', require('./messagerie'));

app.listen(PORT, () => {
  console.log('Ryzyko disponible sur http://localhost:' + PORT);
});
