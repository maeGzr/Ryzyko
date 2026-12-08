// evaluations.js : probabilité et impact propres à chaque contrôle (v2)
// ----------------------------------------------------------------------------
// Quand un contrôle d'audit n'est pas conforme, le risque créé est placé dans la
// matrice selon la gravité réelle de l'écart, et non plus toujours en 4 × 4.
//
// Chaque contrôle a une note [probabilité, impact] pour un écart NON CONFORME :
//   - probabilité : à quel point l'absence de la mesure rend un incident probable
//     (1 rare … 5 quasi certain) ;
//   - impact : gravité de l'incident s'il arrive (1 mineur … 5 critique).
// Exemples : pas de sauvegardes 4 × 5, pas de contrôle d'accès 4 × 5, pas de
// gestion des incidents 3 × 5 ; documentation ou communication 2 × 2.
//
// Modulation selon la réponse de l'audit (voir evaluerEcart) :
//   non conforme : la note telle quelle ;
//   partiel      : la mesure existe en partie, l'incident est moins probable
//                  (probabilité − 1, au moins 1) ; l'impact ne change pas ;
//   conforme     : risque résiduel 1 × impact (la mesure est en place, mais
//                  l'incident garderait la même gravité s'il arrivait).
//
// Ces notes sont une proposition de départ, à ajuster par l'équipe.
// ----------------------------------------------------------------------------

