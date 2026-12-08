// db.js : connexion à la base SQLite et création de la table au démarrage
const path = require('path');
const Database = require('better-sqlite3');

// Fichier ryzyko.db dans /backend (jamais :memory: sinon les données disparaissent)
const db = new Database(path.join(__dirname, 'ryzyko.db'));

// La table est créée si elle n'existe pas (indispensable car *.db est ignoré par Git)
db.exec(`
  CREATE TABLE IF NOT EXISTS risques (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    titre         TEXT NOT NULL,
    description   TEXT,
    categorie     TEXT NOT NULL CHECK (categorie IN ('Technique','Humain','Juridique','Financier')),
    probabilite   INTEGER NOT NULL CHECK (probabilite BETWEEN 1 AND 5),
    impact        INTEGER NOT NULL CHECK (impact BETWEEN 1 AND 5),
    proprietaire  TEXT,
    statut        TEXT NOT NULL DEFAULT 'Identifié'
                  CHECK (statut IN ('Identifié','En traitement','Maîtrisé','Accepté')),
    mesure        TEXT,
    date_creation TEXT NOT NULL DEFAULT (date('now'))
  )
`);

// v2 : échéance de traitement de chaque risque (AAAA-MM-JJ). Ajoutée par
// ALTER TABLE pour les bases créées avant la v2, puis remplie pour les risques
// existants : date de création + délai selon la criticité (voir server.js).
const colonnes = db.prepare('PRAGMA table_info(risques)').all().map((c) => c.name);
if (!colonnes.includes('echeance')) {
  db.exec('ALTER TABLE risques ADD COLUMN echeance TEXT');
}
// v2 : un risque peut venir d'un écart d'audit. audit_id = dernier audit qui l'a
// relevé ; origine = « entreprise|référentiel|contrôle » (entreprise en minuscules),
// qui sert à ne pas créer deux fois le même risque quand on refait l'audit.
if (!colonnes.includes('audit_id')) db.exec('ALTER TABLE risques ADD COLUMN audit_id INTEGER');
if (!colonnes.includes('origine')) db.exec('ALTER TABLE risques ADD COLUMN origine TEXT');

db.exec(`
  UPDATE risques SET echeance = date(date_creation, '+' ||
    CASE WHEN probabilite * impact >= 15 THEN 30
         WHEN probabilite * impact >= 7  THEN 90
         ELSE 180 END || ' days')
  WHERE echeance IS NULL
`);

// v2 : audits de conformité (NIS2, ISO 27001).
// reponses contient le statut de chaque contrôle, au format JSON :
//   {"NIS2-21a": "conforme", "NIS2-21b": "partiel", ...}
// score (0 à 100) est calculé par le serveur à chaque enregistrement.
db.exec(`
  CREATE TABLE IF NOT EXISTS audits (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    entreprise    TEXT NOT NULL,
    referentiel   TEXT NOT NULL CHECK (referentiel IN ('NIS2','ISO27001')),
    date_audit    TEXT NOT NULL,
    auditeur      TEXT,
    reponses      TEXT NOT NULL,
    score         INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
    observations  TEXT,
    date_creation TEXT NOT NULL DEFAULT (date('now'))
  )
`);

// v2 : risque résiduel (probabilité et impact une fois les actions réalisées).
// Facultatifs : NULL tant que l'utilisateur ne les a pas évalués.
const colonnesRisques = db.prepare('PRAGMA table_info(risques)').all().map((c) => c.name);
if (!colonnesRisques.includes('probabilite_residuelle')) {
  db.exec('ALTER TABLE risques ADD COLUMN probabilite_residuelle INTEGER CHECK (probabilite_residuelle BETWEEN 1 AND 5)');
}
if (!colonnesRisques.includes('impact_residuel')) {
  db.exec('ALTER TABLE risques ADD COLUMN impact_residuel INTEGER CHECK (impact_residuel BETWEEN 1 AND 5)');
}

// v2 : plan d'action d'un risque (plusieurs actions par risque).
db.exec(`
  CREATE TABLE IF NOT EXISTS actions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    risque_id     INTEGER NOT NULL,
    titre         TEXT NOT NULL,
    responsable   TEXT,
    echeance      TEXT,
    statut        TEXT NOT NULL DEFAULT 'À faire' CHECK (statut IN ('À faire','En cours','Terminée')),
    date_creation TEXT NOT NULL DEFAULT (date('now'))
  )
`);

// v2 : preuves d'audit, une par contrôle d'un audit (commentaire et pièce jointe).
// Le fichier est enregistré dans backend/uploads/ sous un nom aléatoire (fichier_chemin) ;
// fichier_nom garde le nom d'origine pour le téléchargement.
db.exec(`
  CREATE TABLE IF NOT EXISTS preuves (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    audit_id       INTEGER NOT NULL,
    controle_id    TEXT NOT NULL,
    commentaire    TEXT,
    fichier_nom    TEXT,
    fichier_chemin TEXT,
    auditeur       TEXT,
    date_maj       TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (audit_id, controle_id)
  )
`);

module.exports = db;
