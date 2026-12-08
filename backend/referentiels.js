// referentiels.js : grilles de contrôle utilisées par les audits (v2)
// ----------------------------------------------------------------------------
// Chaque référentiel est découpé en sections, chaque section en contrôles.
// L'auditeur donne à chaque contrôle un des 4 statuts de STATUTS_CONTROLE.
//
// Les intitulés sont des reformulations courtes en français, écrites pour
// guider l'audit : ils ne remplacent pas le texte officiel (la norme ISO est
// payante et protégée, la directive NIS2 est publiée au Journal officiel de l'UE).
//
// NIS2 : directive (UE) 2022/2555, transposée en France par la loi « Résilience ».
//   - article 3.4 : enregistrement auprès de l'autorité ;
//   - article 20 : gouvernance ;
//   - article 21 : mesures de gestion des risques (21.1 à 21.4, chaque point
//     de 21.2 a) à j) est détaillé) ;
//   - article 23 : notification des incidents ;
//   - article 24 : certification ; articles 32 et 33 : supervision.
// ISO/IEC 27001:2022 : clauses 4 à 10 (exigences du SMSI) et les 93 mesures de
//   l'annexe A en 4 thèmes : organisationnel (5.1 à 5.37), humain (6.1 à 6.8),
//   physique (7.1 à 7.14) et technologique (8.1 à 8.34).
// ----------------------------------------------------------------------------

// Points attribués à chaque statut. « Non applicable » est exclu du calcul.
const STATUTS_CONTROLE = {
  conforme: 1,
  partiel: 0.5,
  non_conforme: 0,
  non_applicable: null,
};

// Construit une section à partir de lignes [référence, intitulé].
// L'identifiant du contrôle est le préfixe suivi de la référence sans espace.
// categorie : catégorie du risque créé quand un contrôle de la section n'est pas conforme.
function section(titre, prefixe, lignes, categorie = 'Technique') {
  return {
    titre,
    categorie,
    controles: lignes.map(([reference, libelle]) => ({
      id: prefixe + reference.replace(/^(Art\. |Clause )/, '').replace(/\s+/g, ''),
      reference,
      libelle,
    })),
  };
}

