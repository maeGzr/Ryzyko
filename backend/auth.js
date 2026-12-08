// auth.js : connexion, sessions et rôles (v2)
// ----------------------------------------------------------------------------
// Aucune dépendance ajoutée : les mots de passe sont hachés avec crypto.scrypt
// (module intégré à Node.js) et la session est un jeton aléatoire gardé dans un
// cookie HttpOnly. Le jeton est enregistré en base (table sessions) : on peut
// redémarrer le serveur sans être déconnecté.
//
//   POST /api/connexion     { identifiant, mot_de_passe } -> 200 + utilisateur, ou 401
//   POST /api/deconnexion   -> 204
//   GET  /api/moi           -> 200 + utilisateur connecté, ou 401
//   PUT  /api/moi/mot-de-passe { actuel, nouveau } -> 204, 400 ou 401
//
// Rôles :
//   admin     tout, y compris supprimer un audit et gérer les comptes ;
//   auditeur  lecture et écriture (risques, actions, audits, preuves) ;
//   client    utilisateur d'une entreprise auditée : lecture seule, et seulement
//             les audits et les risques de SON entreprise (colonne entreprise).
//             Il peut seulement demander un audit et écrire dans la messagerie.
//
// Gestion des comptes (admin uniquement, voir routesComptes plus bas) :
//   GET    /api/utilisateurs                    -> liste
//   POST   /api/utilisateurs                    -> création
//   PUT    /api/utilisateurs/:id                -> nom, rôle, entreprise
//   PUT    /api/utilisateurs/:id/mot-de-passe   -> réinitialisation
//   DELETE /api/utilisateurs/:id                -> suppression
//   POST   /api/utilisateurs/clients-manquants  -> un compte client par entreprise auditée
//
// Comptes de démonstration créés au démarrage s'ils n'existent pas, avec le mot
// de passe 123456 : à changer avant toute utilisation réelle (voir README).
// ----------------------------------------------------------------------------
const crypto = require('crypto');
const express = require('express');
const db = require('./db');

const router = express.Router();

const NOM_COOKIE = 'ryzyko_session';
const DUREE_SESSION_HEURES = 8;
const ROLES = ['admin', 'auditeur', 'client'];

const COMPTES_DEMO = [
  // L'équipe : administrateurs
  { identifiant: 'mae', nom: 'Maé', role: 'admin' },
  { identifiant: 'andrea', nom: 'Andrea', role: 'admin' },
  { identifiant: 'robinson', nom: 'Robinson', role: 'admin' },
  // Auditeurs de démonstration
  { identifiant: 'auditeur1', nom: 'Auditeur démo 1', role: 'auditeur' },
  { identifiant: 'auditeur2', nom: 'Auditeur démo 2', role: 'auditeur' },
  // Un client par entreprise de démonstration auditée
  { identifiant: 'transports-martin', nom: 'Transports Martin', role: 'client', entreprise: 'Transports Martin' },
  { identifiant: 'clinique-du-parc', nom: 'Clinique du Parc', role: 'client', entreprise: 'Clinique du Parc' },
  { identifiant: 'boulangerie-dupont', nom: 'Boulangerie Dupont', role: 'client', entreprise: 'Boulangerie Dupont' },
];
const MOT_DE_PASSE_DEMO = '123456';

db.exec(`
  CREATE TABLE IF NOT EXISTS utilisateurs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    identifiant   TEXT NOT NULL UNIQUE,
    nom           TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin','auditeur','client')),
    entreprise    TEXT,
    mot_de_passe  TEXT NOT NULL,
    date_creation TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    jeton          TEXT PRIMARY KEY,
    utilisateur_id INTEGER NOT NULL,
    expire         TEXT NOT NULL
  );
`);

// --- Mots de passe ----------------------------------------------------------
// Format enregistré : « scrypt:sel:empreinte » (hexadécimal). Le sel est
// différent pour chaque compte : deux mots de passe identiques ne donnent pas la
// même empreinte.

