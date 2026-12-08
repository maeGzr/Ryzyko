// delais.js : délais de traitement des risques (v2), partagés par server.js et audits.js
// Délai de traitement selon la dangerosité (criticité = probabilité × impact).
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

module.exports = { delaiTraitement, dansNJours };
