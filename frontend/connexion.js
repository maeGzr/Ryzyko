// connexion.js : envoie l'identifiant et le mot de passe à POST /api/connexion (v2)
// Si c'est bon, le serveur pose le cookie de session et on revient sur la page
// demandée (paramètre ?retour=), sinon on affiche le message d'erreur.

const formulaire = document.getElementById('formulaire-connexion');
const message = document.getElementById('message-connexion');
const bouton = document.getElementById('bouton-connexion');

// On ne revient que vers une page de ce site (jamais vers une adresse extérieure).
function pageDeRetour() {
  const retour = new URLSearchParams(location.search).get('retour') || '/';
  return retour.startsWith('/') && !retour.startsWith('//') && !retour.startsWith('/connexion') ? retour : '/';
}

function afficherErreur(texte) {
  message.textContent = texte;
  message.hidden = false;
}

formulaire.addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  const identifiant = formulaire.elements.identifiant.value.trim();
  const motDePasse = formulaire.elements.mot_de_passe.value;
  if (!identifiant || !motDePasse) return afficherErreur('Saisissez votre identifiant et votre mot de passe.');

  message.hidden = true;
  bouton.disabled = true;
  bouton.textContent = 'Connexion…';
  try {
    const reponse = await fetch('/api/connexion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiant, mot_de_passe: motDePasse }),
    });
    if (reponse.ok) {
      location.href = pageDeRetour();
      return;
    }
    const donnees = await reponse.json().catch(() => ({}));
    afficherErreur(donnees.erreur || `Erreur ${reponse.status}`);
    formulaire.elements.mot_de_passe.select();
  } catch {
    afficherErreur("Impossible de joindre le serveur. Vérifiez qu'il est démarré (npm start dans le dossier backend).");
  }
  bouton.disabled = false;
  bouton.textContent = 'Se connecter';
});

// Déjà connecté ? Inutile de rester ici.
fetch('/api/moi').then((r) => r.ok && location.replace(pageDeRetour())).catch(() => {});
