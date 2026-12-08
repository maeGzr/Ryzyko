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
//   risques        (POST et PUT) bilan des risques créés, rouverts, maîtrisés ou
//                  suivis dans le registre ; envoyer "creer_risques": false pour ne
//                  pas toucher au registre
//   rappel         « a_jour », « bientot » (30 jours ou moins), « depasse », ou
//                  « remplace » quand un audit plus récent existe pour la même
//                  entreprise et le même référentiel
// ----------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { REFERENTIELS, STATUTS_CONTROLE, controlesDe, migrerReponses, trouverControle } = require('./referentiels');
const { delaiTraitement, dansNJours } = require('./delais');
const { exigerAdmin, peutVoirAudit } = require('./auth');

const router = express.Router();

// v2 : pièces jointes des preuves d'audit (dossier ignoré par Git, créé au besoin).
const DOSSIER_PREUVES = path.join(__dirname, 'uploads');
const TAILLE_MAX_PREUVE = '10mb';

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

// --- Écarts d'audit -> registre des risques --------------------------------
// Un contrôle « non conforme » ou « partiel » devient un risque du registre
// (et apparaît donc dans la matrice). Sa probabilité et son impact dépendent du
// contrôle (une absence de sauvegardes est plus grave qu'une documentation
// incomplète) et de la réponse : voir evaluations.js.
// Pas de doublon : la colonne « origine » (entreprise|référentiel|contrôle)
// retrouve le risque déjà créé par un audit précédent.
const { evaluerEcart } = require('./evaluations');
const TEXTE_ECART = { non_conforme: 'non conforme', partiel: 'partiellement conforme' };

// Résiduel à enregistrer : l'évaluation de l'audit, ou rien si elle est égale à
// l'évaluation de départ (le risque est alors placé selon celle-ci).
function residuelSiDifferent(risque, evaluation) {
  const identique = risque.probabilite === evaluation.probabilite && risque.impact === evaluation.impact;
  return identique ? [null, null] : [evaluation.probabilite, evaluation.impact];
}

function origineDe(entreprise, referentiel, idControle) {
  return `${entreprise.trim().toLowerCase()}|${referentiel}|${idControle}`;
}

// --- Recalage des risques créés avant evaluations.js (une seule fois) ---------
// Ils étaient tous en 4 × 4 (non conforme) ou 3 × 3 (partiel), et un risque
// maîtrisé gardait sa case orange ou rouge. On recalcule, pour chaque risque
// issu d'un audit, l'évaluation de départ (d'après la réponse notée dans sa
// description) et le risque résiduel (d'après la réponse du dernier audit).
// Un risque que l'utilisateur a réévalué à la main (autre note que 4×4 / 3×3)
// garde son évaluation de départ. La table migrations retient que c'est fait.
db.exec('CREATE TABLE IF NOT EXISTS migrations (nom TEXT PRIMARY KEY, date TEXT NOT NULL DEFAULT (datetime(\'now\')))');
function recalerRisquesDAudit() {
  const NOM = 'evaluation-par-controle';
  if (db.prepare('SELECT 1 FROM migrations WHERE nom = ?').get(NOM)) return;
  const derniers = idsDerniersAudits();
  const reponsesDernierAudit = new Map(); // « entreprise|référentiel » -> réponses
  for (const a of db.prepare('SELECT * FROM audits').all()) {
    if (derniers.has(a.id)) reponsesDernierAudit.set(`${a.entreprise.trim().toLowerCase()}|${a.referentiel}`, JSON.parse(a.reponses));
  }
  const majDepart = db.prepare('UPDATE risques SET probabilite = ?, impact = ? WHERE id = ?');
  const majResiduel = db.prepare('UPDATE risques SET probabilite_residuelle = ?, impact_residuel = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of db.prepare('SELECT * FROM risques WHERE origine IS NOT NULL').all()) {
      const [entreprise, referentiel, idControle] = r.origine.split('|');
      const statutDepart = /partiellement conforme/.test(r.description ?? '') ? 'partiel' : 'non_conforme';
      const ancien = statutDepart === 'partiel' ? [3, 3] : [4, 4];
      if (r.probabilite === ancien[0] && r.impact === ancien[1]) {
        const depart = evaluerEcart(idControle, statutDepart);
        majDepart.run(depart.probabilite, depart.impact, r.id);
      }
      // Le résiduel n'est rempli que s'il est vide : un résiduel saisi à la main est gardé.
      if (r.statut === 'Accepté' || r.probabilite_residuelle !== null) continue;
      const reponse = reponsesDernierAudit.get(`${entreprise}|${referentiel}`)?.[idControle];
      if (r.statut === 'Maîtrisé') {
        majResiduel.run(1, evaluerEcart(idControle, 'conforme').impact, r.id);
      } else if (reponse === 'partiel' || reponse === 'non_conforme') {
        const actuel = evaluerEcart(idControle, reponse);
        const depart = db.prepare('SELECT probabilite, impact FROM risques WHERE id = ?').get(r.id);
        if (actuel.probabilite !== depart.probabilite || actuel.impact !== depart.impact) {
          majResiduel.run(actuel.probabilite, actuel.impact, r.id);
        }
      }
    }
    db.prepare('INSERT INTO migrations (nom) VALUES (?)').run(NOM);
  })();
}

