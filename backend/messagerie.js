// messagerie.js : demandes d'audit des clients et messagerie interne (v2)
// ----------------------------------------------------------------------------
// Un compte client demande un audit (référentiel, date souhaitée, message).
// La demande ouvre une conversation que voient tous les admins et auditeurs ;
// ils répondent et changent son statut. Le client voit les demandes de SON
// entreprise uniquement.
//
//   GET  /api/demandes                -> conversations visibles (+ non-lus, dernier message)
//   GET  /api/demandes/non-lus        -> { messages } : nombre de messages non lus
//   POST /api/demandes                -> client : nouvelle demande d'audit
//   GET  /api/demandes/:id            -> demande + messages (la marque comme lue)
//   POST /api/demandes/:id/messages   -> répondre (client concerné, admin, auditeur)
//   PUT  /api/demandes/:id/statut     -> admin / auditeur : En attente, Planifié, Refusé
// ----------------------------------------------------------------------------
const express = require('express');
const db = require('./db');
const { entrepriseDuClient } = require('./auth');
const { REFERENTIELS } = require('./referentiels');

const router = express.Router();

const STATUTS_DEMANDE = ['En attente', 'Planifié', 'Refusé'];
const TAILLE_MAX_MESSAGE = 2000;

db.exec(`
  CREATE TABLE IF NOT EXISTS demandes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    entreprise      TEXT NOT NULL,
    referentiel     TEXT NOT NULL,
    date_souhaitee  TEXT,
    statut          TEXT NOT NULL DEFAULT 'En attente',
    date_planifiee  TEXT,
    client_id       INTEGER NOT NULL,
    date_creation   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    demande_id  INTEGER NOT NULL,
    auteur_id   INTEGER,              -- NULL : message automatique (changement de statut)
    auteur_nom  TEXT NOT NULL,        -- gardé même si le compte est supprimé ensuite
    auteur_role TEXT NOT NULL,
    texte       TEXT NOT NULL,
    date        TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Dernier message lu par chaque utilisateur dans chaque conversation
  CREATE TABLE IF NOT EXISTS lectures (
    utilisateur_id INTEGER NOT NULL,
    demande_id     INTEGER NOT NULL,
    dernier_lu     INTEGER NOT NULL,
    PRIMARY KEY (utilisateur_id, demande_id)
  );
`);

const memeEntreprise = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

function estDateValide(texte) {
  if (typeof texte !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
  const [a, m, j] = texte.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}
const aujourdhui = () => new Date().toISOString().slice(0, 10);

function peutVoirDemande(req, demande) {
  const entreprise = entrepriseDuClient(req);
  return Boolean(demande) && (entreprise === null || memeEntreprise(demande.entreprise, entreprise));
}

// Messages non lus d'une conversation pour l'utilisateur (ceux des autres seulement).
const SQL_NON_LUS = `
  SELECT COUNT(*) FROM messages m
  WHERE m.demande_id = d.id
    AND (m.auteur_id IS NULL OR m.auteur_id != @moi)
    AND m.id > COALESCE((SELECT dernier_lu FROM lectures l WHERE l.utilisateur_id = @moi AND l.demande_id = d.id), 0)`;

function demandesVisibles(req) {
  const lignes = db
    .prepare(
      `SELECT d.*, u.nom AS client_nom,
         (${SQL_NON_LUS}) AS non_lus,
         (SELECT texte FROM messages m WHERE m.demande_id = d.id ORDER BY m.id DESC LIMIT 1) AS dernier_message,
         (SELECT date FROM messages m WHERE m.demande_id = d.id ORDER BY m.id DESC LIMIT 1) AS date_dernier_message
       FROM demandes d LEFT JOIN utilisateurs u ON u.id = d.client_id
       ORDER BY date_dernier_message DESC, d.id DESC`
    )
    .all({ moi: req.utilisateur.id });
  return lignes.filter((d) => peutVoirDemande(req, d));
}

function ajouterMessage(demandeId, utilisateur, texte) {
  const info = db
    .prepare('INSERT INTO messages (demande_id, auteur_id, auteur_nom, auteur_role, texte) VALUES (?, ?, ?, ?, ?)')
    .run(demandeId, utilisateur ? utilisateur.id : null, utilisateur ? utilisateur.nom : 'Ryzyko', utilisateur ? utilisateur.role : 'systeme', texte);
  // Ce qu'on écrit soi-même est forcément lu.
  if (utilisateur) marquerLu(utilisateur.id, demandeId, info.lastInsertRowid);
  return info.lastInsertRowid;
}

function marquerLu(utilisateurId, demandeId, messageId) {
  db.prepare(
    `INSERT INTO lectures (utilisateur_id, demande_id, dernier_lu) VALUES (?, ?, ?)
     ON CONFLICT (utilisateur_id, demande_id) DO UPDATE SET dernier_lu = MAX(dernier_lu, excluded.dernier_lu)`
  ).run(utilisateurId, demandeId, messageId);
}

function lireTexte(valeur) {
  const texte = typeof valeur === 'string' ? valeur.trim() : '';
  if (!texte) return { erreur: 'Le message est vide.' };
  if (texte.length > TAILLE_MAX_MESSAGE) return { erreur: `Le message dépasse ${TAILLE_MAX_MESSAGE} caractères.` };
  return { texte };
}

// --- Routes -------------------------------------------------------------------

router.get('/demandes', (req, res) => {
  res.status(200).json({ demandes: demandesVisibles(req), statuts: STATUTS_DEMANDE });
});

router.get('/demandes/non-lus', (req, res) => {
  const messages = demandesVisibles(req).reduce((total, d) => total + d.non_lus, 0);
  res.status(200).json({ messages });
});

// Seul un compte client crée une demande : elle est rattachée à son entreprise.
router.post('/demandes', (req, res) => {
  if (req.utilisateur.role !== 'client') {
    return res.status(403).json({ erreur: 'Seul un compte client peut demander un audit.' });
  }
  const b = req.body || {};
  const ref = REFERENTIELS.find((r) => r.code === b.referentiel);
  if (!ref) return res.status(400).json({ erreur: 'Choisissez le référentiel : NIS2 ou ISO 27001.' });
  let dateSouhaitee = null;
  if (b.date_souhaitee) {
    if (!estDateValide(b.date_souhaitee) || b.date_souhaitee < aujourdhui()) {
      return res.status(400).json({ erreur: "La date souhaitée doit être une date valide, aujourd'hui ou plus tard." });
    }
    dateSouhaitee = b.date_souhaitee;
  }
  const { texte, erreur } = lireTexte(b.message);
  if (erreur) return res.status(400).json({ erreur });

  const id = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO demandes (entreprise, referentiel, date_souhaitee, client_id) VALUES (?, ?, ?, ?)')
      .run(req.utilisateur.entreprise, ref.code, dateSouhaitee, req.utilisateur.id);
    ajouterMessage(info.lastInsertRowid, req.utilisateur, texte);
    return info.lastInsertRowid;
  })();
  res.status(201).json(db.prepare('SELECT * FROM demandes WHERE id = ?').get(id));
});