const NIS2 = {
  code: 'NIS2',
  nom: 'Directive NIS2',
  description: 'Directive (UE) 2022/2555 : enregistrement, gouvernance, art. 21, notification, supervision',
  sections: [
    section('Enregistrement et gouvernance (art. 3 et 20)', 'NIS2-', [
      ['Art. 3.4', "L'entité s'est enregistrée auprès de l'autorité nationale (ANSSI) et tient ses informations à jour"],
      ['Art. 20.1', 'La direction approuve les mesures de gestion des risques cyber'],
      ['Art. 20.1 b', 'La direction supervise la mise en œuvre de ces mesures et en répond'],
      ['Art. 20.2', 'Les membres de la direction suivent régulièrement une formation à la cybersécurité'],
      ['Art. 20.2 b', 'Une formation comparable est proposée régulièrement aux salariés'],
    ], 'Juridique'),
    section('Principes de gestion des risques (art. 21.1)', 'NIS2-', [
      ['Art. 21.1', "Les mesures techniques, opérationnelles et organisationnelles sont proportionnées aux risques, à la taille de l'entité et à l'état de l'art"],
      ['Art. 21.1 b', 'Approche « tous risques » : les menaces physiques et environnementales sur les systèmes sont prises en compte'],
    ]),
    section('Politiques et incidents (art. 21.2 a et b)', 'NIS2-', [
      ['Art. 21.2 a', "Politique d'analyse des risques des systèmes d'information"],
      ['Art. 21.2 a2', "Politique de sécurité des systèmes d'information approuvée et diffusée"],
      ['Art. 21.2 b', 'Prévention et détection des incidents (surveillance, alertes)'],
      ['Art. 21.2 b2', 'Traitement des incidents : procédure de réponse, rôles et retour d’expérience'],
    ]),
    section("Continuité d'activité (art. 21.2 c)", 'NIS2-', [
      ['Art. 21.2 c', "Plan de continuité d'activité"],
      ['Art. 21.2 c2', 'Gestion des sauvegardes (régulières, testées, protégées)'],
      ['Art. 21.2 c3', 'Plan de reprise après sinistre'],
      ['Art. 21.2 c4', 'Gestion de crise (cellule de crise, exercices)'],
    ]),
    section("Chaîne d'approvisionnement (art. 21.2 d et 21.3)", 'NIS2-', [
      ['Art. 21.2 d', 'Sécurité des relations avec les fournisseurs et prestataires directs (clauses, exigences)'],
      ['Art. 21.3', 'Les vulnérabilités propres à chaque fournisseur et la qualité de ses produits et pratiques sont évaluées'],
    ]),
    section('Systèmes, vulnérabilités et efficacité (art. 21.2 e et f)', 'NIS2-', [
      ['Art. 21.2 e', 'Sécurité lors de l’achat, du développement et de la maintenance des systèmes'],
      ['Art. 21.2 e2', 'Gestion et divulgation des vulnérabilités (veille, correctifs, signalement)'],
      ['Art. 21.2 f', "Politiques et procédures pour évaluer l'efficacité des mesures de cybersécurité (indicateurs, audits)"],
    ]),
    section('Hygiène, formation et cryptographie (art. 21.2 g et h)', 'NIS2-', [
      ['Art. 21.2 g', 'Pratiques de base de cyberhygiène (mises à jour, mots de passe, postes durcis)'],
      ['Art. 21.2 g2', 'Formation des salariés à la cybersécurité'],
      ['Art. 21.2 h', 'Politique d’utilisation de la cryptographie et du chiffrement'],
    ]),
    section('Personnes, accès et authentification (art. 21.2 i et j)', 'NIS2-', [
      ['Art. 21.2 i', 'Sécurité des ressources humaines (arrivées, départs, sensibilisation)'],
      ['Art. 21.2 i2', "Politiques de contrôle d'accès"],
      ['Art. 21.2 i3', 'Gestion des actifs (inventaire du matériel, des logiciels et des données)'],
      ['Art. 21.2 j', 'Authentification multifacteur ou continue'],
      ['Art. 21.2 j2', 'Communications vocales, vidéo et textuelles sécurisées'],
      ['Art. 21.2 j3', "Systèmes de communication d'urgence sécurisés"],
    ]),
    section('Corrections et certification (art. 21.4 et 24)', 'NIS2-', [
      ['Art. 21.4', 'Les manquements constatés sont corrigés sans délai injustifié'],
      ['Art. 24', 'Produits, services ou processus certifiés utilisés quand la réglementation nationale l’exige'],
    ], 'Juridique'),
    section('Notification des incidents (art. 23)', 'NIS2-', [
      ['Art. 23.1', 'Tout incident important est notifié au CSIRT ou à l’autorité (ANSSI)'],
      ['Art. 23.1 b', 'Les destinataires des services sont informés d’un incident important qui peut les affecter'],
      ['Art. 23.2', 'Les destinataires exposés à une cybermenace importante sont informés des mesures à prendre'],
      ['Art. 23.4 a', 'Alerte précoce sous 24 heures (acte malveillant ? impact transfrontière ?)'],
      ['Art. 23.4 b', 'Notification sous 72 heures avec une première évaluation (gravité, impact, indicateurs)'],
      ['Art. 23.4 c', 'Rapport intermédiaire fourni à la demande de l’autorité'],
      ['Art. 23.4 d', 'Rapport final sous un mois (description, cause, mesures, impact transfrontière)'],
      ['Art. 23.4 e', 'Rapport d’avancement si l’incident est encore en cours au bout d’un mois'],
    ], 'Juridique'),
    section('Supervision (art. 32 et 33)', 'NIS2-', [
      ['Art. 32', "L'entité peut présenter les preuves de sa conformité et coopère aux contrôles et audits de l'autorité"],
    ], 'Juridique'),
  ],
};