// Met le registre à jour d'après un audit. Renvoie le bilan des changements.
// Seul le dernier audit d'une entreprise pour un référentiel modifie le registre :
// corriger un vieil audit ne doit pas rouvrir des risques déjà traités.
function synchroniserRisques(auditId, donnees) {
  const bilan = { crees: 0, rouverts: 0, maitrises: 0, suivis: 0 };
  if (!idsDerniersAudits().has(Number(auditId))) return bilan;

  const nomRef = REFERENTIELS.find((r) => r.code === donnees.referentiel).nom;
  const [a, m, j] = donnees.date_audit.split('-');
  const dateTexte = `${j}/${m}/${a}`;
  const chercher = db.prepare('SELECT * FROM risques WHERE origine = ? ORDER BY id DESC LIMIT 1');
  const inserer = db.prepare(
    `INSERT INTO risques (titre, description, categorie, probabilite, impact, proprietaire, statut, mesure, echeance, audit_id, origine)
     VALUES (@titre, @description, @categorie, @probabilite, @impact, @proprietaire, 'Identifié', @mesure, @echeance, @audit_id, @origine)`
  );
  // Le risque résiduel suit le dernier audit : il donne la position actuelle du
  // risque dans la matrice (l'évaluation de départ reste celle du premier écart).
  //   écart toujours là -> résiduel = évaluation de l'audit (voir evaluations.js)
  //   contrôle conforme -> Maîtrisé, résiduel 1 × impact du contrôle (case verte)
  const lier = db.prepare('UPDATE risques SET audit_id = ?, probabilite_residuelle = ?, impact_residuel = ? WHERE id = ?');
  const rouvrir = db.prepare(
    "UPDATE risques SET statut = 'Identifié', echeance = ?, audit_id = ?, probabilite_residuelle = ?, impact_residuel = ? WHERE id = ?"
  );
  const maitriser = db.prepare(
    "UPDATE risques SET statut = 'Maîtrisé', audit_id = ?, probabilite_residuelle = 1, impact_residuel = ? WHERE id = ?"
  );
  const lierSeulement = db.prepare('UPDATE risques SET audit_id = ? WHERE id = ?');

  for (const [idControle, statut] of Object.entries(JSON.parse(donnees.reponses))) {
    const origine = origineDe(donnees.entreprise, donnees.referentiel, idControle);
    const existant = chercher.get(origine);
    const ecart = TEXTE_ECART[statut] ? { ...evaluerEcart(idControle, statut), texte: TEXTE_ECART[statut] } : null;

    if (ecart) {
      if (!existant) {
        const c = trouverControle(donnees.referentiel, idControle);
        inserer.run({
          titre: `${donnees.entreprise} · ${c.reference} ${c.libelle}`,
          description: `Écart relevé par l'audit ${nomRef} du ${dateTexte} : contrôle ${ecart.texte} (${c.section}).`,
          categorie: c.categorie,
          probabilite: ecart.probabilite,
          impact: ecart.impact,
          proprietaire: donnees.entreprise,
          mesure: `Mettre en conformité : ${c.libelle}`,
          echeance: dansNJours(delaiTraitement(ecart.probabilite * ecart.impact)),
          audit_id: auditId,
          origine,
        });
        bilan.crees += 1;
      } else if (existant.statut === 'Maîtrisé') {
        // L'écart est revenu : le risque est rouvert avec une nouvelle échéance.
        const [pr, ir] = residuelSiDifferent(existant, ecart);
        rouvrir.run(dansNJours(delaiTraitement(ecart.probabilite * ecart.impact)), auditId, pr, ir, existant.id);
        bilan.rouverts += 1;
      } else if (existant.statut === 'Accepté') {
        // Risque accepté par l'entreprise : on le rattache au nouvel audit sans rien changer d'autre.
        lierSeulement.run(auditId, existant.id);
        bilan.suivis += 1;
      } else {
        // Risque déjà au registre : son risque résiduel prend l'évaluation de ce dernier audit
        // (un non-conforme devenu partiel perd un point de probabilité).
        lier.run(auditId, ...residuelSiDifferent(existant, ecart), existant.id);
        bilan.suivis += 1;
      }
    } else if (statut === 'conforme' && existant && ['Identifié', 'En traitement'].includes(existant.statut)) {
      // Le contrôle est désormais conforme : le risque est considéré comme maîtrisé.
      maitriser.run(auditId, evaluerEcart(idControle, 'conforme').impact, existant.id);
      bilan.maitrises += 1;
    }
  }
  return bilan;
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
  if (avecReponses) {
    // Les audits faits avec une ancienne grille gardent leur note ; leurs réponses
    // sont renommées pour pré-remplir la grille actuelle.
    const reponses = migrerReponses(JSON.parse(audit.reponses));
    const actuels = controlesDe(audit.referentiel);
    resultat.reponses = reponses;
    resultat.controles_manquants = actuels.filter((id) => !(id in reponses)).length;
  }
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
  if (!audit) return null;
  const resultat = enrichir(audit, idsDerniersAudits(), true);
  resultat.preuves = lirePreuves(audit.id);
  return resultat;
}

