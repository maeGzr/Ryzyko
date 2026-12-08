// messagerie.js : demandes d'audit et messagerie interne (v2)
// ----------------------------------------------------------------------------
// - Un client clique sur « Demander un audit » : la demande (référentiel, date
//   souhaitée, message) ouvre une conversation (POST /api/demandes).
// - Tous les admins et auditeurs la voient dans « Messages », avec un compteur
//   de messages non lus dans l'en-tête. Ils répondent et changent le statut
//   (En attente, Planifié avec une date, Refusé) ; le client voit tout cela.
// - Depuis une demande, un auditeur peut lancer l'audit : la fenêtre d'audit
//   s'ouvre avec l'entreprise et le référentiel déjà remplis.
// ----------------------------------------------------------------------------

const URL_DEMANDES = '/api/demandes';
const fenetreMessagerie = $('fenetre-messagerie');
const fenetreDemande = $('fenetre-demande');
const CLASSE_STATUT_DEMANDE = { 'En attente': 'attente', Planifié: 'planifie', Refusé: 'refuse' };
const INTERVALLE_NON_LUS_MS = 30000;

let conversations = [];
let statutsDemande = [];
let idConversationOuverte = null;

const estClient = () => utilisateurConnecte?.role === 'client';

// « 2026-12-08 15:33:02 » (UTC, SQLite) -> « 08/12 à 16:33 » (heure locale)
function formaterMoment(texte) {
  const d = new Date(String(texte).replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  const jour = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${jour} à ${heure}`;
}

function pastilleStatut(statut) {
  return creerElement('span', `demande-statut demande-statut--${CLASSE_STATUT_DEMANDE[statut] ?? 'attente'}`, statut);
}

// --- Compteur de non-lus (en-tête) -------------------------------------------------

async function majCompteurNonLus() {
  if (!utilisateurConnecte) return;
  try {
    const { messages } = await appelerAPI(`${URL_DEMANDES}/non-lus`);
    const compteur = $('compteur-non-lus');
    compteur.textContent = messages > 99 ? '99+' : String(messages);
    compteur.hidden = messages === 0;
    $('bouton-messagerie').setAttribute('aria-label', messages ? `Messages, ${messages} non lu${messages > 1 ? 's' : ''}` : 'Messages');
  } catch {
    // le serveur est peut-être arrêté : la pastille de connexion le montre déjà
  }
}

// --- Demande d'audit (client) ---------------------------------------------------------

function ouvrirDemande() {
  $('formulaire-demande').reset();
  $('demande-date').min = aujourdhuiISO();
  $('message-demande').hidden = true;
  fenetreDemande.showModal();
}

async function envoyerDemande(evenement) {
  evenement.preventDefault();
  const champs = evenement.target.elements;
  const erreur = $('message-demande');
  if (!champs.message.value.trim()) {
    erreur.textContent = 'Écrivez un message pour expliquer votre demande.';
    erreur.hidden = false;
    return;
  }
  try {
    const demande = await appelerAPI(URL_DEMANDES, {
      ...OPTIONS_JSON,
      method: 'POST',
      body: JSON.stringify({
        referentiel: champs.referentiel.value,
        date_souhaitee: champs.date_souhaitee.value || null,
        message: champs.message.value,
      }),
    });
    fenetreDemande.close();
    notifier('Demande envoyée aux auditeurs.');
    await ouvrirMessagerie(demande.id);
  } catch (e) {
    erreur.textContent = e.message;
    erreur.hidden = false;
  }
}

// --- Boîte de réception ---------------------------------------------------------------

async function chargerConversations() {
  const donnees = await appelerAPI(URL_DEMANDES);
  conversations = donnees.demandes;
  statutsDemande = donnees.statuts;
  const enAttente = conversations.filter((c) => c.statut === 'En attente').length;
  $('info-messagerie').textContent = estClient()
    ? `Demandes d'audit de ${utilisateurConnecte.entreprise}.`
    : `Demandes d'audit des clients · ${enAttente} en attente.`;
  afficherListeConversations();
}

function afficherListeConversations() {
  const liste = $('liste-conversations');
  if (conversations.length === 0) {
    liste.replaceChildren(
      creerElement('li', 'messagerie__vide', estClient() ? 'Aucune demande pour le moment. Utilisez « Demander un audit ».' : 'Aucune demande de client pour le moment.')
    );
    return;
  }
  liste.replaceChildren(
    ...conversations.map((c) => {
      const bouton = creerElement(
        'button',
        `conversation-resume${c.id === idConversationOuverte ? ' conversation-resume--active' : ''}${c.non_lus ? ' conversation-resume--non-lue' : ''}`,
        creerElement('span', 'conversation-resume__haut', creerElement('strong', '', c.entreprise), pastilleStatut(c.statut)),
        creerElement('span', 'conversation-resume__ref', `Audit ${NOMS_REFERENTIEL[c.referentiel] ?? c.referentiel} · ${formaterMoment(c.date_dernier_message)}`),
        creerElement('span', 'conversation-resume__extrait', c.dernier_message ?? '')
      );
      bouton.type = 'button';
      if (c.non_lus) bouton.append(creerElement('span', 'compteur conversation-resume__compteur', String(c.non_lus)));
      bouton.addEventListener('click', () => ouvrirConversation(c.id));
      return creerElement('li', '', bouton);
    })
  );
}

// --- Une conversation -------------------------------------------------------------------

async function ouvrirConversation(id) {
  let demande;
  try {
    demande = await appelerAPI(`${URL_DEMANDES}/${id}`);
  } catch (e) {
    notifier(e.message, 'erreur');
    return;
  }
  idConversationOuverte = demande.id;
  afficherConversation(demande);
  // La lecture a remis les non-lus à zéro : on rafraîchit la liste et le compteur.
  const resume = conversations.find((c) => c.id === demande.id);
  if (resume) resume.non_lus = 0;
  afficherListeConversations();
  majCompteurNonLus();
}

function afficherConversation(d) {
  const zone = $('conversation');
  const infos = [
    `Audit ${NOMS_REFERENTIEL[d.referentiel] ?? d.referentiel}`,
    d.date_souhaitee && `souhaité le ${formaterDate(d.date_souhaitee)}`,
    d.date_planifiee && `prévu le ${formaterDate(d.date_planifiee)}`,
    d.client_nom && `demandé par ${d.client_nom}`,
  ].filter(Boolean);

  const entete = creerElement(
    'div',
    'conversation__entete',
    creerElement('div', '', creerElement('h3', 'conversation__titre', d.entreprise, ' ', pastilleStatut(d.statut)), creerElement('p', 'conversation__infos', infos.join(' · ')))
  );

  const fil = creerElement(
    'ol',
    'conversation__fil',
    ...d.messages.map((m) => {
      if (m.auteur_role === 'systeme') return creerElement('li', 'bulle bulle--systeme', m.texte, creerElement('span', 'bulle__date', ` · ${formaterMoment(m.date)}`));
      const moi = m.auteur_id === utilisateurConnecte?.id;
      return creerElement(
        'li',
        `bulle${moi ? ' bulle--moi' : ''}${m.auteur_role === 'client' ? ' bulle--client' : ''}`,
        creerElement('span', 'bulle__auteur', `${moi ? 'Vous' : m.auteur_nom} · ${formaterMoment(m.date)}`),
        creerElement('p', 'bulle__texte', m.texte)
      );
    })
  );

  const reponse = creerElement('form', 'conversation__reponse');
  const zoneTexte = creerElement('textarea');
  zoneTexte.name = 'texte';
  zoneTexte.rows = 2;
  zoneTexte.maxLength = 2000;
  zoneTexte.placeholder = 'Votre réponse…';
  zoneTexte.setAttribute('aria-label', 'Votre réponse');
  const envoyer = creerElement('button', 'bouton bouton--primaire', 'Envoyer');
  envoyer.type = 'submit';
  reponse.append(zoneTexte, envoyer);
  reponse.addEventListener('submit', (e) => repondre(e, d.id));
  // Ctrl + Entrée envoie aussi
  zoneTexte.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) reponse.requestSubmit();
  });

  zone.replaceChildren(entete);
  if (!estClient()) zone.append(creerOutilsAuditeur(d));
  zone.append(fil, reponse);
  fil.scrollTop = fil.scrollHeight;
}

