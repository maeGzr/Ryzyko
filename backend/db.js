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

module.exports = db;
