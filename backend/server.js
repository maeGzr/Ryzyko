// server.js : serveur Express + API CRUD /api/risques + service du frontend
require('dotenv').config();
const path = require('path');
const express = require('express');
const db = require('./db');
const routesAudits = require('./audits');

const app = express();
const PORT = process.env.PORT || 3000;

const CATEGORIES = ['Technique', 'Humain', 'Juridique', 'Financier'];
const STATUTS = ['Identifié', 'En traitement', 'Maîtrisé', 'Accepté'];

// v2 : délai de traitement selon la dangerosité (criticité = probabilité × impact).
// Élevé (15 à 25) : 30 jours · Moyen (7 à 14) : 90 jours · Faible (1 à 6) : 180 jours.
// Mêmes délais dans db.js (risques existants) et dans frontend/app.js (suggestion).
function delaiTraitement(criticite) {
  if (criticite >= 15) return 30;
  if (criticite >= 7) return 90;
  return 180;
}

// Date du jour + nbJours, au format AAAA-MM-JJ (heure locale du serveur).
function dansNJours(nbJours) {
  const d = new Date();
  d.setDate(d.getDate() + nbJours);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Vérifie qu'une chaîne est une vraie date AAAA-MM-JJ (refuse 2026-02-30).
function estDateValide(texte) {
  if (typeof texte !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
  const [a, m, j] = texte.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

app.use(express.json());

// Le frontend est servi par Express : même origine, donc pas de CORS
app.use(express.static(path.join(__dirname, '..', 'frontend')));
// Le logo et les captures (dossier assets/ à la racine) sont servis sous /assets
app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));

// La criticité n'est pas stockée : elle est calculée à chaque lecture
const SELECT = 'SELECT *, probabilite * impact AS criticite FROM risques';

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
    },
  };
}

// GET /api/risques : liste
app.get('/api/risques', (req, res) => {
  res.status(200).json(db.prepare(SELECT + ' ORDER BY id').all());
});

// GET /api/risques/:id : un risque
app.get('/api/risques/:id', (req, res) => {
  const risque = db.prepare(SELECT + ' WHERE id = ?').get(req.params.id);
  if (!risque) return res.status(404).json({ erreur: 'Risque introuvable.' });
  res.status(200).json(risque);
});

// POST /api/risques : création
app.post('/api/risques', (req, res) => {
  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  const info = db
    .prepare(
      `INSERT INTO risques (titre, description, categorie, probabilite, impact, proprietaire, statut, mesure, echeance)
       VALUES (@titre, @description, @categorie, @probabilite, @impact, @proprietaire, @statut, @mesure, @echeance)`
    )
    .run(donnees);

  const cree = db.prepare(SELECT + ' WHERE id = ?').get(info.lastInsertRowid);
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
       statut = @statut, mesure = @mesure, echeance = @echeance
     WHERE id = @id`
  ).run({ ...donnees, id: req.params.id });

  res.status(200).json(db.prepare(SELECT + ' WHERE id = ?').get(req.params.id));
});

// DELETE /api/risques/:id : suppression
app.delete('/api/risques/:id', (req, res) => {
  const info = db.prepare('DELETE FROM risques WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ erreur: 'Risque introuvable.' });
  res.status(204).end();
});

// v2 : audits de conformité NIS2 / ISO 27001 (voir audits.js)
app.use('/api', routesAudits);

app.listen(PORT, () => {
  console.log('Ryzyko disponible sur http://localhost:' + PORT);
});