// Admins et auditeurs : statut de la demande et lancement de l'audit.
function creerOutilsAuditeur(d) {
  const statut = creerElement('select', 'outils__statut', ...statutsDemande.map((s) => Object.assign(document.createElement('option'), { value: s, textContent: s })));
  statut.value = d.statut;
  statut.setAttribute('aria-label', 'Statut de la demande');
  const date = creerElement('input');
  date.type = 'date';
  date.value = d.date_planifiee ?? d.date_souhaitee ?? '';
  date.setAttribute('aria-label', "Date prévue de l'audit");
  date.hidden = statut.value !== 'Planifié';
  statut.addEventListener('change', () => (date.hidden = statut.value !== 'Planifié'));

  const enregistrer = creerElement('button', 'bouton bouton--petit bouton--secondaire', 'Mettre à jour');
  enregistrer.type = 'button';
  enregistrer.addEventListener('click', async () => {
    try {
      await appelerAPI(`${URL_DEMANDES}/${d.id}/statut`, {
        ...OPTIONS_JSON,
        method: 'PUT',
        body: JSON.stringify({ statut: statut.value, date_planifiee: date.value || null }),
      });
      await chargerConversations();
      await ouvrirConversation(d.id);
    } catch (e) {
      notifier(e.message, 'erreur');
    }
  });

  const realiser = creerElement('button', 'bouton bouton--petit bouton--primaire', "Réaliser l'audit");
  realiser.type = 'button';
  realiser.title = "Ouvrir un nouvel audit pré-rempli pour cette entreprise";
  realiser.hidden = d.statut === 'Refusé';
  realiser.addEventListener('click', () => {
    fenetreMessagerie.close();
    ouvrirAudit(null, { entreprise: d.entreprise, referentiel: d.referentiel });
  });

  return creerElement('div', 'conversation__outils', creerElement('span', 'outils__libelle', 'Statut'), statut, date, enregistrer, realiser);
}