// --- Preuves d'audit (v2) ---------------------------------------------------
// Une preuve par contrôle d'un audit : commentaire, pièce jointe et auditeur.

// { idControle: { id, commentaire, fichier_nom, fichier_url, auditeur, date_maj } }
function lirePreuves(auditId) {
  const preuves = {};
  for (const p of db.prepare('SELECT * FROM preuves WHERE audit_id = ?').all(auditId)) {
    preuves[p.controle_id] = {
      id: p.id,
      commentaire: p.commentaire,
      fichier_nom: p.fichier_nom,
      fichier_url: p.fichier_chemin ? `/api/preuves/${p.id}/fichier` : null,
      auditeur: p.auditeur,
      date_maj: p.date_maj,
    };
  }
  return preuves;
}

// Enregistre les commentaires envoyés avec l'audit : { idControle: "texte" }.
// Un commentaire vide efface la preuve, sauf si elle a une pièce jointe.
function enregistrerCommentaires(auditId, commentaires, auditeur) {
  if (!commentaires || typeof commentaires !== 'object') return;
  const existante = db.prepare('SELECT * FROM preuves WHERE audit_id = ? AND controle_id = ?');
  for (const [idControle, valeur] of Object.entries(commentaires)) {
    const texte = typeof valeur === 'string' && valeur.trim() ? valeur.trim().slice(0, 2000) : null;
    const preuve = existante.get(auditId, idControle);
    if (!preuve && !texte) continue;
    if (preuve && !texte && !preuve.fichier_chemin) {
      db.prepare('DELETE FROM preuves WHERE id = ?').run(preuve.id);
    } else if (preuve) {
      if (preuve.commentaire !== texte) {
        db.prepare("UPDATE preuves SET commentaire = ?, auditeur = ?, date_maj = datetime('now') WHERE id = ?").run(texte, auditeur, preuve.id);
      }
    } else {
      db.prepare('INSERT INTO preuves (audit_id, controle_id, commentaire, auditeur) VALUES (?, ?, ?, ?)').run(auditId, idControle, texte, auditeur);
    }
  }
}

