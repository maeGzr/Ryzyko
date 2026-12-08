// comptes.js : gestion des comptes, réservée aux administrateurs (v2)
// ----------------------------------------------------------------------------
// Fenêtre ouverte par le bouton « Comptes » de l'en-tête. Elle liste les comptes
// et permet d'en créer, de changer le nom, le rôle ou l'entreprise, de
// réinitialiser un mot de passe et de supprimer un compte (API /api/utilisateurs).
// Les mots de passe provisoires renvoyés par l'API ne sont affichés qu'une fois :
// l'admin les transmet à la personne, qui les change à sa première connexion.
// ----------------------------------------------------------------------------

const fenetreComptes = $('fenetre-comptes');
const formulaireCompte = $('formulaire-compte');
const URL_COMPTES = '/api/utilisateurs';
const NOMS_ROLES = { admin: 'Admin', auditeur: 'Auditeur', client: 'Client' };
const ICONE_CLE = 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12l9-9m-3 3 3 3m-6 0 2 2';

let comptes = [];
let idCompteEnModification = null;

async function chargerComptes() {
  const donnees = await appelerAPI(URL_COMPTES);
  comptes = donnees.comptes;
  $('comptes-entreprises').replaceChildren(...donnees.entreprises.map((e) => Object.assign(document.createElement('option'), { value: e })));
  afficherComptes();
}

function afficherComptes() {
  $('comptes-corps').replaceChildren(
    ...comptes.map((c) => {
      const moi = c.id === utilisateurConnecte?.id;
      const modifier = creerElement('button', 'bouton-icone', creerIcone(ICONE_MODIFIER));
      modifier.type = 'button';
      modifier.title = 'Modifier';
      modifier.setAttribute('aria-label', `Modifier le compte de ${c.nom}`);
      modifier.addEventListener('click', () => preparerModification(c));

      const reinitialiser = creerElement('button', 'bouton-icone', creerIcone(ICONE_CLE));
      reinitialiser.type = 'button';
      reinitialiser.title = 'Réinitialiser le mot de passe';
      reinitialiser.setAttribute('aria-label', `Réinitialiser le mot de passe de ${c.nom}`);
      reinitialiser.addEventListener('click', () => reinitialiserMotDePasse(c));

      const supprimer = creerElement('button', 'bouton-icone bouton-icone--danger', creerIcone(ICONE_SUPPRIMER));
      supprimer.type = 'button';
      supprimer.title = moi ? 'Vous ne pouvez pas supprimer votre propre compte' : 'Supprimer';
      supprimer.disabled = moi;
      supprimer.setAttribute('aria-label', `Supprimer le compte de ${c.nom}`);
      supprimer.addEventListener('click', () => supprimerCompte(c));

      const nom = creerElement('td', '', c.nom);
      if (moi) nom.append(creerElement('span', 'comptes__moi', ' (vous)'));
      return creerElement(
        'tr',
        '',
        nom,
        creerElement('td', 'comptes__identifiant', c.identifiant),
        creerElement('td', '', creerElement('span', `role role--${c.role}`, NOMS_ROLES[c.role] ?? c.role)),
        creerElement('td', '', c.entreprise ?? '—'),
        creerElement('td', 'cellule-actions', modifier, reinitialiser, supprimer)
      );
    })
  );
}

// Le champ « Entreprise » ne sert qu'aux comptes clients.
function majChampEntreprise() {
  $('champ-compte-entreprise').hidden = formulaireCompte.elements.role.value !== 'client';
}

function preparerCreation() {
  idCompteEnModification = null;
  formulaireCompte.reset();
  formulaireCompte.elements.identifiant.disabled = false;
  $('champ-compte-mdp').hidden = false;
  $('titre-formulaire-compte').textContent = 'Nouveau compte';
  $('compte-enregistrer').textContent = 'Créer le compte';
  $('compte-annuler').hidden = true;
  $('message-compte').hidden = true;
  majChampEntreprise();
}

function preparerModification(c) {
  idCompteEnModification = c.id;
  const champs = formulaireCompte.elements;
  champs.nom.value = c.nom;
  champs.identifiant.value = c.identifiant;
  champs.identifiant.disabled = true; // l'identifiant ne change pas
  champs.role.value = c.role;
  champs.entreprise.value = c.entreprise ?? '';
  $('champ-compte-mdp').hidden = true; // le mot de passe se réinitialise avec la clé
  $('titre-formulaire-compte').textContent = `Modifier le compte de ${c.nom}`;
  $('compte-enregistrer').textContent = 'Enregistrer';
  $('compte-annuler').hidden = false;
  $('message-compte').hidden = true;
  majChampEntreprise();
  champs.nom.focus();
}

