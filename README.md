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

Ouvrir ensuite **http://localhost:3000** dans un navigateur.

- Le fichier de base `backend/ryzyko.db` est créé automatiquement au premier démarrage.
- Les données sont conservées après un arrêt (`Ctrl + C`) et une relance du serveur.
- Pour repartir d'une base vide : arrêter le serveur, supprimer `backend/ryzyko.db`, relancer.

> Sous Windows (PowerShell), remplacer `cp .env.example .env` par `copy .env.example .env`.

## 3. Architecture

```
ryzyko/
├── assets/      logo.png, capture-liste.png, capture-formulaire.png
├── backend/     server.js, db.js, package.json, .env.example
├── frontend/    index.html, style.css, app.js
├── .gitignore   node_modules/, .env, *.db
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

> ⚠️ **Sections A et B : brouillons à valider.** Les textes ci-dessous ont été proposés par Maé à partir du code réellement livré. Andrea et Robinson doivent les corriger avec leurs vrais prompts et leurs vraies corrections avant le rendu, puis retirer cet avertissement.

### Membre A – Andrea (Back & Data) – _à valider par Andrea_

**Usage** : Claude a servi à écrire `db.js` et `server.js` à partir du modèle de données et du contrat d'API du cahier des charges, puis à expliquer chaque partie (requêtes préparées de `better-sqlite3`, contraintes `CHECK`, codes HTTP).

**Deux prompts utiles** (proposition) :

1. « Écris db.js avec better-sqlite3 : fichier ryzyko.db, table risques créée avec CREATE TABLE IF NOT EXISTS, et des contraintes pour la catégorie, le statut et les notes de 1 à 5. »
2. « Faut-il stocker la criticité dans la table ? » : la réponse a conduit à la calculer à chaque lecture (`probabilite * impact AS criticite`) pour qu'elle ne puisse jamais être fausse.

**Erreur de Claude corrigée** (proposition) : les fichiers du back ont d'abord été placés à la racine du dépôt, avec un `env.example` sans point, alors que l'arborescence impose `backend/.env.example`. Le `cd backend` du README ne marchait donc pas, et `server.js` cherchait le front en dehors du dépôt. Ça a été corrigé dans la PR #16 avec `git mv`.

### Membre B – Robinson (Front) – _à valider par Robinson_

**Usage** : Claude a servi à construire l'interface en JavaScript vanilla (liste, filtres, matrice probabilité × impact, formulaire en fenêtre) et à brancher chaque bouton sur l'API avec `fetch`.

**Deux prompts utiles** (proposition) :

1. « Fais un tableau des risques avec un badge de criticité : vert de 1 à 6, orange de 7 à 14, rouge de 15 à 25, et un aperçu du calcul pendant la saisie. »
2. « Affiche les messages d'erreur 400 de l'API dans le formulaire au lieu d'un simple alert. »

**Erreur de Claude corrigée** (proposition) : Claude appelait l'API avec une adresse complète (`http://localhost:3000/api/risques`), ce qui casse dès qu'on change de port ou de machine. On l'a remplacée par l'URL relative `/api/risques`, puisque le front et l'API sont servis par le même serveur.