async function repondre(evenement, id) {
  evenement.preventDefault();
  const champ = evenement.target.elements.texte;
  if (!champ.value.trim()) return;
  try {
    await appelerAPI(`${URL_DEMANDES}/${id}/messages`, { ...OPTIONS_JSON, method: 'POST', body: JSON.stringify({ texte: champ.value }) });
    await chargerConversations();
    await ouvrirConversation(id);
  } catch (e) {
    notifier(e.message, 'erreur');
  }
}

async function ouvrirMessagerie(idAOuvrir = null) {
  try {
    await chargerConversations();
  } catch (e) {
    notifier(e.message, 'erreur');
    return;
  }
  if (!fenetreMessagerie.open) fenetreMessagerie.showModal();
  // Ouvre la conversation demandée, sinon la première non lue, sinon la plus récente.
  const cible = idAOuvrir ?? (conversations.find((c) => c.non_lus) ?? conversations[0])?.id;
  if (cible) await ouvrirConversation(cible);
  else $('conversation').replaceChildren(creerElement('p', 'conversation__vide', 'Aucune conversation.'));
}

function demarrerMessagerie() {
  $('bouton-messagerie').addEventListener('click', () => ouvrirMessagerie());
  $('messagerie-fermer').addEventListener('click', () => fenetreMessagerie.close());
  fenetreMessagerie.addEventListener('close', () => (idConversationOuverte = null));
  $('bouton-demander-audit').addEventListener('click', ouvrirDemande);
  $('demande-fermer').addEventListener('click', () => fenetreDemande.close());
  $('demande-annuler').addEventListener('click', () => fenetreDemande.close());
  $('formulaire-demande').addEventListener('submit', envoyerDemande);

  // Le compteur se met à jour dès que l'utilisateur est connu, puis toutes les 30 s.
  document.addEventListener('utilisateur-charge', majCompteurNonLus);
  setInterval(majCompteurNonLus, INTERVALLE_NON_LUS_MS);
}

demarrerMessagerie();
