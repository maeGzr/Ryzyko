// session.js : utilisateur connecté, déconnexion et mot de passe (v2)
// ----------------------------------------------------------------------------
// Chargé avant app.js. La page n'est servie qu'à un utilisateur connecté (le
// serveur renvoie sinon vers connexion.html) ; ce script affiche son nom et son
// rôle dans l'en-tête et ajoute à <body> la classe role-admin, role-auditeur ou
// role-client, dont style.css se sert pour masquer les boutons non autorisés.
// ----------------------------------------------------------------------------

// Partagé avec app.js et audits.js (scripts classiques : même portée globale).
let utilisateurConnecte = null;

const LIBELLES_ROLES = { admin: 'Administrateur', auditeur: 'Auditeur', client: 'Client' };

function allerALaConnexion() {
  const retour = encodeURIComponent(location.pathname + location.search);
  location.href = `/connexion.html?retour=${retour}`;
}

async function chargerUtilisateur() {
  try {
    const reponse = await fetch('/api/moi');
    if (reponse.status === 401) return allerALaConnexion();
    if (!reponse.ok) return;
    utilisateurConnecte = await reponse.json();
  } catch {
    return; // serveur injoignable : app.js l'affiche déjà
  }
  const u = utilisateurConnecte;
  document.body.classList.add(`role-${u.role}`);
  document.getElementById('utilisateur-initiale').textContent = u.nom.charAt(0).toUpperCase();
  document.getElementById('utilisateur-nom').textContent = u.nom;
  // Le nom d'un compte client est celui de son entreprise : la vue est filtrée.
  document.getElementById('utilisateur-role').textContent =
    u.role === 'client' ? 'Client · lecture seule' : LIBELLES_ROLES[u.role] ?? u.role;
  document.getElementById('utilisateur').hidden = false;
  if (u.role === 'client') verrouillerFenetresPourClient();
  // Prévient les autres scripts (messagerie.js : compteur de non-lus).
  document.dispatchEvent(new Event('utilisateur-charge'));
}

// Un client consulte les risques et les audits sans pouvoir les modifier : à
// chaque ouverture de ces fenêtres, tous leurs champs passent en lecture seule.
// (Le serveur refuse de toute façon les modifications : 403.)
function verrouillerFenetresPourClient() {
  for (const id of ['fenetre-formulaire', 'fenetre-audit']) {
    const fenetre = document.getElementById(id);
    if (!fenetre) continue;
    const verrouiller = () => {
      if (!fenetre.open) return;
      for (const champ of fenetre.querySelectorAll('input, select, textarea')) champ.disabled = true;
    };
    // L'attribut « open » change à chaque ouverture ; la grille d'audit est
    // construite juste après, d'où l'observation des ajouts d'éléments aussi.
    new MutationObserver(verrouiller).observe(fenetre, { attributes: true, attributeFilter: ['open'], childList: true, subtree: true });
  }
}

async function seDeconnecter() {
  try {
    await fetch('/api/deconnexion', { method: 'POST' });
  } finally {
    location.href = '/connexion.html';
  }
}

// --- Changement de mot de passe ------------------------------------------------

function ouvrirMotDePasse() {
  const formulaire = document.getElementById('formulaire-mot-de-passe');
  formulaire.reset();
  document.getElementById('message-mot-de-passe').hidden = true;
  document.getElementById('fenetre-mot-de-passe').showModal();
}

async function enregistrerMotDePasse(evenement) {
  evenement.preventDefault();
  const champs = evenement.target.elements;
  const message = document.getElementById('message-mot-de-passe');
  const erreur = (texte) => {
    message.textContent = texte;
    message.hidden = false;
  };

  if (champs.nouveau.value.length < 8) return erreur('Le nouveau mot de passe doit faire au moins 8 caractères.');
  if (champs.nouveau.value !== champs.confirmation.value) return erreur('Les deux nouveaux mots de passe sont différents.');

  try {
    const reponse = await fetch('/api/moi/mot-de-passe', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actuel: champs.actuel.value, nouveau: champs.nouveau.value }),
    });
    if (reponse.status === 401) return allerALaConnexion();
    if (!reponse.ok) {
      const donnees = await reponse.json().catch(() => ({}));
      return erreur(donnees.erreur || `Erreur ${reponse.status}`);
    }
  } catch {
    return erreur('Impossible de joindre le serveur.');
  }
  document.getElementById('fenetre-mot-de-passe').close();
  notifier('Mot de passe modifié.');
}

function demarrerSession() {
  document.getElementById('bouton-deconnexion').addEventListener('click', seDeconnecter);
  document.getElementById('bouton-mot-de-passe').addEventListener('click', ouvrirMotDePasse);
  document.getElementById('bouton-mdp-annuler').addEventListener('click', () => document.getElementById('fenetre-mot-de-passe').close());
  document.getElementById('formulaire-mot-de-passe').addEventListener('submit', enregistrerMotDePasse);
  chargerUtilisateur();
}

demarrerSession();