const ISO27001 = {
  code: 'ISO27001',
  nom: 'ISO/IEC 27001:2022',
  description: 'Exigences du SMSI (clauses 4 à 10) et les 93 mesures de l’annexe A',
  sections: [
    section('Clause 4 : contexte de l’organisation', 'ISO-', [
      ['Clause 4.1', 'Enjeux internes et externes identifiés'],
      ['Clause 4.2', 'Parties intéressées et leurs exigences identifiées'],
      ['Clause 4.3', 'Périmètre du SMSI défini et documenté'],
      ['Clause 4.4', 'SMSI établi, mis en œuvre, tenu à jour et amélioré'],
    ], 'Juridique'),
    section('Clause 5 : leadership', 'ISO-', [
      ['Clause 5.1', 'Engagement de la direction (ressources, intégration aux processus)'],
      ['Clause 5.2', 'Politique de sécurité de l’information établie et communiquée'],
      ['Clause 5.3', 'Rôles, responsabilités et autorités attribués et communiqués'],
    ], 'Juridique'),
    section('Clause 6 : planification', 'ISO-', [
      ['Clause 6.1.1', 'Risques et opportunités du SMSI pris en compte'],
      ['Clause 6.1.2', 'Méthode d’appréciation des risques définie et appliquée (critères, propriétaires)'],
      ['Clause 6.1.3', 'Plan de traitement des risques et déclaration d’applicabilité (DdA)'],
      ['Clause 6.2', 'Objectifs de sécurité mesurables et plans pour les atteindre'],
      ['Clause 6.3', 'Modifications du SMSI planifiées'],
    ], 'Juridique'),
    section('Clause 7 : support', 'ISO-', [
      ['Clause 7.1', 'Ressources nécessaires au SMSI fournies'],
      ['Clause 7.2', 'Compétences requises définies et vérifiées'],
      ['Clause 7.3', 'Personnel sensibilisé à la politique et à son rôle'],
      ['Clause 7.4', 'Communication interne et externe organisée'],
      ['Clause 7.5', 'Informations documentées créées, mises à jour et maîtrisées'],
    ], 'Juridique'),
    section('Clause 8 : fonctionnement', 'ISO-', [
      ['Clause 8.1', 'Processus planifiés et maîtrisés, y compris ceux externalisés'],
      ['Clause 8.2', 'Appréciation des risques réalisée à intervalles planifiés'],
      ['Clause 8.3', 'Plan de traitement des risques mis en œuvre'],
    ], 'Juridique'),
    section('Clause 9 : évaluation des performances', 'ISO-', [
      ['Clause 9.1', 'Surveillance, mesure, analyse et évaluation de la performance'],
      ['Clause 9.2', 'Programme d’audit interne réalisé'],
      ['Clause 9.3', 'Revue de direction réalisée et tracée'],
    ], 'Juridique'),
    section('Clause 10 : amélioration', 'ISO-', [
      ['Clause 10.1', 'Amélioration continue du SMSI'],
      ['Clause 10.2', 'Non-conformités traitées par des actions correctives'],
    ], 'Juridique'),
    section('Annexe A.5 : mesures organisationnelles (37)', 'ISO-A', [
      ['5.1', 'Politiques de sécurité de l’information'],
      ['5.2', 'Rôles et responsabilités en sécurité'],
      ['5.3', 'Séparation des tâches'],
      ['5.4', 'Responsabilités de la direction'],
      ['5.5', 'Relations avec les autorités'],
      ['5.6', 'Relations avec des groupes d’intérêt spécialisés'],
      ['5.7', 'Renseignement sur les menaces'],
      ['5.8', 'Sécurité dans la gestion de projet'],
      ['5.9', 'Inventaire des informations et des actifs associés'],
      ['5.10', 'Utilisation correcte des informations et des actifs'],
      ['5.11', 'Restitution des actifs'],
      ['5.12', 'Classification des informations'],
      ['5.13', 'Marquage des informations'],
      ['5.14', 'Transfert des informations'],
      ['5.15', 'Contrôle d’accès'],
      ['5.16', 'Gestion des identités'],
      ['5.17', 'Informations d’authentification (mots de passe, secrets)'],
      ['5.18', 'Droits d’accès (attribution, revue, retrait)'],
      ['5.19', 'Sécurité dans les relations avec les fournisseurs'],
      ['5.20', 'Sécurité dans les contrats fournisseurs'],
      ['5.21', 'Sécurité de la chaîne d’approvisionnement TIC'],
      ['5.22', 'Surveillance et revue des services fournisseurs'],
      ['5.23', 'Sécurité de l’utilisation des services cloud'],
      ['5.24', 'Préparation de la gestion des incidents'],
      ['5.25', 'Évaluation des événements de sécurité'],
      ['5.26', 'Réponse aux incidents de sécurité'],
      ['5.27', 'Retour d’expérience sur les incidents'],
      ['5.28', 'Collecte de preuves'],
      ['5.29', 'Sécurité pendant une perturbation'],
      ['5.30', 'Préparation des TIC à la continuité d’activité'],
      ['5.31', 'Exigences légales, réglementaires et contractuelles'],
      ['5.32', 'Droits de propriété intellectuelle'],
      ['5.33', 'Protection des enregistrements'],
      ['5.34', 'Vie privée et protection des données personnelles'],
      ['5.35', 'Revue indépendante de la sécurité'],
      ['5.36', 'Respect des politiques et règles de sécurité'],
      ['5.37', 'Procédures d’exploitation documentées'],
    ], 'Juridique'),
    section('Annexe A.6 : mesures liées aux personnes (8)', 'ISO-A', [
      ['6.1', 'Vérification des candidats'],
      ['6.2', 'Conditions d’embauche (clauses de sécurité)'],
      ['6.3', 'Sensibilisation, éducation et formation à la sécurité'],
      ['6.4', 'Processus disciplinaire'],
      ['6.5', 'Responsabilités après un départ ou un changement de poste'],
      ['6.6', 'Engagements de confidentialité'],
      ['6.7', 'Travail à distance'],
      ['6.8', 'Signalement des événements de sécurité'],
    ], 'Humain'),
    section('Annexe A.7 : mesures physiques (14)', 'ISO-A', [
      ['7.1', 'Périmètres de sécurité physique'],
      ['7.2', 'Contrôle des entrées physiques'],
      ['7.3', 'Sécurisation des bureaux, salles et installations'],
      ['7.4', 'Surveillance de la sécurité physique'],
      ['7.5', 'Protection contre les menaces physiques et environnementales'],
      ['7.6', 'Travail dans les zones sécurisées'],
      ['7.7', 'Bureau propre et écran verrouillé'],
      ['7.8', 'Emplacement et protection du matériel'],
      ['7.9', 'Sécurité des actifs hors des locaux'],
      ['7.10', 'Supports de stockage'],
      ['7.11', 'Services généraux (électricité, climatisation…)'],
      ['7.12', 'Sécurité du câblage'],
      ['7.13', 'Maintenance du matériel'],
      ['7.14', 'Mise au rebut ou réutilisation sécurisée du matériel'],
    ]),
    section('Annexe A.8 : mesures technologiques (34)', 'ISO-A', [
      ['8.1', 'Terminaux des utilisateurs'],
      ['8.2', 'Droits d’accès privilégiés'],
      ['8.3', 'Restriction de l’accès aux informations'],
      ['8.4', 'Accès au code source'],
      ['8.5', 'Authentification sécurisée'],
      ['8.6', 'Gestion des capacités'],
      ['8.7', 'Protection contre les logiciels malveillants'],
      ['8.8', 'Gestion des vulnérabilités techniques'],
      ['8.9', 'Gestion des configurations'],
      ['8.10', 'Suppression des informations'],
      ['8.11', 'Masquage des données'],
      ['8.12', 'Prévention des fuites de données'],
      ['8.13', 'Sauvegarde des informations'],
      ['8.14', 'Redondance des moyens de traitement'],
      ['8.15', 'Journalisation'],
      ['8.16', 'Surveillance des activités'],
      ['8.17', 'Synchronisation des horloges'],
      ['8.18', 'Utilitaires à privilèges'],
      ['8.19', 'Installation de logiciels sur les systèmes en production'],
      ['8.20', 'Sécurité des réseaux'],
      ['8.21', 'Sécurité des services réseau'],
      ['8.22', 'Cloisonnement des réseaux'],
      ['8.23', 'Filtrage web'],
      ['8.24', 'Utilisation de la cryptographie'],
      ['8.25', 'Cycle de développement sécurisé'],
      ['8.26', 'Exigences de sécurité des applications'],
      ['8.27', 'Architecture et ingénierie des systèmes sécurisées'],
      ['8.28', 'Codage sécurisé'],
      ['8.29', 'Tests de sécurité en développement et en recette'],
      ['8.30', 'Développement externalisé'],
      ['8.31', 'Séparation des environnements de développement, de test et de production'],
      ['8.32', 'Gestion des changements'],
      ['8.33', 'Données de test'],
      ['8.34', 'Protection des systèmes pendant les tests d’audit'],
    ]),
  ],
};

