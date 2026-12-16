# Connecteur edn.fr

Script Tampermonkey (`cockpit-capture.user.js`) qui envoie une session corrigée d'edn.fr au Cockpit local.

## Installation
Le script s'installe depuis le Cockpit (Réglages › Carnet d'erreurs et IA › Connecteur EDN), et non depuis ce dépôt : le Cockpit y ajoute au passage le code secret de l'installation et son port local. Sans ce code, les envois sont refusés. Après un changement de PC ou une réinstallation, il faut réinstaller le script.

## Fonctionnement
- Actif uniquement sur `edn.fr`, il affiche un bouton « Envoyer au Cockpit » sur les pages de correction.
- Il fait défiler la session pour charger toutes les questions, puis lit pour chacune : numéro, type, score (a/b pts), pourcentage de réussite, rang, matière, item et notion, énoncé, propositions (cochée ou non, attendue ou non, « Inacceptable ») et correction.
- Il envoie le lot au serveur local (`127.0.0.1`) avec le code secret. Aucun identifiant n'est lu ni stocké. Si le Cockpit est fermé ou refuse l'envoi, la session est copiée dans le presse-papiers pour être collée dans les Réglages.

## Traitement côté Cockpit
1. Contrôle de complétude : les questions sont numérotées 1..N, un trou est signalé.
2. Questions ratées : celles sans tous les points (détection sans IA).
3. Avec une clé IA active : un appel par session, avec les règles définies dans les Réglages. L'IA renvoie une décision par question et une fiche courte (titre, question, à retenir, mots clés) pour chaque erreur gardée. Une question ratée oubliée par l'IA est ajoutée quand même.
4. Création des erreurs : item, rang, matière (tâche en cours sur le même item, sinon matière de la session, sinon badge de la question, sinon base des matières), fiche et propositions ratées. Une notion déjà ratée est marquée comme récidive.
5. IA indisponible : nouvel essai automatique (2, 4, 8… min, au plus 1 h), ou ajout sans fiche depuis le carnet.

## Limites
Hypocampus n'est pas pris en charge : sa correction n'affiche qu'une question à la fois.

> Usage strictement personnel : le script ne lit que les pages ouvertes par l'utilisateur et n'envoie les données qu'au serveur local, puis les questions ratées à l'IA configurée. Vérifier que les conditions d'utilisation d'edn.fr autorisent cet usage.
