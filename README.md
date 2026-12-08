<p align="center">
  <img src="assets/logo.png" alt="Logo Ryzyko" width="220">
</p>
<p align="center"><sub>Logo généré avec Gemini (Google).</sub></p>

# Ryzyko

**Ryzyko** (« risque » en polonais) est une application web de **gestion des risques pour les entreprises**.
Elle permet de tenir un **registre des risques** : créer, consulter, modifier et supprimer des risques, chacun évalué par sa **probabilité** et son **impact**. L'application calcule automatiquement la **criticité** (probabilité × impact) et l'affiche avec un code couleur.

Projet réalisé à 3 en 4 heures dans le cadre du module **Méthodologie DevOps**.

| Criticité | Couleur | Signification |
|---|---|---|
| 1 à 6 | 🟢 Vert | Risque faible |
| 7 à 14 | 🟠 Orange | Risque moyen |
| 15 à 25 | 🔴 Rouge | Risque élevé |

![Liste des risques](assets/capture-liste.png)

---

## 1. Prérequis

- [Node.js](https://nodejs.org/) **version 18 ou plus** (vérifier avec `node -v`)
- npm (installé avec Node.js)
- Git

Aucune base de données à installer : SQLite est embarqué via la librairie `better-sqlite3`.

## 2. Installation et lancement

```bash
git clone https://github.com/maeGzr/Ryzyko.git
cd Ryzyko/backend
cp .env.example .env
npm install
npm start
```

Ouvrir ensuite **http://localhost:3000** dans un navigateur, puis se connecter avec un des comptes de démonstration (voir [section 13](#13-version-2--connexion-rôles-et-comptes)) : par exemple `mae` / `123456`.

- Le fichier de base `backend/ryzyko.db` est créé automatiquement au premier démarrage.
- Les données sont conservées après un arrêt (`Ctrl + C`) et une relance du serveur.
- Testé le 7 décembre 2026 sur un clone frais avec Node.js 22 : les commandes ci-dessus suffisent, et les risques créés sont toujours là après un redémarrage du serveur.
- Pour repartir d'une base vide : arrêter le serveur, supprimer `backend/ryzyko.db`, relancer.

> Sous Windows (PowerShell), remplacer `cp .env.example .env` par `copy .env.example .env`.

## 3. Architecture

```
ryzyko/
├── assets/      logo.png, captures d'écran (liste, formulaire, audits)
├── backend/     server.js, db.js, auth.js, messagerie.js, audits.js, evaluations.js, actions.js, referentiels.js, delais.js, package.json, .env.example
│                uploads/ (pièces jointes des audits, créé au besoin, ignoré par Git)
├── frontend/    index.html, style.css, session.js, app.js, audits.js, plans.js, tableau-de-bord.js, comptes.js, messagerie.js,
│                connexion.html, connexion.js, rapport.html, rapport.css, rapport.js
├── .gitignore   node_modules/, .env, *.db, backend/uploads/
└── README.md
```

| Dossier | Rôle |
|---|---|
| `backend/` | Serveur **Node.js + Express**. `db.js` ouvre la base SQLite et crée la table au démarrage ; `server.js` expose l'API REST et sert le frontend. |
| `frontend/` | Interface en **HTML, CSS et JavaScript vanilla** (sans framework). `app.js` appelle l'API avec `fetch`. |
| `assets/` | Logo et captures d'écran utilisés dans ce README. |

### Table `risques`

| Champ | Type | Règle |
|---|---|---|
| `id` | INTEGER | Clé primaire auto-incrémentée |
| `titre` | TEXT | Obligatoire |
| `description` | TEXT | Facultatif |
| `categorie` | TEXT | Technique, Humain, Juridique ou Financier |
| `probabilite` | INTEGER | De 1 à 5 |
| `impact` | INTEGER | De 1 à 5 |
| `criticite` | calculé | `probabilite × impact` (1 à 25) |
| `proprietaire` | TEXT | Facultatif |
| `statut` | TEXT | Identifié, En traitement, Maîtrisé ou Accepté |
| `mesure` | TEXT | Facultatif (mesure de traitement) |
| `echeance` | TEXT | Échéance de traitement (AAAA-MM-JJ), calculée selon la criticité si elle n'est pas fournie (v2) |
| `audit_id`, `origine` | INTEGER, TEXT | Remplis quand le risque vient d'un écart d'audit (v2, voir section 8) |
| `probabilite_residuelle`, `impact_residuel` | INTEGER | Risque résiduel après traitement, de 1 à 5, facultatif (v2, voir section 9) |
| `date_creation` | TEXT | Automatique |

### Communication front ↔ API

Un **seul serveur** Express (port 3000) sert à la fois les fichiers du dossier `frontend/` et l'API `/api/risques`. Le navigateur et l'API sont donc sur la même origine : **pas besoin de CORS**.

```
Navigateur (frontend/app.js)  --fetch JSON-->  Express (backend/server.js)  --SQL-->  SQLite (ryzyko.db)
```

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/api/risques` | 200 + tableau JSON |
| GET | `/api/risques/:id` | 200, ou 404 si introuvable |
| POST | `/api/risques` | 201 + risque créé, ou 400 si données invalides |
| PUT | `/api/risques/:id` | 200, 400 ou 404 |
| DELETE | `/api/risques/:id` | 204, ou 404 si introuvable |

Exemple de test de l'API en ligne de commande :

```bash
curl -X POST http://localhost:3000/api/risques \
  -H "Content-Type: application/json" \
  -d '{"titre":"Panne serveur","probabilite":3,"impact":4}'
```

![Formulaire d'ajout](assets/capture-formulaire.png)

## 4. Organisation GitHub

| Membre | Rôle | Branche | Fichiers |
|---|---|---|---|
| A – Andrea (@AL68poulain) | Back & Data | `back` | `backend/` |
| B – Robinson (@Robinson69430) | Front | `front` | `frontend/` |
| C – Maé | Doc, Qualité & DevOps | `doc` | `README.md`, `assets/`, `.gitignore` |

Règles suivies :

- **Aucun commit direct sur `main`** : chaque branche est fusionnée par une **Pull Request** relue par un autre membre.
- Chaque membre ne modifie que les fichiers de son périmètre, ce qui évite les conflits.
- Les tâches sont suivies dans les **Issues** GitHub, chacune assignée à un membre.
- Messages de commit clairs, en français.
- Le fichier `.env` n'est jamais publié, seul `.env.example` l'est.

### Pull Requests principales

| PR | Branche | Auteur | Contenu |
|---|---|---|---|
| [#1](https://github.com/maeGzr/Ryzyko/pull/1) | `doc` | Maé | Premier jet du README et logo |
| [#12](https://github.com/maeGzr/Ryzyko/pull/12) | `doc` | Maé | Membres de l'équipe et retour sur Claude |
| [#15](https://github.com/maeGzr/Ryzyko/pull/15) | `back` | Andrea | Base SQLite et API CRUD |
| [#16](https://github.com/maeGzr/Ryzyko/pull/16) | `back` | Maé | Déplacement du back dans `backend/` (relecture : Andrea) |
| [#17](https://github.com/maeGzr/Ryzyko/pull/17) | `doc` | Maé | Logo final |
| [#18](https://github.com/maeGzr/Ryzyko/pull/18) | `front` | Robinson | Interface : liste, matrice, formulaire |

### Issues

Les tâches ont été découpées en [10 Issues](https://github.com/maeGzr/Ryzyko/issues?q=is%3Aissue) (#2 à #11), avec un label par branche (`back`, `front`, `doc`) et un membre assigné à chacune. Chaque Issue est fermée par la PR qui la termine (`Closes #N`).

| Issues | Membre | Sujet |
|---|---|---|
| #2 à #5 | Andrea | Base SQLite, API CRUD, validation, `package.json` et `.env.example` |
| #6, #7 | Robinson | Liste avec badge de criticité, formulaire créer / modifier / supprimer |
| #8 à #11 | Maé | Logo, README, test final, captures |

## 5. Retour sur l'utilisation de Claude

### Membre C – Maé (Doc, Qualité & DevOps)

**Usage** : j'ai donné à Claude le fichier de contexte du projet (stack, arborescence, contrat d'API, rôles), puis je lui ai dit que j'étais le membre C pour qu'il ne travaille que sur mes fichiers. Il m'a proposé un plan pour ma partie et je lui ai demandé de me montrer chaque livrable avant de le pousser. Il a rédigé le premier jet de ce README, dessiné le logo, créé les 10 Issues (#2 à #11) avec leurs labels et assignations, et préparé une check-list de relecture des PR. Je l'ai aussi utilisé pour comprendre certaines consignes et pour vérifier le back fusionné (il a lancé l'API et testé chaque route avec `curl`). Le logo final, lui, a été généré avec Gemini.

**Deux prompts utiles** :

1. « Tu peux cocher ce qu'on a déjà fait et puis me dire ce qu'il reste à faire » : Claude a comparé l'état du dépôt (branches, PR, Issues) avec le cahier des charges et m'a donné une liste claire et ordonnée des tâches restantes.
2. « Ça sert à quoi les captures ? » : il m'a expliqué que les captures montrent l'application au formateur directement sur GitHub, sans la lancer, et servent de preuve qu'elle fonctionnait au rendu.

**Erreur de Claude corrigée** : pour préparer les premiers commits, Claude a configuré Git avec une adresse e-mail inventée (`noreply@users.noreply.github.com`), qui ne correspond à aucun compte. Les commits n'auraient pas été rattachés à mon profil GitHub, ce qui fausse le « qui a fait quoi ». Avant de pousser, on a refait les commits avec mon adresse GitHub noreply (`maeGzr@users.noreply.github.com`). Leçon : toujours vérifier l'auteur des commits avec `git log --format='%an <%ae>'`.

### Membre A – Andrea (Back & Data)

**Usage** : j'ai donné à Claude le modèle de données et le contrat d'API du cahier des charges, en précisant que j'étais le membre A. Il a écrit `db.js` et `server.js` étape par étape, et je lui ai demandé d'expliquer chaque partie avant de l'intégrer : les requêtes préparées de `better-sqlite3` (qui protègent des injections SQL), les contraintes `CHECK` de la table et le choix des codes HTTP (200, 201, 204, 400, 404). J'ai testé chaque route avec `curl` avant d'ouvrir la PR.

**Deux prompts utiles** :

1. « Écris db.js avec better-sqlite3 : fichier ryzyko.db (pas :memory:), table risques créée avec CREATE TABLE IF NOT EXISTS, et des contraintes pour la catégorie, le statut et les notes de 1 à 5. » : la table est recréée automatiquement au premier lancement, ce qui est indispensable puisque `*.db` est ignoré par Git.
2. « Faut-il stocker la criticité dans la table ? » : Claude a conseillé de la calculer à chaque lecture (`probabilite * impact AS criticite`). Ainsi elle ne peut jamais être fausse après une modification de la probabilité ou de l'impact.

**Erreur de Claude corrigée** : les fichiers du back ont d'abord été placés à la racine du dépôt, avec un fichier `env.example` sans point, alors que l'arborescence impose `backend/.env.example`. Le `cd backend` du README ne fonctionnait donc pas et `server.js` cherchait le front au mauvais endroit. On a tout déplacé avec `git mv` dans la PR #16. Leçon : comparer l'arborescence produite avec celle du cahier des charges avant chaque PR.

### Membre B – Robinson (Front)

**Usage** : Claude a servi à construire l'interface en HTML, CSS et JavaScript vanilla, sans framework : tableau des risques, badges de criticité, formulaire dans une fenêtre `<dialog>`, matrice probabilité × impact, et appels à l'API avec `fetch`. Dans un second temps, je lui ai demandé d'améliorer l'ergonomie : indicateurs cliquables, liste « À traiter en priorité », tri en cliquant sur les colonnes, notes de 1 à 5 sous forme de boutons, export CSV et affichage en cartes sur téléphone. Tout le texte venant de la base est inséré avec `textContent`, jamais `innerHTML`, pour éviter les injections de script.

**Deux prompts utiles** :

1. « Fais un tableau des risques avec un badge de criticité : vert de 1 à 6, orange de 7 à 14, rouge de 15 à 25, et montre le calcul probabilité × impact en direct pendant la saisie. » : ce prompt a donné le badge réutilisé partout (tableau, priorités, formulaire) et la mini-matrice qui s'allume dans le formulaire.
2. « Vérifie mon front avec le vrai backend : crée, modifie et supprime un risque, et provoque une erreur 400. » : en testant contre le serveur Express réel plutôt qu'avec des données inventées, Claude a trouvé les deux problèmes ci-dessous.

**Erreurs de Claude corrigées** :

- Le front a d'abord été déposé à la racine du dépôt (`index.html`, `style.css`, `app.js`) alors qu'Express sert seulement le dossier `frontend/`. Résultat : `http://localhost:3000` affichait « Cannot GET / ». Les trois fichiers ont été déplacés dans `frontend/` avec `git mv`.
- Pour afficher les erreurs de l'API, Claude lisait les clés `error` ou `message` de la réponse, alors que notre backend renvoie `{ "erreur": "…" }`. Le message précis (« Le titre est obligatoire. ») était donc remplacé par un message générique. On a ajouté la clé `erreur`. Leçon : relire le code du back au lieu de supposer le format des réponses.

---

## 6. Version 2 : audits de conformité NIS2 et ISO 27001

Le bouton **Audit** (en haut à droite) permet d'auditer une entreprise selon l'un des deux référentiels :

| Référentiel | Ce que contient la grille |
|---|---|
| **NIS2** (directive (UE) 2022/2555) | Enregistrement (art. 3.4), gouvernance (art. 20), principes de l'art. 21.1, chaque point de l'art. 21.2 a à j détaillé, art. 21.3 et 21.4, certification (art. 24), notification des incidents (art. 23.1, 23.2, 23.4 a à e), supervision (art. 32 et 33) : **40 contrôles** en 11 sections |
| **ISO/IEC 27001:2022** | Clauses 4.1 à 10.2 du système de management (SMSI, 25 exigences) et **les 93 mesures de l'annexe A** : organisationnelles (5.1 à 5.37), humaines (6.1 à 6.8), physiques (7.1 à 7.14), technologiques (8.1 à 8.34) : **118 contrôles** en 11 sections |

Les intitulés sont des reformulations courtes en français pour guider l'audit : ils ne remplacent pas le texte officiel de la norme ou de la directive.

Pour rester lisible, chaque section est **repliable** et affiche son avancement et sa note (ex. « 8 / 8 · 100 % »). On peut masquer les contrôles déjà évalués et donner la même réponse à toute une section (ex. N/A pour les mesures physiques d'une entreprise sans locaux).

- **Daté** : chaque audit a une date (jamais dans le futur).
- **Noté** : chaque contrôle est *conforme* (1 point), *partiel* (0,5), *non conforme* (0) ou *non applicable* (pas compté). Note = points ÷ contrôles applicables × 100. Conforme dès 80 %, partiellement conforme de 50 à 79 %, non conforme en dessous.
- **Rappel tous les 6 mois** : le prochain audit est prévu 6 mois après le dernier, pour chaque entreprise et chaque référentiel. Un bandeau en haut de page signale les audits en retard et ceux à faire dans les 30 jours ; le bouton « Auditer » ouvre un nouvel audit pré-rempli avec les réponses du précédent.
- **Frise chronologique** : un rail par entreprise et par référentiel, avec la note de chaque audit, l'évolution depuis le précédent et la prochaine échéance.

![Audits de conformité](assets/capture-audits.png)

![Grille d'audit](assets/capture-audit-formulaire.png)

### Table `audits`

| Champ | Type | Règle |
|---|---|---|
| `id` | INTEGER | Clé primaire auto-incrémentée |
| `entreprise` | TEXT | Obligatoire |
| `referentiel` | TEXT | `NIS2` ou `ISO27001` |
| `date_audit` | TEXT | AAAA-MM-JJ, obligatoire |
| `auditeur` | TEXT | Facultatif |
| `reponses` | TEXT | JSON `{ "id du contrôle": "conforme" \| "partiel" \| "non_conforme" \| "non_applicable" }`, tous les contrôles obligatoires |
| `score` | INTEGER | Calculé par le serveur (0 à 100) |
| `observations` | TEXT | Facultatif |
| `date_creation` | TEXT | Automatique |

L'API renvoie aussi des champs calculés : `niveau`, `prochain_audit` (date + 6 mois), `jours_restants` et `rappel` (`a_jour`, `bientot`, `depasse` ou `remplace` quand un audit plus récent existe).

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/api/referentiels` | 200 + grilles de contrôles |
| GET | `/api/audits` | 200 + tableau JSON (sans le détail des réponses) |
| GET | `/api/audits/:id` | 200 avec les réponses, ou 404 |
| POST | `/api/audits` | 201 + audit créé, ou 400 |
| PUT | `/api/audits/:id` | 200, 400 ou 404 |
| DELETE | `/api/audits/:id` | 204 ou 404 |

---

## 7. Version 2 : échéances de traitement selon la dangerosité

Chaque risque reçoit une **échéance de traitement** qui dépend de sa criticité :

| Criticité | Délai conseillé |
|---|---|
| 🔴 Élevée (15 à 25) | 30 jours |
| 🟠 Moyenne (7 à 14) | 90 jours |
| 🟢 Faible (1 à 6) | 180 jours |

- Dans le formulaire, l'échéance est **proposée automatiquement** dès que la probabilité et l'impact sont choisis, et suit la criticité tant qu'on ne la change pas à la main. Elle reste **modifiable** ; un bouton « Appliquer le délai conseillé » permet de revenir au délai par défaut.
- Si l'API reçoit un risque sans `echeance`, le serveur la calcule (date du jour + délai). Les risques créés avant la v2 reçoivent au démarrage une échéance égale à leur date de création + délai.
- Un **bandeau** en haut de page signale les risques en retard et ceux dont l'échéance tombe dans les 7 jours. La liste a une colonne **Échéance** (triable), un filtre « Échéance dépassée », et l'échéance apparaît aussi dans « À traiter en priorité » et dans l'export CSV.
- Un risque **Maîtrisé** ou **Accepté** n'a plus d'échéance à surveiller : sa date est barrée et il ne déclenche aucune alerte.

![Alertes d'échéance](assets/capture-echeances.png)

![Liste triée par échéance](assets/capture-echeances-liste.png)

---

## 8. Version 2 : les écarts d'audit deviennent des risques

Quand un audit est enregistré, chaque contrôle **non conforme** ou **partiel** devient un risque du registre, et apparaît donc dans la **matrice**. Chaque contrôle a sa propre note **probabilité × impact** (fichier `backend/evaluations.js`), selon la gravité réelle de l'écart : une absence de sauvegardes, de contrôle d'accès ou d'authentification multifacteur vaut 4 × 5 ; une gestion des incidents absente 3 × 5 ; une documentation ou une communication incomplète 2 × 2. La note est ensuite modulée par la réponse :

| Réponse au contrôle | Probabilité × impact | Exemple : sauvegardes | Exemple : documentation |
|---|---|---|---|
| Non conforme | note du contrôle | 4 × 5 = 20, élevé | 2 × 2 = 4, faible |
| Partiel | probabilité − 1, même impact | 3 × 5 = 15, élevé | 1 × 2 = 2, faible |
| Conforme (après correction) | risque résiduel 1 × impact | 1 × 5 = 5, faible | 1 × 2 = 2, faible |

L'échéance suit la criticité (30, 90 ou 180 jours, voir section 7). Ces notes sont une proposition de départ, à ajuster par l'équipe dans `evaluations.js`.

- Le risque reprend l'entreprise, la référence et l'intitulé du contrôle (ex. « Transports Martin · A.8.13 Sauvegarde des informations »), la catégorie de sa section (Juridique, Humain ou Technique) et une mesure « Mettre en conformité : … ». Il porte la pastille **Audit NIS2** ou **Audit ISO 27001** dans la liste, et un filtre « Écarts d'audit / Saisis à la main » permet de les isoler.
- **Pas de doublon** : la colonne `origine` (entreprise, référentiel, contrôle) retrouve le risque déjà créé quand on refait l'audit. Si l'écart persiste, le risque existant est simplement rattaché au nouvel audit ; s'il avait été marqué Maîtrisé, il est **rouvert** avec une nouvelle échéance ; si le contrôle est devenu **conforme**, le risque passe en **Maîtrisé**.
- **Place dans la matrice** : le risque garde son évaluation de départ, et son **risque résiduel** suit le dernier audit. Un contrôle redevenu conforme passe le risque en Maîtrisé avec un résiduel **1 × impact** : il descend dans la ligne verte du bas, à la colonne de son impact. Un non-conforme devenu partiel perd un point de probabilité. La matrice et les cartes Élevés / Moyens / Faibles placent chaque risque selon son risque résiduel quand il existe, sinon selon son évaluation de départ.
- Passer à la main un risque en **Maîtrisé** propose aussi un résiduel 1 × impact s'il n'y en a pas, qu'on peut ajuster avant d'enregistrer.
- Les risques créés avant ce changement (tous en 4 × 4 ou 3 × 3) sont **recalés une fois** au démarrage du serveur (table `migrations`) ; un risque réévalué à la main garde ses notes.
- Seul le dernier audit d'une entreprise pour un référentiel modifie le registre : corriger un vieil audit ne rouvre rien.
- La case « Ajouter les écarts au registre des risques » (cochée par défaut) permet de ne pas toucher au registre. Supprimer un audit garde ses risques.
- Les audits faits avec la première grille (plus courte) gardent leur note ; à la réouverture, leurs réponses sont reprises et il reste les nouveaux contrôles à évaluer.

Nouvelles colonnes de la table `risques` : `audit_id` (dernier audit qui a relevé l'écart) et `origine`. La réponse de `POST` et `PUT /api/audits` contient un bilan `risques` : `{ crees, rouverts, maitrises, suivis }`.

![Matrice avec les écarts d'audit](assets/capture-ecarts-matrice.png)

![Risques créés par les audits](assets/capture-ecarts-risques.png)

---

## 9. Version 2 : plans d'action et risque résiduel

Dans la fenêtre **Modifier le risque** :

- **Plan d'action** : chaque risque peut avoir plusieurs actions, avec un **responsable**, une **échéance** et un **statut** (À faire, En cours, Terminée). Chaque action est enregistrée tout de suite. Une action dont l'échéance est passée est signalée en rouge. Dans la liste des risques, la colonne Mesure affiche l'avancement (« Plan : 1 / 3 actions »).
- **Risque résiduel** : la probabilité et l'impact attendus une fois le plan réalisé. La fenêtre affiche la criticité résiduelle et l'écart avec le risque initial ; la liste l'affiche sous la criticité (« → 4 résiduel »).

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/api/risques/:id/actions` | 200 + actions du risque, ou 404 |
| POST | `/api/risques/:id/actions` | 201 + action créée, 400 ou 404 |
| PUT | `/api/actions/:id` | 200, 400 ou 404 |
| DELETE | `/api/actions/:id` | 204 ou 404 |

Table `actions` : `id`, `risque_id`, `titre` (obligatoire), `responsable`, `echeance`, `statut`, `date_creation`. Supprimer un risque supprime son plan d'action. `GET /api/risques` renvoie aussi `criticite_residuelle`, `nb_actions` et `nb_actions_terminees`.

![Plan d'action et risque résiduel](assets/capture-plan-action.png)

## 10. Version 2 : preuves d'audit

Dans la grille d'audit, le bouton trombone de chaque contrôle ouvre sa **preuve** : un **commentaire** (constat, document consulté, personne interrogée) et une **pièce jointe** (10 Mo au plus). Le **nom de l'auditeur** et la date sont enregistrés avec la preuve. Les pièces jointes sont envoyées à l'enregistrement de l'audit.

- Les fichiers sont stockés dans `backend/uploads/` sous un nom aléatoire (le nom d'origine est gardé en base) ; ce dossier est **ignoré par Git**. Ils sont toujours servis en téléchargement.
- Supprimer un audit supprime ses preuves et leurs fichiers. Un audit refait part sans preuve.

| Méthode | Route | Réponse |
|---|---|---|
| PUT | `/api/audits/:id/preuves/:controle/fichier` | 200 + preuve. Corps = fichier brut (`application/octet-stream`), nom d'origine dans l'en-tête `X-Nom-Fichier` |
| DELETE | `/api/audits/:id/preuves/:controle/fichier` | 204 ou 404 |
| GET | `/api/preuves/:id/fichier` | le fichier, ou 404 |

Les commentaires sont envoyés avec l'audit (`"commentaires": { "ISO-A8.13": "…" }` dans `POST` et `PUT /api/audits`) ; `GET /api/audits/:id` renvoie `preuves`. Table `preuves` : `audit_id`, `controle_id`, `commentaire`, `fichier_nom`, `fichier_chemin`, `auditeur`, `date_maj`.

![Preuve d'un contrôle](assets/capture-preuve.png)

## 11. Version 2 : rapport d'audit en PDF

Dans le tableau des audits, l'icône **Rapport** ouvre `rapport.html?audit=ID` dans un nouvel onglet : un rapport clair et imprimable avec la note, le nombre de contrôles par réponse, la **note par section**, la liste des **écarts** avec leurs preuves, le **plan d'action** des risques liés (actions, responsables, échéances) et les observations. Le bouton « Imprimer / enregistrer en PDF » ouvre l'impression du navigateur : choisir **Enregistrer au format PDF**. Aucune librairie n'est ajoutée. Les données viennent de `GET /api/audits/:id/rapport`.

![Rapport d'audit](assets/capture-rapport.png)

## 12. Version 2 : tableau de bord de conformité

Au-dessus des audits, un tableau de bord résume la conformité :

- **Indicateurs** : entreprises auditées, note moyenne des derniers audits, audits en retard, écarts d'audit encore ouverts dans le registre.
- **Évolution de la note** : une courbe par entreprise pour NIS2 ou ISO 27001 (bouton pour changer), avec les seuils 50 % et 80 %.
- **NIS2 et ISO 27001** : la dernière note de chaque entreprise dans les deux référentiels, côte à côte.

Survoler un point ou une barre affiche le détail ; un clic ouvre l'audit. Les graphiques sont dessinés en SVG, sans librairie ; chaque entreprise garde la même couleur d'un graphique à l'autre, et la palette a été vérifiée pour les personnes daltoniennes.

![Tableau de bord de conformité](assets/capture-tableau-conformite.png)

## 13. Version 2 : connexion, rôles et comptes

L'application demande maintenant de se connecter. Sans session, toute page renvoie vers `connexion.html` et l'API répond `401`. Les comptes de démonstration ci-dessous sont créés au démarrage s'ils n'existent pas, tous avec le mot de passe `123456` :

| Identifiant | Nom | Rôle | Voit |
| --- | --- | --- | --- |
| `mae` | Maé | admin | tout, et gère les comptes |
| `andrea` | Andrea | admin | tout, et gère les comptes |
| `robinson` | Robinson | admin | tout, et gère les comptes |
| `auditeur1`, `auditeur2` | Auditeur démo 1 et 2 | auditeur | tout, sans gérer les comptes |
| `transports-martin` | Transports Martin | client | les audits et risques de Transports Martin |
| `clinique-du-parc` | Clinique du Parc | client | les audits et risques de Clinique du Parc |
| `boulangerie-dupont` | Boulangerie Dupont | client | les audits et risques de Boulangerie Dupont |

> ⚠️ **Mots de passe de démonstration uniquement.** `123456` est public (il est écrit ici) : chacun doit le changer dès la première connexion avec l'icône clé de l'en-tête, et il ne faut jamais l'utiliser en production. Derrière HTTPS, mettre `COOKIE_SECURE=true` dans `.env`.

**Rôles**

- `admin` : tout, y compris supprimer un audit et gérer les comptes.
- `auditeur` : lit et modifie les risques, plans d'action, audits et preuves.
- `client` : un utilisateur d'une entreprise auditée. Il ne voit **que** les audits de son entreprise et les risques qui en viennent, en lecture seule : aucun bouton pour réaliser un audit ou modifier un risque, une preuve ou une action, et les fenêtres s'ouvrent en consultation. Le filtre est fait par le serveur : un audit d'une autre entreprise répond `404`, et toute écriture `403`, sauf dans la messagerie (section 14).

**Gestion des comptes** (icône « Comptes » de l'en-tête, admins uniquement) : créer un compte, changer son nom, son rôle ou son entreprise, réinitialiser son mot de passe, le supprimer. Le bouton **Créer les comptes clients manquants** crée un compte client pour chaque entreprise auditée qui n'en a pas encore. Quand aucun mot de passe n'est saisi, le serveur génère un **mot de passe provisoire** affiché une seule fois à l'admin. Un admin ne peut ni supprimer son propre compte ni se retirer le rôle admin : il reste toujours un admin.

**Sécurité des mots de passe**

- Jamais stockés en clair : ils sont hachés avec `crypto.scrypt` (intégré à Node.js, aucune dépendance ajoutée), avec un **sel aléatoire différent par compte** (format `scrypt:sel:empreinte`). Deux comptes qui ont le même mot de passe n'ont donc pas la même empreinte, et personne, même un admin, ne peut relire un mot de passe.
- La vérification se fait en temps constant (`timingSafeEqual`), et une erreur de connexion attend 0,6 s pour ralentir les essais à la chaîne.
- La session est un jeton aléatoire dans un cookie `HttpOnly` et `SameSite=Lax`, enregistré dans la table `sessions` et valable 8 heures. Changer ou réinitialiser un mot de passe ferme les autres sessions du compte.

**Traçabilité** : le nom de l'utilisateur connecté est prérempli comme auditeur d'un nouvel audit et signe les preuves (commentaires et pièces jointes) qu'il ajoute.

**API** : `POST /api/connexion`, `POST /api/deconnexion`, `GET /api/moi`, `PUT /api/moi/mot-de-passe`, et pour les admins `GET/POST /api/utilisateurs`, `PUT/DELETE /api/utilisateurs/:id`, `PUT /api/utilisateurs/:id/mot-de-passe`, `POST /api/utilisateurs/clients-manquants`.

![Page de connexion](assets/capture-connexion.png)

![Gestion des comptes](assets/capture-comptes.png)

## 14. Version 2 : demandes d'audit et messagerie interne

Un compte **client** clique sur **Demander un audit** : il choisit le référentiel (NIS2 ou ISO 27001), une date souhaitée (facultative) et écrit un message. La demande ouvre une **conversation** dans la messagerie interne du site.

- **Messages** (icône bulle dans le bloc utilisateur) : la boîte de réception, avec une pastille rouge qui compte les messages non lus (mise à jour toutes les 30 secondes).
- Tous les **admins et auditeurs** voient toutes les demandes ; un client ne voit que celles de son entreprise.
- Chacun peut répondre dans la conversation (Ctrl + Entrée pour envoyer).
- Un admin ou un auditeur change le **statut** : `En attente`, `Planifié` (avec la date prévue) ou `Refusé`. Un message automatique prévient le client.
- **Réaliser l'audit** ouvre un nouvel audit déjà rempli avec l'entreprise et le référentiel demandés.

Tables ajoutées : `demandes` (entreprise, référentiel, dates, statut), `messages` (auteur, texte, date) et `lectures` (dernier message lu par chaque utilisateur, pour les non-lus).

**API** : `GET /api/demandes`, `GET /api/demandes/non-lus`, `POST /api/demandes` (client), `GET /api/demandes/:id`, `POST /api/demandes/:id/messages`, `PUT /api/demandes/:id/statut` (admin, auditeur).

![Messagerie interne](assets/capture-messagerie.png)