// Affiche les mots de passe provisoires (une seule fois).
function afficherProvisoires(liste, titre) {
  const zone = $('comptes-provisoires');
  if (liste.length === 0) {
    zone.replaceChildren(creerElement('p', '', 'Toutes les entreprises auditées ont déjà un compte client.'));
  } else {
    zone.replaceChildren(
      creerElement('p', 'comptes__provisoires-titre', titre),
      creerElement(
        'ul',
        '',
        ...liste.map((c) => creerElement('li', '', creerElement('strong', '', c.identifiant), ' : ', creerElement('code', '', c.mot_de_passe_provisoire)))
      ),
      creerElement('p', 'comptes__provisoires-aide', "À transmettre à la personne : ce mot de passe ne sera plus affiché. Elle pourra le changer avec l'icône clé de l'en-tête.")
    );
  }
  zone.hidden = false;
}

function erreurCompte(texte) {
  const message = $('message-compte');
  message.textContent = texte;
  message.hidden = false;
}

async function enregistrerCompte(evenement) {
  evenement.preventDefault();
  const champs = formulaireCompte.elements;
  const corps = { nom: champs.nom.value, role: champs.role.value, entreprise: champs.entreprise.value };
  if (!idCompteEnModification) {
    corps.identifiant = champs.identifiant.value;
    corps.mot_de_passe = champs.mot_de_passe.value;
  }
  try {
    const compte = idCompteEnModification
      ? await appelerAPI(`${URL_COMPTES}/${idCompteEnModification}`, { ...OPTIONS_JSON, method: 'PUT', body: JSON.stringify(corps) })
      : await appelerAPI(URL_COMPTES, { ...OPTIONS_JSON, method: 'POST', body: JSON.stringify(corps) });
    if (compte.mot_de_passe_provisoire) afficherProvisoires([compte], 'Compte créé. Mot de passe provisoire :');
    notifier(idCompteEnModification ? 'Compte modifié.' : `Compte « ${compte.identifiant} » créé.`);
    preparerCreation();
    await chargerComptes();
  } catch (erreur) {
    erreurCompte(erreur.message);
  }
}

async function reinitialiserMotDePasse(c) {
  if (!confirmerAction(`Réinitialiser le mot de passe de ${c.nom} ? L'ancien ne fonctionnera plus.`)) return;
  try {
    const compte = await appelerAPI(`${URL_COMPTES}/${c.id}/mot-de-passe`, { method: 'PUT' });
    afficherProvisoires([compte], `Nouveau mot de passe provisoire de ${c.nom} :`);
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

async function supprimerCompte(c) {
  if (!confirmerAction(`Supprimer le compte de ${c.nom} (${c.identifiant}) ? Cette action est définitive.`)) return;
  try {
    await appelerAPI(`${URL_COMPTES}/${c.id}`, { method: 'DELETE' });
    notifier('Compte supprimé.');
    if (idCompteEnModification === c.id) preparerCreation();
    await chargerComptes();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

async function creerClientsManquants() {
  try {
    const crees = await appelerAPI(`${URL_COMPTES}/clients-manquants`, { method: 'POST' });
    afficherProvisoires(crees, `${crees.length} compte(s) client créé(s). Mots de passe provisoires :`);
    await chargerComptes();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

// Confirmation simple du navigateur : ces actions sont rares et réservées aux admins.
function confirmerAction(texte) {
  return window.confirm(texte);
}

async function ouvrirComptes() {
  preparerCreation();
  $('comptes-provisoires').hidden = true;
  try {
    await chargerComptes();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
    return;
  }
  fenetreComptes.showModal();
}

function demarrerComptes() {
  $('bouton-comptes').addEventListener('click', ouvrirComptes);
  $('comptes-fermer').addEventListener('click', () => fenetreComptes.close());
  $('compte-annuler').addEventListener('click', preparerCreation);
  formulaireCompte.elements.role.addEventListener('change', majChampEntreprise);
  formulaireCompte.addEventListener('submit', enregistrerCompte);
  $('comptes-clients').addEventListener('click', creerClientsManquants);
}

demarrerComptes();
