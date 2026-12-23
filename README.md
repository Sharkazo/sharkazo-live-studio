# Sharkazo Live Studio

Version 0.2.0 — application locale de tableau de bord TikTok LIVE.

## Installation

1. Installer Node.js (version LTS).
2. Ouvrir un terminal dans le dossier du projet.
3. Exécuter `npm install`.
4. Exécuter `npm start`.
5. Ouvrir http://127.0.0.1:3000.

## Fonctionnalités

- Connexion à un LIVE avec le pseudo TikTok uniquement.
- Tentative de lecture du nombre d'abonnés depuis les données publiques du profil.
- Compteur des nouveaux abonnés détectés pendant la session LIVE.
- Vérification et installation des mises à jour publiées sur ce dépôt GitHub.

## Limites importantes

La lecture des statistiques du profil repose sur les données publiques renvoyées par TikTok. TikTok peut les masquer, les modifier ou bloquer la requête ; dans ce cas, le total est affiché comme indisponible et n'est pas inventé. La connexion LIVE et la détection des abonnements dépendent également des événements fournis par TikTok et de la compatibilité de la bibliothèque non officielle `tiktok-live-connector`.

Aucun mot de passe TikTok, cookie ou jeton de session n'est demandé.

## Mise à jour

Le bouton « Vérifier les mises à jour » compare la version locale à `version.json` sur la branche principale. Lorsqu'une nouvelle version est publiée, l'application télécharge les fichiers listés et redémarre son serveur local.