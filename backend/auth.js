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
//   admin     tout, y compris supprimer un audit ;
//   auditeur  lecture et écriture (risques, actions, audits, preuves) ;
//   lecteur   lecture seule (toute requête autre que GET est refusée : 403).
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
const ROLES = ['admin', 'auditeur', 'lecteur'];

const COMPTES_DEMO = [
  { identifiant: 'mae', nom: 'Maé', role: 'admin' },
  { identifiant: 'andrea', nom: 'Andrea', role: 'auditeur' },
  { identifiant: 'robinson', nom: 'Robinson', role: 'auditeur' },
];
const MOT_DE_PASSE_DEMO = '123456';

db.exec(`
  CREATE TABLE IF NOT EXISTS utilisateurs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    identifiant   TEXT NOT NULL UNIQUE,
    nom           TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin','auditeur','lecteur')),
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
  const inserer = db.prepare('INSERT INTO utilisateurs (identifiant, nom, role, mot_de_passe) VALUES (?, ?, ?, ?)');
  for (const c of COMPTES_DEMO) {
    if (!existe.get(c.identifiant)) inserer.run(c.identifiant, c.nom, c.role, hacher(MOT_DE_PASSE_DEMO));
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
        `SELECT u.id, u.identifiant, u.nom, u.role FROM sessions s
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

// API : sans session -> 401 ; rôle lecteur et requête d'écriture -> 403.
function protegerApi(req, res, next) {
  const utilisateur = utilisateurDeLaRequete(req);
  if (!utilisateur) return res.status(401).json({ erreur: 'Connectez-vous pour continuer.' });
  if (utilisateur.role === 'lecteur' && req.method !== 'GET') {
    return res.status(403).json({ erreur: 'Votre compte est en lecture seule.' });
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
  res.status(200).json({ identifiant: compte.identifiant, nom: compte.nom, role: compte.role });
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

module.exports = { router, protegerPages, protegerApi, exigerAdmin, ROLES };
