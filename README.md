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
| B – @Robinson69430 | Front | `front` | `frontend/` |
| C – Maé | Doc, Qualité & DevOps | `doc` | `README.md`, `assets/`, `.gitignore` |

Règles suivies :

- **Aucun commit direct sur `main`** : chaque branche est fusionnée par une **Pull Request** relue par un autre membre.
- Chaque membre ne modifie que les fichiers de son périmètre, ce qui évite les conflits.
- Les tâches sont suivies dans les **Issues** GitHub, chacune assignée à un membre.
- Messages de commit clairs, en français.
- Le fichier `.env` n'est jamais publié, seul `.env.example` l'est.

_Liens vers les PR et Issues principales : à compléter._

## 5. Retour sur l'utilisation de Claude

### Membre C – Maé (Doc, Qualité & DevOps)

**Usage** : j'ai donné à Claude le fichier de contexte du projet (stack, arborescence, contrat d'API, rôles), puis je lui ai dit que j'étais le membre C pour qu'il ne travaille que sur mes fichiers. Il m'a proposé un plan pour ma partie et je lui ai demandé de me montrer chaque livrable avant de le pousser. Il a rédigé le premier jet de ce README, dessiné le logo, créé les 10 Issues (#2 à #11) avec leurs labels et assignations, et préparé une check-list de relecture des PR. Je l'ai aussi utilisé pour comprendre certaines consignes.

**Deux prompts utiles** :

1. « Tu peux cocher ce qu'on a déjà fait et puis me dire ce qu'il reste à faire » : Claude a comparé l'état du dépôt (branches, PR, Issues) avec le cahier des charges et m'a donné une liste claire et ordonnée des tâches restantes.
2. « Ça sert à quoi les captures ? » : il m'a expliqué que les captures montrent l'application au formateur directement sur GitHub, sans la lancer, et servent de preuve qu'elle fonctionnait au rendu.

**Erreur de Claude corrigée** : pour préparer les premiers commits, Claude a configuré Git avec une adresse e-mail inventée (`noreply@users.noreply.github.com`), qui ne correspond à aucun compte. Les commits n'auraient pas été rattachés à mon profil GitHub, ce qui fausse le « qui a fait quoi ». Avant de pousser, on a refait les commits avec mon adresse GitHub noreply (`maeGzr@users.noreply.github.com`). Leçon : toujours vérifier l'auteur des commits avec `git log --format='%an <%ae>'`.

### Membre A – Andrea (Back & Data)

**Usage** : _à compléter par Andrea._

**Deux prompts utiles** :

1. _à compléter_
2. _à compléter_

**Erreur de Claude corrigée** : _à compléter._

### Membre B – Robinson (Front)

**Usage** : _à compléter par Robinson._

**Deux prompts utiles** :

1. _à compléter_
2. _à compléter_

**Erreur de Claude corrigée** : _à compléter._
