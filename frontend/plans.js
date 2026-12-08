// Ryzyko – plans.js (v2 : plan d'action de chaque risque)
// ----------------------------------------------------------------------------
// Chargé après app.js, dont il réutilise les fonctions ($, creerElement,
// appelerAPI, notifier, formaterDate…). La liste des actions s'affiche dans la
// fenêtre « Modifier le risque » ; chaque action est enregistrée tout de suite
// (pas besoin du bouton « Enregistrer les modifications »).
//
// Routes de l'API utilisées :
//   GET    /api/risques/:id/actions
//   POST   /api/risques/:id/actions
//   PUT    /api/actions/:id
//   DELETE /api/actions/:id
// ----------------------------------------------------------------------------

const STATUTS_ACTION = ['À faire', 'En cours', 'Terminée'];
const CLASSE_STATUT_ACTION = { 'À faire': 'a-faire', 'En cours': 'en-cours', 'Terminée': 'terminee' };

const planListe = $('plan-liste');
const planInfo = $('plan-info');
const planAjout = $('plan-ajout');

// Risque dont le plan est affiché (null pour un nouveau risque pas encore enregistré).
let risquePlan = null;
let actionsPlan = [];

// Appelée par ouvrirFormulaire() dans app.js.
async function afficherPlanAction(risque) {
  risquePlan = risque;
  actionsPlan = [];
  planListe.replaceChildren();
  $('plan-avancement').textContent = '';
  $('action-titre').value = '';
  $('action-responsable').value = risque?.proprietaire ?? '';
  $('action-echeance').value = risque?.echeance ?? '';

  planAjout.hidden = !risque;
  if (!risque) {
    planInfo.textContent = "Enregistrez d'abord le risque : vous pourrez ensuite lui ajouter des actions.";
    return;
  }
  planInfo.textContent = 'Chargement…';
  try {
    actionsPlan = await appelerAPI(`/api/risques/${risque.id}/actions`);
    if (risquePlan !== risque) return; // une autre fenêtre a été ouverte entre-temps
    dessinerPlan();
  } catch (erreur) {
    planInfo.textContent = erreur.message;
  }
}

function dessinerPlan() {
  const total = actionsPlan.length;
  const faites = actionsPlan.filter((a) => a.statut === 'Terminée').length;
  $('plan-avancement').textContent = total ? `${faites} / ${total}` : '';

  if (total === 0) {
    planInfo.textContent = 'Aucune action. Ajoutez les étapes qui réduiront ce risque, avec un responsable et une date.';
  } else if (faites === total && !STATUTS_TRAITES.includes(formulaire.elements.statut.value)) {
    planInfo.textContent = 'Toutes les actions sont terminées : vous pouvez passer le risque en « Maîtrisé » et évaluer le risque résiduel.';
  } else {
    planInfo.textContent = '';
  }

  planListe.replaceChildren(...actionsPlan.map(creerLigneAction));
}

function creerLigneAction(action) {
  const statut = creerElement('select', `action__statut action__statut--${CLASSE_STATUT_ACTION[action.statut]}`);
  statut.setAttribute('aria-label', `Statut de l'action « ${action.titre} »`);
  for (const s of STATUTS_ACTION) statut.append(new Option(s, s, false, s === action.statut));
  statut.addEventListener('change', () => modifierAction(action, { statut: statut.value }));

  const details = [];
  if (action.responsable) details.push(action.responsable);
  let retard = false;
  if (action.echeance) {
    retard = action.statut !== 'Terminée' && joursAvant(action.echeance) < 0;
    details.push(`pour le ${formaterDate(action.echeance)}${retard ? ' · en retard' : ''}`);
  }

  const supprimer = creerElement('button', 'bouton-icone bouton-icone--danger', creerIcone(ICONE_SUPPRIMER));
  supprimer.type = 'button';
  supprimer.title = "Supprimer l'action";
  supprimer.setAttribute('aria-label', `Supprimer l'action « ${action.titre} »`);
  supprimer.addEventListener('click', () => supprimerAction(action));

  return creerElement(
    'li',
    `action${action.statut === 'Terminée' ? ' action--terminee' : ''}${retard ? ' action--retard' : ''}`,
    statut,
    creerElement(
      'div',
      'action__texte',
      creerElement('span', 'action__titre', action.titre),
      details.length ? creerElement('span', 'action__details', details.join(' · ')) : '',
    ),
    supprimer,
  );
}

async function ajouterAction() {
  const titre = $('action-titre').value.trim();
  if (!titre) {
    $('action-titre').focus();
    notifier("Écrivez l'intitulé de l'action.", 'erreur');
    return;
  }
  try {
    const action = await appelerAPI(`/api/risques/${risquePlan.id}/actions`, {
      ...OPTIONS_JSON,
      method: 'POST',
      body: JSON.stringify({
        titre,
        responsable: $('action-responsable').value.trim(),
        echeance: $('action-echeance').value || null,
      }),
    });
    actionsPlan.push(action);
    $('action-titre').value = '';
    $('action-titre').focus();
    dessinerPlan();
    rafraichirRegistre();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

async function modifierAction(action, changements) {
  try {
    const modifiee = await appelerAPI(`/api/actions/${action.id}`, {
      ...OPTIONS_JSON,
      method: 'PUT',
      body: JSON.stringify({ ...action, ...changements }),
    });
    actionsPlan = actionsPlan.map((a) => (a.id === modifiee.id ? modifiee : a));
    dessinerPlan();
    rafraichirRegistre();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
    dessinerPlan();
  }
}

async function supprimerAction(action) {
  try {
    await appelerAPI(`/api/actions/${action.id}`, { method: 'DELETE' });
    actionsPlan = actionsPlan.filter((a) => a.id !== action.id);
    dessinerPlan();
    rafraichirRegistre();
  } catch (erreur) {
    notifier(erreur.message, 'erreur');
  }
}

// Met à jour la liste en arrière-plan (colonne « Plan : 1 / 3 ») sans fermer la fenêtre.
function rafraichirRegistre() {
  chargerRisques();
}

function demarrerPlans() {
  $('action-ajouter').addEventListener('click', ajouterAction);
  // Entrée dans un champ d'action ajoute l'action au lieu d'envoyer le formulaire du risque.
  for (const id of ['action-titre', 'action-responsable', 'action-echeance']) {
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        ajouterAction();
      }
    });
  }
}

demarrerPlans();