function supprimerFichier(chemin) {
  if (!chemin) return;
  // basename : on ne sort jamais du dossier uploads, même avec un nom trafiqué.
  fs.rm(path.join(DOSSIER_PREUVES, path.basename(chemin)), { force: true }, () => {});
}

// --- Rapport d'audit (v2) ---------------------------------------------------

// Note de chaque section de la grille pour un audit.
function notesParSection(code, reponses) {
  const ref = REFERENTIELS.find((r) => r.code === code);
  return ref.sections.map((section) => {
    let points = 0;
    let applicables = 0;
    let evalues = 0;
    let ecarts = 0;
    for (const c of section.controles) {
      const statut = reponses[c.id];
      if (!statut) continue;
      evalues += 1;
      if (statut === 'non_conforme' || statut === 'partiel') ecarts += 1;
      const valeur = STATUTS_CONTROLE[statut];
      if (valeur === null) continue;
      points += valeur;
      applicables += 1;
    }
    return {
      titre: section.titre,
      total: section.controles.length,
      evalues,
      ecarts,
      score: applicables ? Math.round((points / applicables) * 100) : null,
    };
  });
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
  // v2 : un compte client ne voit que les audits de son entreprise.
  const audits = db.prepare('SELECT * FROM audits ORDER BY date_audit DESC, id DESC').all().filter((a) => peutVoirAudit(req, a));
  res.status(200).json(audits.map((a) => enrichir(a, derniers, false)));
});

router.get('/audits/:id', (req, res) => {
  const audit = lireAudit(req.params.id);
  if (!audit || !peutVoirAudit(req, audit)) return res.status(404).json({ erreur: 'Audit introuvable.' });
  res.status(200).json(audit);
});

