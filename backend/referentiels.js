// referentiels.js : grilles de contrôle utilisées par les audits (v2)
// ----------------------------------------------------------------------------
// Chaque référentiel est découpé en sections, chaque section en contrôles.
// L'auditeur donne à chaque contrôle un des 4 statuts de STATUTS_CONTROLE.
//
// NIS2 : directive (UE) 2022/2555, transposée en France par la loi « Résilience ».
//   - article 20 : gouvernance (la direction approuve et se forme) ;
//   - article 21.2 a) à j) : les 10 mesures minimales de gestion des risques ;
//   - article 23 : notification des incidents importants.
// ISO/IEC 27001:2022 : clauses 4 à 10 (le système de management, SMSI) et une
//   sélection de mesures de l'annexe A (93 mesures en 4 thèmes : organisationnel
//   5.x, humain 6.x, physique 7.x, technologique 8.x).
// La grille ISO ne reprend pas les 93 mesures : elle sert à un audit de première
// approche, pas à une certification.
// ----------------------------------------------------------------------------

// Points attribués à chaque statut. « Non applicable » est exclu du calcul.
const STATUTS_CONTROLE = {
  conforme: 1,
  partiel: 0.5,
  non_conforme: 0,
  non_applicable: null,
};

const REFERENTIELS = [
  {
    code: 'NIS2',
    nom: 'Directive NIS2',
    description: 'Directive (UE) 2022/2555, articles 20, 21 et 23',
    sections: [
      {
        titre: 'Gouvernance (article 20)',
        controles: [
          { id: 'NIS2-20.1', reference: 'Art. 20.1', libelle: 'La direction approuve les mesures de cybersécurité et supervise leur mise en œuvre' },
          { id: 'NIS2-20.2', reference: 'Art. 20.2', libelle: 'Les membres de la direction suivent une formation à la cybersécurité' },
        ],
      },
      {
        titre: 'Mesures de gestion des risques (article 21.2)',
        controles: [
          { id: 'NIS2-21a', reference: 'Art. 21.2 a', libelle: "Politiques d'analyse des risques et de sécurité des systèmes d'information" },
          { id: 'NIS2-21b', reference: 'Art. 21.2 b', libelle: 'Gestion des incidents' },
          { id: 'NIS2-21c', reference: 'Art. 21.2 c', libelle: "Continuité d'activité : sauvegardes, reprise après sinistre, gestion de crise" },
          { id: 'NIS2-21d', reference: 'Art. 21.2 d', libelle: "Sécurité de la chaîne d'approvisionnement (fournisseurs et prestataires)" },
          { id: 'NIS2-21e', reference: 'Art. 21.2 e', libelle: 'Sécurité de l’acquisition, du développement et de la maintenance des systèmes, gestion des vulnérabilités' },
          { id: 'NIS2-21f', reference: 'Art. 21.2 f', libelle: "Évaluation de l'efficacité des mesures de cybersécurité" },
          { id: 'NIS2-21g', reference: 'Art. 21.2 g', libelle: "Hygiène informatique de base et formation des salariés à la cybersécurité" },
          { id: 'NIS2-21h', reference: 'Art. 21.2 h', libelle: 'Politique de cryptographie et de chiffrement' },
          { id: 'NIS2-21i', reference: 'Art. 21.2 i', libelle: 'Sécurité des ressources humaines, contrôle d’accès et gestion des actifs' },
          { id: 'NIS2-21j', reference: 'Art. 21.2 j', libelle: 'Authentification multifacteur et communications sécurisées (y compris en cas d’urgence)' },
        ],
      },
      {
        titre: 'Notification des incidents (article 23)',
        controles: [
          { id: 'NIS2-23a', reference: 'Art. 23.4 a', libelle: 'Alerte précoce à l’autorité (ANSSI) sous 24 h après un incident important' },
          { id: 'NIS2-23b', reference: 'Art. 23.4 b', libelle: 'Notification de l’incident sous 72 h avec une première évaluation' },
          { id: 'NIS2-23d', reference: 'Art. 23.4 d', libelle: 'Rapport final sous un mois' },
        ],
      },
    ],
  },
  {
    code: 'ISO27001',
    nom: 'ISO/IEC 27001:2022',
    description: "Système de management de la sécurité de l'information (SMSI) et annexe A",
    sections: [
      {
        titre: 'Système de management (clauses 4 à 10)',
        controles: [
          { id: 'ISO-4', reference: 'Clause 4', libelle: 'Contexte, parties intéressées et périmètre du SMSI définis' },
          { id: 'ISO-5', reference: 'Clause 5', libelle: 'Leadership : politique de sécurité, rôles et responsabilités attribués' },
          { id: 'ISO-6', reference: 'Clause 6', libelle: "Appréciation et traitement des risques, déclaration d'applicabilité (DdA)" },
          { id: 'ISO-7', reference: 'Clause 7', libelle: 'Support : ressources, compétences, sensibilisation, informations documentées' },
          { id: 'ISO-8', reference: 'Clause 8', libelle: 'Fonctionnement : plan de traitement des risques appliqué' },
          { id: 'ISO-9.2', reference: 'Clause 9.2', libelle: 'Audit interne réalisé selon un programme planifié' },
          { id: 'ISO-9.3', reference: 'Clause 9.3', libelle: 'Revue de direction réalisée' },
          { id: 'ISO-10', reference: 'Clause 10', libelle: 'Non-conformités traitées par des actions correctives' },
        ],
      },
      {
        titre: 'Mesures organisationnelles (annexe A.5)',
        controles: [
          { id: 'ISO-A5.1', reference: 'A.5.1', libelle: "Politiques de sécurité de l'information" },
          { id: 'ISO-A5.9', reference: 'A.5.9', libelle: 'Inventaire des informations et des actifs associés' },
          { id: 'ISO-A5.15', reference: 'A.5.15', libelle: "Contrôle d'accès" },
          { id: 'ISO-A5.19', reference: 'A.5.19', libelle: 'Sécurité dans les relations avec les fournisseurs' },
          { id: 'ISO-A5.24', reference: 'A.5.24', libelle: 'Préparation à la gestion des incidents de sécurité' },
          { id: 'ISO-A5.30', reference: 'A.5.30', libelle: "Préparation des TIC pour la continuité d'activité" },
          { id: 'ISO-A5.31', reference: 'A.5.31', libelle: 'Exigences légales, réglementaires et contractuelles identifiées' },
          { id: 'ISO-A5.34', reference: 'A.5.34', libelle: 'Protection des données personnelles (RGPD)' },
        ],
      },
      {
        titre: 'Mesures liées aux personnes (annexe A.6)',
        controles: [
          { id: 'ISO-A6.1', reference: 'A.6.1', libelle: 'Vérification des candidats avant embauche' },
          { id: 'ISO-A6.3', reference: 'A.6.3', libelle: 'Sensibilisation et formation à la sécurité' },
          { id: 'ISO-A6.7', reference: 'A.6.7', libelle: 'Travail à distance encadré' },
        ],
      },
      {
        titre: 'Mesures physiques (annexe A.7)',
        controles: [
          { id: 'ISO-A7.1', reference: 'A.7.1', libelle: 'Périmètres de sécurité physique' },
          { id: 'ISO-A7.4', reference: 'A.7.4', libelle: 'Surveillance de la sécurité physique' },
        ],
      },
      {
        titre: 'Mesures technologiques (annexe A.8)',
        controles: [
          { id: 'ISO-A8.5', reference: 'A.8.5', libelle: 'Authentification sécurisée' },
          { id: 'ISO-A8.7', reference: 'A.8.7', libelle: 'Protection contre les logiciels malveillants' },
          { id: 'ISO-A8.8', reference: 'A.8.8', libelle: 'Gestion des vulnérabilités techniques' },
          { id: 'ISO-A8.13', reference: 'A.8.13', libelle: 'Sauvegarde des informations' },
          { id: 'ISO-A8.15', reference: 'A.8.15', libelle: 'Journalisation' },
          { id: 'ISO-A8.20', reference: 'A.8.20', libelle: 'Sécurité des réseaux' },
          { id: 'ISO-A8.24', reference: 'A.8.24', libelle: 'Utilisation de la cryptographie' },
          { id: 'ISO-A8.25', reference: 'A.8.25', libelle: 'Cycle de développement sécurisé' },
        ],
      },
    ],
  },
];

// Liste à plat des identifiants de contrôles, par code de référentiel.
function controlesDe(code) {
  const ref = REFERENTIELS.find((r) => r.code === code);
  if (!ref) return null;
  return ref.sections.flatMap((s) => s.controles.map((c) => c.id));
}

module.exports = { REFERENTIELS, STATUTS_CONTROLE, controlesDe };