router.get('/demandes/:id', (req, res) => {
  const demande = db
    .prepare('SELECT d.*, u.nom AS client_nom FROM demandes d LEFT JOIN utilisateurs u ON u.id = d.client_id WHERE d.id = ?')
    .get(req.params.id);
  if (!peutVoirDemande(req, demande)) return res.status(404).json({ erreur: 'Demande introuvable.' });
  const messages = db
    .prepare('SELECT id, auteur_id, auteur_nom, auteur_role, texte, date FROM messages WHERE demande_id = ? ORDER BY id')
    .all(demande.id);
  if (messages.length) marquerLu(req.utilisateur.id, demande.id, messages[messages.length - 1].id);
  res.status(200).json({ ...demande, messages, statuts: STATUTS_DEMANDE });
});

router.post('/demandes/:id/messages', (req, res) => {
  const demande = db.prepare('SELECT * FROM demandes WHERE id = ?').get(req.params.id);
  if (!peutVoirDemande(req, demande)) return res.status(404).json({ erreur: 'Demande introuvable.' });
  const { texte, erreur } = lireTexte(req.body?.texte);
  if (erreur) return res.status(400).json({ erreur });
  const id = ajouterMessage(demande.id, req.utilisateur, texte);
  res.status(201).json(db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
});

// Statut : réservé aux admins et auditeurs. Un message automatique le signale au client.
router.put('/demandes/:id/statut', (req, res) => {
  if (req.utilisateur.role === 'client') return res.status(403).json({ erreur: 'Action réservée aux auditeurs.' });
  const demande = db.prepare('SELECT * FROM demandes WHERE id = ?').get(req.params.id);
  if (!demande) return res.status(404).json({ erreur: 'Demande introuvable.' });
  const { statut, date_planifiee: datePlanifiee } = req.body || {};
  if (!STATUTS_DEMANDE.includes(statut)) return res.status(400).json({ erreur: 'Statut inconnu.' });
  if (statut === 'Planifié' && !estDateValide(datePlanifiee)) {
    return res.status(400).json({ erreur: "Indiquez la date prévue de l'audit." });
  }
  const date = statut === 'Planifié' ? datePlanifiee : null;
  db.prepare('UPDATE demandes SET statut = ?, date_planifiee = ? WHERE id = ?').run(statut, date, demande.id);
  const [a, m, j] = (date ?? '').split('-');
  const texte =
    statut === 'Planifié'
      ? `${req.utilisateur.nom} a planifié l'audit pour le ${j}/${m}/${a}.`
      : statut === 'Refusé'
        ? `${req.utilisateur.nom} a refusé la demande.`
        : `${req.utilisateur.nom} a remis la demande en attente.`;
  ajouterMessage(demande.id, null, texte);
  res.status(200).json(db.prepare('SELECT * FROM demandes WHERE id = ?').get(demande.id));
});

module.exports = router;