router.post('/audits', (req, res) => {
  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  // Audit et risques sont écrits dans une seule transaction : tout ou rien.
  const enregistrer = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO audits (entreprise, referentiel, date_audit, auditeur, reponses, score, observations)
         VALUES (@entreprise, @referentiel, @date_audit, @auditeur, @reponses, @score, @observations)`
      )
      .run(donnees);
    enregistrerCommentaires(info.lastInsertRowid, req.body.commentaires, req.utilisateur?.nom ?? donnees.auditeur);
    const risques = req.body.creer_risques === false ? null : synchroniserRisques(info.lastInsertRowid, donnees);
    return { ...lireAudit(info.lastInsertRowid), risques };
  });
  res.status(201).json(enregistrer());
});

router.put('/audits/:id', (req, res) => {
  const existe = db.prepare('SELECT id FROM audits WHERE id = ?').get(req.params.id);
  if (!existe) return res.status(404).json({ erreur: 'Audit introuvable.' });

  const { erreur, donnees } = valider(req.body);
  if (erreur) return res.status(400).json({ erreur });

  const enregistrer = db.transaction(() => {
    db.prepare(
      `UPDATE audits SET entreprise = @entreprise, referentiel = @referentiel, date_audit = @date_audit,
         auditeur = @auditeur, reponses = @reponses, score = @score, observations = @observations
       WHERE id = @id`
    ).run({ ...donnees, id: req.params.id });
    enregistrerCommentaires(Number(req.params.id), req.body.commentaires, req.utilisateur?.nom ?? donnees.auditeur);
    const risques = req.body.creer_risques === false ? null : synchroniserRisques(req.params.id, donnees);
    return { ...lireAudit(req.params.id), risques };
  });
  res.status(200).json(enregistrer());
});

// v2 connexion : seul un administrateur peut supprimer un audit.
router.delete('/audits/:id', exigerAdmin, (req, res) => {
  const info = db.prepare('DELETE FROM audits WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ erreur: 'Audit introuvable.' });
  // Les risques créés par cet audit restent au registre ; seul le lien disparaît.
  db.prepare('UPDATE risques SET audit_id = NULL WHERE audit_id = ?').run(req.params.id);
  // Les preuves de l'audit et leurs fichiers sont supprimés.
  for (const p of db.prepare('SELECT fichier_chemin FROM preuves WHERE audit_id = ?').all(req.params.id)) {
    supprimerFichier(p.fichier_chemin);
  }
  db.prepare('DELETE FROM preuves WHERE audit_id = ?').run(req.params.id);
  res.status(204).end();
});

// --- Routes des preuves (v2) -------------------------------------------------
//   PUT    /api/audits/:id/preuves/:controle/fichier -> 200 + preuve (corps = le fichier brut,
//          nom d'origine dans l'en-tête X-Nom-Fichier, encodé avec encodeURIComponent)
//   DELETE /api/audits/:id/preuves/:controle/fichier -> 204
//   GET    /api/preuves/:id/fichier                  -> le fichier, en téléchargement

router.put(
  '/audits/:id/preuves/:controle/fichier',
  express.raw({ type: () => true, limit: TAILLE_MAX_PREUVE }),
  (req, res) => {
    const audit = db.prepare('SELECT * FROM audits WHERE id = ?').get(req.params.id);
    if (!audit) return res.status(404).json({ erreur: 'Audit introuvable.' });
    if (!controlesDe(audit.referentiel).includes(req.params.controle)) {
      return res.status(400).json({ erreur: "Ce contrôle n'appartient pas au référentiel de l'audit." });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ erreur: 'Le fichier est vide.' });
    }

    let nom = 'preuve';
    try {
      nom = decodeURIComponent(req.get('X-Nom-Fichier') || 'preuve');
    } catch {
      // nom mal encodé : on garde « preuve »
    }
    nom = path.basename(nom).replace(/[\u0000-\u001f"]/g, '').slice(0, 150) || 'preuve';
    // Nom aléatoire sur le disque : deux preuves ne s'écrasent jamais, et le nom
    // choisi par l'utilisateur n'est jamais utilisé comme chemin.
    const extension = path.extname(nom).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
    const chemin = crypto.randomUUID() + extension;
    fs.mkdirSync(DOSSIER_PREUVES, { recursive: true });
    fs.writeFileSync(path.join(DOSSIER_PREUVES, chemin), req.body);

    const preuve = db.prepare('SELECT * FROM preuves WHERE audit_id = ? AND controle_id = ?').get(audit.id, req.params.controle);
    if (preuve) {
      supprimerFichier(preuve.fichier_chemin);
      db.prepare("UPDATE preuves SET fichier_nom = ?, fichier_chemin = ?, auditeur = ?, date_maj = datetime('now') WHERE id = ?")
        .run(nom, chemin, req.utilisateur?.nom ?? audit.auditeur, preuve.id);
    } else {
      db.prepare('INSERT INTO preuves (audit_id, controle_id, fichier_nom, fichier_chemin, auditeur) VALUES (?, ?, ?, ?, ?)')
        .run(audit.id, req.params.controle, nom, chemin, req.utilisateur?.nom ?? audit.auditeur);
    }
    res.status(200).json(lirePreuves(audit.id)[req.params.controle]);
  }
);

router.delete('/audits/:id/preuves/:controle/fichier', (req, res) => {
  const preuve = db.prepare('SELECT * FROM preuves WHERE audit_id = ? AND controle_id = ?').get(req.params.id, req.params.controle);
  if (!preuve || !preuve.fichier_chemin) return res.status(404).json({ erreur: 'Pièce jointe introuvable.' });
  supprimerFichier(preuve.fichier_chemin);
  if (preuve.commentaire) {
    db.prepare("UPDATE preuves SET fichier_nom = NULL, fichier_chemin = NULL, date_maj = datetime('now') WHERE id = ?").run(preuve.id);
  } else {
    db.prepare('DELETE FROM preuves WHERE id = ?').run(preuve.id);
  }
  res.status(204).end();
});

router.get('/preuves/:id/fichier', (req, res) => {
  const preuve = db.prepare('SELECT * FROM preuves WHERE id = ?').get(req.params.id);
  const auditDeLaPreuve = preuve && db.prepare('SELECT entreprise FROM audits WHERE id = ?').get(preuve.audit_id);
  if (!preuve || !preuve.fichier_chemin || !peutVoirAudit(req, auditDeLaPreuve)) return res.status(404).json({ erreur: 'Pièce jointe introuvable.' });
  // Toujours en téléchargement : un fichier HTML déposé ne s'ouvre jamais dans la page.
  res.download(path.join(DOSSIER_PREUVES, path.basename(preuve.fichier_chemin)), preuve.fichier_nom, (erreur) => {
    if (erreur && !res.headersSent) res.status(404).json({ erreur: 'Fichier absent du serveur.' });
  });
});

// --- Route du rapport (v2) ----------------------------------------------------
//   GET /api/audits/:id/rapport -> 200 + tout ce qu'il faut pour le rapport imprimable :
//   audit, notes par section, écarts (avec leurs preuves) et plan d'action des risques liés.
router.get('/audits/:id/rapport', (req, res) => {
  const audit = lireAudit(req.params.id);
  if (!audit || !peutVoirAudit(req, audit)) return res.status(404).json({ erreur: 'Audit introuvable.' });
  const ref = REFERENTIELS.find((r) => r.code === audit.referentiel);

  const ecarts = [];
  for (const section of ref.sections) {
    for (const c of section.controles) {
      const statut = audit.reponses[c.id];
      if (statut !== 'non_conforme' && statut !== 'partiel') continue;
      ecarts.push({ ...c, section: section.titre, statut, preuve: audit.preuves[c.id] ?? null });
    }
  }

  // Risques de l'entreprise pour ce référentiel (créés par les audits), avec leurs actions.
  const prefixe = `${audit.entreprise.trim().toLowerCase()}|${audit.referentiel}|`;
  const risques = db
    .prepare(
      `SELECT r.*, r.probabilite * r.impact AS criticite,
         r.probabilite_residuelle * r.impact_residuel AS criticite_residuelle
       FROM risques r WHERE substr(r.origine, 1, length(?)) = ?
       ORDER BY r.statut IN ('Maîtrisé', 'Accepté'), criticite DESC, r.id`
    )
    .all(prefixe, prefixe);
  const actionsDe = db.prepare("SELECT * FROM actions WHERE risque_id = ? ORDER BY statut = 'Terminée', echeance IS NULL, echeance, id");
  for (const r of risques) r.actions = actionsDe.all(r.id);

  res.status(200).json({
    audit,
    referentiel: { code: ref.code, nom: ref.nom, description: ref.description },
    sections: notesParSection(audit.referentiel, audit.reponses),
    ecarts,
    risques,
  });
});

recalerRisquesDAudit();

module.exports = router;
