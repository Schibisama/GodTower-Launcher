# Nemrath – version Mac (l’application s’appelle encore GodTower)

## Publier une nouvelle version (Windows et Mac ensemble)
Augmenter `version` dans `package.json` puis pousser sur `main` : l'action **Publier le lanceur** construit, vérifie et publie tout, puis essaie la mise à jour.
Lien Mac : page des versions du dépôt, fichier `.dmg` **arm64** (M1 et suivants) ou **x64** (Mac Intel).

## Mise à jour chez le joueur
Le lanceur télécharge le nouveau `.dmg` dans Téléchargements et l'ouvre : il reste à glisser GodTower dans Applications (application non signée : macOS interdit de le faire à sa place).

## Première ouverture chez le joueur (app non signée)
- Ouvrir le .dmg, glisser GodTower dans Applications.
- **Clic droit sur GodTower → Ouvrir → Ouvrir** (la première fois seulement).
- Si macOS dit « endommagé » : dans Terminal, `xattr -cr /Applications/GodTower.app` puis relancer.
- Accepter l'accès au micro quand il est demandé (chat vocal).

## Ce qui a changé dans le code
- `game.js` : Java 21 en `.tar.gz` pour Mac (extraction via `tar`), fonction `javaUrlFor` qui choisit selon système + processeur.
- `config.json` : `javaUrls` (win32-x64, darwin-arm64, darwin-x64).
- `main.js` : icône selon le système.
- Données du jeu : `~/Library/Application Support/GodTower`.

## Non testé
Aucun Mac n'était disponible : le code est vérifié (syntaxe, liens Java) mais pas lancé sur macOS. Premier test = quelqu'un avec un Mac.