const NOTES = {
  // --- NIS2 ---------------------------------------------------------------
  'NIS2-3.4': [2, 3], // non enregistrée auprès de l'ANSSI : sanction possible
  'NIS2-20.1': [3, 4],
  'NIS2-20.1b': [3, 3],
  'NIS2-20.2': [2, 3],
  'NIS2-20.2b': [3, 3],
  'NIS2-21.1': [3, 4],
  'NIS2-21.1b': [2, 4],
  'NIS2-21.2a': [3, 4],
  'NIS2-21.2a2': [2, 3],
  'NIS2-21.2b': [4, 4], // pas de détection : l'attaque passe inaperçue
  'NIS2-21.2b2': [3, 5], // pas de réponse aux incidents
  'NIS2-21.2c': [2, 5], // pas de PCA
  'NIS2-21.2c2': [4, 5], // pas de sauvegardes testées
  'NIS2-21.2c3': [2, 5],
  'NIS2-21.2c4': [2, 4],
  'NIS2-21.2d': [3, 4],
  'NIS2-21.3': [3, 3],
  'NIS2-21.2e': [3, 3],
  'NIS2-21.2e2': [4, 5], // vulnérabilités non corrigées
  'NIS2-21.2f': [2, 2],
  'NIS2-21.2g': [4, 4], // cyberhygiène
  'NIS2-21.2g2': [4, 2], // formation : phishing plus probable
  'NIS2-21.2h': [3, 4],
  'NIS2-21.2i': [3, 3],
  'NIS2-21.2i2': [4, 5], // contrôle d'accès
  'NIS2-21.2i3': [3, 3],
  'NIS2-21.2j': [4, 5], // pas d'authentification multifacteur
  'NIS2-21.2j2': [2, 3],
  'NIS2-21.2j3': [1, 4],
  'NIS2-21.4': [3, 3],
  'NIS2-24': [1, 2],
  'NIS2-23.1': [2, 4], // incident non notifié : sanctions
  'NIS2-23.1b': [2, 3],
  'NIS2-23.2': [2, 3],
  'NIS2-23.4a': [2, 4],
  'NIS2-23.4b': [2, 3],
  'NIS2-23.4c': [1, 2],
  'NIS2-23.4d': [2, 2],
  'NIS2-23.4e': [1, 2],
  'NIS2-32': [2, 3],

  // --- ISO 27001 : clauses 4 à 10 (système de management) -------------------
  'ISO-4.1': [2, 2],
  'ISO-4.2': [2, 2],
  'ISO-4.3': [2, 3],
  'ISO-4.4': [3, 3],
  'ISO-5.1': [3, 4],
  'ISO-5.2': [2, 3],
  'ISO-5.3': [3, 3],
  'ISO-6.1.1': [3, 3],
  'ISO-6.1.2': [3, 4],
  'ISO-6.1.3': [3, 4],
  'ISO-6.2': [2, 2],
  'ISO-6.3': [2, 2],
  'ISO-7.1': [2, 3],
  'ISO-7.2': [3, 3],
  'ISO-7.3': [4, 2],
  'ISO-7.4': [2, 2],
  'ISO-7.5': [2, 2],
  'ISO-8.1': [3, 3],
  'ISO-8.2': [3, 3],
  'ISO-8.3': [3, 4],
  'ISO-9.1': [2, 3],
  'ISO-9.2': [2, 2],
  'ISO-9.3': [2, 2],
  'ISO-10.1': [2, 2],
  'ISO-10.2': [3, 3],

  // --- ISO 27001 annexe A.5 : mesures organisationnelles ---------------------
  'ISO-A5.1': [2, 3],
  'ISO-A5.2': [3, 3],
  'ISO-A5.3': [3, 4], // séparation des tâches : fraude
  'ISO-A5.4': [2, 3],
  'ISO-A5.5': [2, 2],
  'ISO-A5.6': [1, 2],
  'ISO-A5.7': [3, 3],
  'ISO-A5.8': [2, 3],
  'ISO-A5.9': [3, 3],
  'ISO-A5.10': [3, 2],
  'ISO-A5.11': [3, 2],
  'ISO-A5.12': [3, 3],
  'ISO-A5.13': [2, 2],
  'ISO-A5.14': [3, 4],
  'ISO-A5.15': [4, 5], // contrôle d'accès
  'ISO-A5.16': [3, 4],
  'ISO-A5.17': [4, 5], // mots de passe et secrets
  'ISO-A5.18': [4, 4],
  'ISO-A5.19': [3, 4],
  'ISO-A5.20': [2, 3],
  'ISO-A5.21': [3, 4],
  'ISO-A5.22': [2, 3],
  'ISO-A5.23': [3, 4],
  'ISO-A5.24': [3, 5], // gestion des incidents
  'ISO-A5.25': [3, 4],
  'ISO-A5.26': [3, 5],
  'ISO-A5.27': [2, 2],
  'ISO-A5.28': [2, 3],
  'ISO-A5.29': [2, 4],
  'ISO-A5.30': [2, 5], // continuité TIC
  'ISO-A5.31': [3, 4],
  'ISO-A5.32': [2, 2],
  'ISO-A5.33': [2, 3],
  'ISO-A5.34': [3, 5], // données personnelles (RGPD)
  'ISO-A5.35': [2, 2],
  'ISO-A5.36': [3, 3],
  'ISO-A5.37': [3, 2],

  // --- A.6 : personnes ---------------------------------------------------------
  'ISO-A6.1': [2, 3],
  'ISO-A6.2': [2, 2],
  'ISO-A6.3': [4, 3], // sensibilisation : phishing
  'ISO-A6.4': [1, 2],
  'ISO-A6.5': [3, 4], // départs : comptes oubliés
  'ISO-A6.6': [2, 3],
  'ISO-A6.7': [3, 3],
  'ISO-A6.8': [3, 3],

  // --- A.7 : physique ------------------------------------------------------------
  'ISO-A7.1': [2, 4],
  'ISO-A7.2': [3, 4],
  'ISO-A7.3': [2, 3],
  'ISO-A7.4': [2, 3],
  'ISO-A7.5': [2, 5], // incendie, inondation
  'ISO-A7.6': [2, 2],
  'ISO-A7.7': [3, 2],
  'ISO-A7.8': [2, 3],
  'ISO-A7.9': [3, 3],
  'ISO-A7.10': [3, 4],
  'ISO-A7.11': [2, 4],
  'ISO-A7.12': [1, 3],
  'ISO-A7.13': [2, 3],
  'ISO-A7.14': [2, 4],

  // --- A.8 : technologique ----------------------------------------------------------
  'ISO-A8.1': [4, 3],
  'ISO-A8.2': [3, 5], // comptes à privilèges
  'ISO-A8.3': [3, 4],
  'ISO-A8.4': [2, 3],
  'ISO-A8.5': [4, 5], // authentification
  'ISO-A8.6': [2, 3],
  'ISO-A8.7': [4, 5], // logiciels malveillants
  'ISO-A8.8': [4, 5], // vulnérabilités
  'ISO-A8.9': [3, 3],
  'ISO-A8.10': [2, 3],
  'ISO-A8.11': [2, 2],
  'ISO-A8.12': [3, 4],
  'ISO-A8.13': [4, 5], // sauvegardes
  'ISO-A8.14': [2, 4],
  'ISO-A8.15': [3, 3],
  'ISO-A8.16': [3, 4],
  'ISO-A8.17': [1, 2],
  'ISO-A8.18': [2, 4],
  'ISO-A8.19': [3, 3],
  'ISO-A8.20': [3, 5], // réseau
  'ISO-A8.21': [3, 4],
  'ISO-A8.22': [3, 4],
  'ISO-A8.23': [3, 2],
  'ISO-A8.24': [3, 4],
  'ISO-A8.25': [2, 3],
  'ISO-A8.26': [3, 3],
  'ISO-A8.27': [2, 4],
  'ISO-A8.28': [3, 4],
  'ISO-A8.29': [2, 3],
  'ISO-A8.30': [2, 3],
  'ISO-A8.31': [3, 3],
  'ISO-A8.32': [3, 3],
  'ISO-A8.33': [2, 3],
  'ISO-A8.34': [1, 3],
};

// Note par défaut pour un contrôle absent de la table (ne devrait pas arriver).
const NOTE_PAR_DEFAUT = [3, 3];

function noteDe(idControle) {
  return NOTES[idControle] ?? NOTE_PAR_DEFAUT;
}

// Évaluation d'un risque selon la réponse au contrôle :
//   non_conforme / partiel -> { probabilite, impact } ; conforme -> résiduel 1 × impact.
function evaluerEcart(idControle, statut) {
  const [probabilite, impact] = noteDe(idControle);
  if (statut === 'non_conforme') return { probabilite, impact };
  if (statut === 'partiel') return { probabilite: Math.max(1, probabilite - 1), impact };
  if (statut === 'conforme') return { probabilite: 1, impact };
  return null;
}

module.exports = { NOTES, evaluerEcart };