function hacher(motDePasse) {
  const sel = crypto.randomBytes(16).toString('hex');
  const empreinte = crypto.scryptSync(motDePasse, sel, 64).toString('hex');
  return `scrypt:${sel}:${empreinte}`;
}

function verifier(motDePasse, enregistre) {
  const [algo, sel, empreinte] = String(enregistre).split(':');
  if (algo !== 'scrypt' || !sel || !empreinte) return false;
  const calcule = crypto.scryptSync(motDePasse, sel, 64);
  const attendu = Buffer.from(empreinte, 'hex');
  // Comparaison en temps constant : le temps de réponse ne trahit rien.
  return attendu.length === calcule.length && crypto.timingSafeEqual(attendu, calcule);
}

// « Maé », « MAE » et « mae » désignent le même identifiant.
function normaliserIdentifiant(texte) {
  return String(texte ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Crée les comptes de démonstration manquants (sans toucher aux comptes existants).
function creerComptesDemo() {
  const existe = db.prepare('SELECT id FROM utilisateurs WHERE identifiant = ?');
  const inserer = db.prepare('INSERT INTO utilisateurs (identifiant, nom, role, entreprise, mot_de_passe) VALUES (?, ?, ?, ?, ?)');
  for (const c of COMPTES_DEMO) {
    if (!existe.get(c.identifiant)) inserer.run(c.identifiant, c.nom, c.role, c.entreprise ?? null, hacher(MOT_DE_PASSE_DEMO));
  }
}
creerComptesDemo();

// --- Sessions ---------------------------------------------------------------

function lireCookie(req, nom) {
  for (const morceau of String(req.headers.cookie || '').split(';')) {
    const [cle, ...valeur] = morceau.trim().split('=');
    if (cle === nom) return decodeURIComponent(valeur.join('='));
  }
  return null;
}

function ecrireCookie(res, jeton, maxAgeSecondes) {
  const morceaux = [
    `${NOM_COOKIE}=${jeton}`,
    'Path=/',
    'HttpOnly', // inaccessible au JavaScript de la page
    'SameSite=Lax', // pas envoyé par les formulaires d'autres sites
    `Max-Age=${maxAgeSecondes}`,
  ];
  if (process.env.COOKIE_SECURE === 'true') morceaux.push('Secure'); // à activer derrière HTTPS
  res.setHeader('Set-Cookie', morceaux.join('; '));
}

const formatSql = (date) => date.toISOString().replace('T', ' ').slice(0, 19);

function utilisateurDeLaRequete(req) {
  const jeton = lireCookie(req, NOM_COOKIE);
  if (!jeton || !/^[a-f0-9]{64}$/.test(jeton)) return null;
  return (
    db
      .prepare(
        `SELECT u.id, u.identifiant, u.nom, u.role, u.entreprise FROM sessions s
         JOIN utilisateurs u ON u.id = s.utilisateur_id
         WHERE s.jeton = ? AND s.expire > ?`
      )
      .get(jeton, formatSql(new Date())) || null
  );
}

// --- Middlewares --------------------------------------------------------------

// Pages HTML : sans session, on renvoie vers la page de connexion.
function protegerPages(req, res, next) {
  const estPage = req.method === 'GET' && (req.path === '/' || req.path.endsWith('.html'));
  if (!estPage || req.path === '/connexion.html') return next();
  if (utilisateurDeLaRequete(req)) return next();
  const retour = encodeURIComponent(req.originalUrl);
  res.redirect(`/connexion.html?retour=${retour}`);
}

// API : sans session -> 401 ; client et requête d'écriture -> 403.
function protegerApi(req, res, next) {
  const utilisateur = utilisateurDeLaRequete(req);
  if (!utilisateur) return res.status(401).json({ erreur: 'Connectez-vous pour continuer.' });
  // Un client ne peut écrire que dans la messagerie (demandes d'audit et réponses).
  if (utilisateur.role === 'client' && req.method !== 'GET' && !req.path.startsWith('/demandes')) {
    return res.status(403).json({ erreur: 'Votre compte client est en lecture seule.' });
  }
  req.utilisateur = utilisateur;
  next();
}

// À placer sur une route réservée aux administrateurs.
function exigerAdmin(req, res, next) {
  if (req.utilisateur?.role !== 'admin') {
    return res.status(403).json({ erreur: 'Action réservée aux administrateurs.' });
  }
  next();
}

// --- Routes -------------------------------------------------------------------

router.post('/connexion', (req, res) => {
  const identifiant = normaliserIdentifiant(req.body?.identifiant);
  const motDePasse = typeof req.body?.mot_de_passe === 'string' ? req.body.mot_de_passe : '';
  const compte = db.prepare('SELECT * FROM utilisateurs WHERE identifiant = ?').get(identifiant);

  // Même message que l'identifiant ou le mot de passe soit faux, et un petit délai
  // pour ralentir les essais à la chaîne.
  if (!compte || !verifier(motDePasse, compte.mot_de_passe)) {
    return setTimeout(() => res.status(401).json({ erreur: 'Identifiant ou mot de passe incorrect.' }), 600);
  }

  const jeton = crypto.randomBytes(32).toString('hex');
  const expire = new Date(Date.now() + DUREE_SESSION_HEURES * 3600 * 1000);
  db.prepare('DELETE FROM sessions WHERE expire <= ?').run(formatSql(new Date())); // ménage
  db.prepare('INSERT INTO sessions (jeton, utilisateur_id, expire) VALUES (?, ?, ?)').run(jeton, compte.id, formatSql(expire));
  ecrireCookie(res, jeton, DUREE_SESSION_HEURES * 3600);
  res.status(200).json({ identifiant: compte.identifiant, nom: compte.nom, role: compte.role, entreprise: compte.entreprise });
});

router.post('/deconnexion', (req, res) => {
  const jeton = lireCookie(req, NOM_COOKIE);
  if (jeton) db.prepare('DELETE FROM sessions WHERE jeton = ?').run(jeton);
  ecrireCookie(res, '', 0);
  res.status(204).end();
});

router.get('/moi', (req, res) => {
  const utilisateur = utilisateurDeLaRequete(req);
  if (!utilisateur) return res.status(401).json({ erreur: 'Non connecté.' });
  res.status(200).json(utilisateur);
});

router.put('/moi/mot-de-passe', (req, res) => {
  const utilisateur = utilisateurDeLaRequete(req);
  if (!utilisateur) return res.status(401).json({ erreur: 'Non connecté.' });
  const { actuel, nouveau } = req.body || {};
  const compte = db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(utilisateur.id);
  if (typeof actuel !== 'string' || !verifier(actuel, compte.mot_de_passe)) {
    return res.status(400).json({ erreur: 'Le mot de passe actuel est incorrect.' });
  }
  if (typeof nouveau !== 'string' || nouveau.length < 8) {
    return res.status(400).json({ erreur: 'Le nouveau mot de passe doit faire au moins 8 caractères.' });
  }
  db.prepare('UPDATE utilisateurs SET mot_de_passe = ? WHERE id = ?').run(hacher(nouveau), compte.id);
  // Les autres sessions de ce compte sont fermées ; celle-ci reste ouverte.
  db.prepare('DELETE FROM sessions WHERE utilisateur_id = ? AND jeton != ?').run(compte.id, lireCookie(req, NOM_COOKIE));
  res.status(204).end();
});

// --- Visibilité d'un client ----------------------------------------------------
// Un client ne voit que son entreprise. Ces fonctions renvoient « tout est
// visible » pour un admin ou un auditeur.

// Nom de l'entreprise du client connecté, ou null (admin, auditeur).
function entrepriseDuClient(req) {
  return req.utilisateur?.role === 'client' ? req.utilisateur.entreprise ?? '' : null;
}

const memeEntreprise = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

function peutVoirAudit(req, audit) {
  const entreprise = entrepriseDuClient(req);
  return entreprise === null || (audit && memeEntreprise(audit.entreprise, entreprise));
}

// Un risque appartient à une entreprise s'il vient d'un de ses audits
// (audit_id) ou d'un écart d'audit (origine « entreprise|référentiel|contrôle »).
function peutVoirRisque(req, risque) {
  const entreprise = entrepriseDuClient(req);
  if (entreprise === null) return true;
  if (!risque) return false;
  if (risque.origine && memeEntreprise(String(risque.origine).split('|')[0], entreprise)) return true;
  if (!risque.audit_id) return false;
  const audit = db.prepare('SELECT entreprise FROM audits WHERE id = ?').get(risque.audit_id);
  return Boolean(audit && memeEntreprise(audit.entreprise, entreprise));
}

// --- Gestion des comptes (admin uniquement) ------------------------------------

const routesComptes = express.Router();
routesComptes.use('/utilisateurs', exigerAdmin);

const COLONNES = 'id, identifiant, nom, role, entreprise, date_creation';
const lireCompte = (id) => db.prepare(`SELECT ${COLONNES} FROM utilisateurs WHERE id = ?`).get(id);

// Mot de passe provisoire lisible (sans 0/O ni 1/l), affiché une seule fois à l'admin.
function motDePasseProvisoire() {
  const lettres = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(12), (o) => lettres[o % lettres.length]).join('');
}

// « Clinique du Parc » -> « clinique-du-parc »
function identifiantDepuis(texte) {
  return normaliserIdentifiant(texte).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

// Vérifie le corps d'une création (complet) ou d'une modification (partiel).
function validerCompte(b, creation) {
  const erreurs = {};
  const donnees = {};
  if (creation) {
    donnees.identifiant = normaliserIdentifiant(b.identifiant);
    if (!/^[a-z0-9._-]{2,40}$/.test(donnees.identifiant)) {
      erreurs.identifiant = 'De 2 à 40 caractères : lettres, chiffres, point, tiret ou tiret bas.';
    } else if (db.prepare('SELECT id FROM utilisateurs WHERE identifiant = ?').get(donnees.identifiant)) {
      erreurs.identifiant = 'Cet identifiant existe déjà.';
    }
  }
  donnees.nom = typeof b.nom === 'string' ? b.nom.trim() : '';
  if (!donnees.nom || donnees.nom.length > 80) erreurs.nom = 'Le nom est obligatoire (80 caractères au plus).';
  donnees.role = b.role;
  if (!ROLES.includes(b.role)) erreurs.role = 'Rôle inconnu.';
  donnees.entreprise = b.role === 'client' && typeof b.entreprise === 'string' ? b.entreprise.trim() : null;
  if (b.role === 'client' && !donnees.entreprise) erreurs.entreprise = "Un compte client doit être rattaché à une entreprise.";
  if (creation && b.mot_de_passe !== undefined && b.mot_de_passe !== '') {
    if (typeof b.mot_de_passe !== 'string' || b.mot_de_passe.length < 8) erreurs.mot_de_passe = 'Au moins 8 caractères (ou laisser vide).';
  }
  return { erreurs, donnees };
}

routesComptes.get('/utilisateurs', (req, res) => {
  const comptes = db.prepare(`SELECT ${COLONNES} FROM utilisateurs ORDER BY role, nom`).all();
  // Entreprises déjà auditées : proposées dans le formulaire et pour les comptes clients.
  const entreprises = db.prepare('SELECT DISTINCT entreprise FROM audits ORDER BY entreprise').all().map((l) => l.entreprise);
  res.status(200).json({ comptes, entreprises, roles: ROLES });
});

// Sans mot de passe fourni, un mot de passe provisoire est généré et renvoyé une seule fois.
routesComptes.post('/utilisateurs', (req, res) => {
  const { erreurs, donnees } = validerCompte(req.body || {}, true);
  if (Object.keys(erreurs).length) return res.status(400).json({ erreur: Object.values(erreurs).join(' '), champs: erreurs });
  const provisoire = req.body.mot_de_passe ? null : motDePasseProvisoire();
  const info = db
    .prepare('INSERT INTO utilisateurs (identifiant, nom, role, entreprise, mot_de_passe) VALUES (?, ?, ?, ?, ?)')
    .run(donnees.identifiant, donnees.nom, donnees.role, donnees.entreprise, hacher(provisoire ?? req.body.mot_de_passe));
  res.status(201).json({ ...lireCompte(info.lastInsertRowid), mot_de_passe_provisoire: provisoire });
});

routesComptes.put('/utilisateurs/:id', (req, res) => {
  const compte = lireCompte(req.params.id);
  if (!compte) return res.status(404).json({ erreur: 'Compte introuvable.' });
  const { erreurs, donnees } = validerCompte(req.body || {}, false);
  // Un admin ne peut pas se retirer ses propres droits : il resterait toujours un admin.
  if (compte.id === req.utilisateur.id && donnees.role !== 'admin') erreurs.role = 'Vous ne pouvez pas retirer votre propre rôle admin.';
  if (Object.keys(erreurs).length) return res.status(400).json({ erreur: Object.values(erreurs).join(' '), champs: erreurs });
  db.prepare('UPDATE utilisateurs SET nom = ?, role = ?, entreprise = ? WHERE id = ?').run(donnees.nom, donnees.role, donnees.entreprise, compte.id);
  res.status(200).json(lireCompte(compte.id));
});

// Réinitialisation : nouveau mot de passe provisoire, et ses sessions sont fermées.
routesComptes.put('/utilisateurs/:id/mot-de-passe', (req, res) => {
  const compte = lireCompte(req.params.id);
  if (!compte) return res.status(404).json({ erreur: 'Compte introuvable.' });
  const provisoire = motDePasseProvisoire();
  db.prepare('UPDATE utilisateurs SET mot_de_passe = ? WHERE id = ?').run(hacher(provisoire), compte.id);
  db.prepare('DELETE FROM sessions WHERE utilisateur_id = ? AND jeton != ?').run(compte.id, lireCookie(req, NOM_COOKIE) ?? '');
  res.status(200).json({ ...compte, mot_de_passe_provisoire: provisoire });
});

routesComptes.delete('/utilisateurs/:id', (req, res) => {
  const compte = lireCompte(req.params.id);
  if (!compte) return res.status(404).json({ erreur: 'Compte introuvable.' });
  if (compte.id === req.utilisateur.id) return res.status(400).json({ erreur: 'Vous ne pouvez pas supprimer votre propre compte.' });
  db.prepare('DELETE FROM sessions WHERE utilisateur_id = ?').run(compte.id);
  db.prepare('DELETE FROM utilisateurs WHERE id = ?').run(compte.id);
  res.status(204).end();
});

// Crée un compte client pour chaque entreprise auditée qui n'en a pas encore.
routesComptes.post('/utilisateurs/clients-manquants', (req, res) => {
  const entreprises = db.prepare('SELECT DISTINCT entreprise FROM audits ORDER BY entreprise').all().map((l) => l.entreprise);
  const clients = db.prepare("SELECT entreprise FROM utilisateurs WHERE role = 'client'").all();
  const crees = [];
  for (const entreprise of entreprises) {
    if (clients.some((c) => memeEntreprise(c.entreprise, entreprise))) continue;
    let identifiant = identifiantDepuis(entreprise) || 'client';
    for (let n = 2; db.prepare('SELECT id FROM utilisateurs WHERE identifiant = ?').get(identifiant); n++) {
      identifiant = `${identifiantDepuis(entreprise).slice(0, 36) || 'client'}-${n}`;
    }
    const provisoire = motDePasseProvisoire();
    const info = db
      .prepare("INSERT INTO utilisateurs (identifiant, nom, role, entreprise, mot_de_passe) VALUES (?, ?, 'client', ?, ?)")
      .run(identifiant, entreprise, entreprise, hacher(provisoire));
    crees.push({ ...lireCompte(info.lastInsertRowid), mot_de_passe_provisoire: provisoire });
  }
  res.status(201).json(crees);
});

module.exports = {
  router,
  routesComptes,
  protegerPages,
  protegerApi,
  exigerAdmin,
  entrepriseDuClient,
  peutVoirAudit,
  peutVoirRisque,
  ROLES,
};