// Les références de l'annexe A sont affichées « A.5.1 » (l'identifiant reste ISO-A5.1).
for (const s of ISO27001.sections) {
  for (const c of s.controles) if (/^\d/.test(c.reference)) c.reference = 'A.' + c.reference;
}

const REFERENTIELS = [NIS2, ISO27001];

// Identifiants de la première grille (décembre 2026) qui ont changé de nom :
// les réponses des anciens audits sont reprises sous le nouvel identifiant.
const ANCIENS_IDS = {
  'NIS2-21a': 'NIS2-21.2a',
  'NIS2-21b': 'NIS2-21.2b',
  'NIS2-21c': 'NIS2-21.2c',
  'NIS2-21d': 'NIS2-21.2d',
  'NIS2-21e': 'NIS2-21.2e',
  'NIS2-21f': 'NIS2-21.2f',
  'NIS2-21g': 'NIS2-21.2g',
  'NIS2-21h': 'NIS2-21.2h',
  'NIS2-21i': 'NIS2-21.2i',
  'NIS2-21j': 'NIS2-21.2j',
  'NIS2-23a': 'NIS2-23.4a',
  'NIS2-23b': 'NIS2-23.4b',
  'NIS2-23d': 'NIS2-23.4d',
};

// Renomme les anciens identifiants d'un objet de réponses.
function migrerReponses(reponses) {
  const resultat = {};
  for (const [id, statut] of Object.entries(reponses)) resultat[ANCIENS_IDS[id] ?? id] = statut;
  return resultat;
}

// Contrôle (avec la catégorie de sa section) à partir de son identifiant.
function trouverControle(code, id) {
  const ref = REFERENTIELS.find((r) => r.code === code);
  for (const s of ref?.sections ?? []) {
    const c = s.controles.find((x) => x.id === id);
    if (c) return { ...c, categorie: s.categorie, section: s.titre };
  }
  return null;
}

// Liste à plat des identifiants de contrôles, par code de référentiel.
function controlesDe(code) {
  const ref = REFERENTIELS.find((r) => r.code === code);
  if (!ref) return null;
  return ref.sections.flatMap((s) => s.controles.map((c) => c.id));
}

module.exports = { REFERENTIELS, STATUTS_CONTROLE, controlesDe, migrerReponses, trouverControle };
