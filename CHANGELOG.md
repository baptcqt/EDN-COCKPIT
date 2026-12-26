# Historique des versions

## Non publié
### Ajouté
- « Modifier la tâche » : champ « Temps passé (min) ». La correction compte dans le temps de l'item et dans le total du jour (celui où la tâche a été finie, si elle est déjà faite).
- Temps ajouté à une tâche : il peut être repris sur le chrono libre du même jour, pour ne pas être compté deux fois.

### Modifié
- « Aujourd'hui » compte aussi le temps passé dans la journée sur les tâches pas encore terminées.

### Performances
- Moins de travail pour le GPU et le processeur : plus de flou d'arrière-plan sur chaque fiche du carnet, halos du fond dessinés par dégradé au lieu d'un flou, fiches hors écran ni mises en page ni dessinées.
- Le timer n'écrit plus dans la page 4 fois par seconde au repos, seulement quand l'affichage change.
- Recherche du carnet : le carnet est reconstruit après une courte pause de frappe, et non à chaque touche.
- Les animations en boucle (halo de la tâche active, voyant du timer) se mettent en pause quand la fenêtre du Cockpit est réduite ou masquée. Elles continuent quand le Cockpit reste visible sans avoir le focus (double écran).
- Plus aucun flou d'arrière-plan : les tuiles passent en « faux verre » (teinte translucide, reflet, liseré clair). Le flou était recalculé à chaque image tant que le halo ou le voyant bougeaient, d'où la chauffe du GPU.

### Interface
- La barre du haut reste visible en haut de l'écran sur toutes les pages ; dans Réglages, la barre des sections s'empile juste en dessous.
- Piste de progression : formes opaques, la ligne ne transparaît plus à travers.
- Barre de défilement fine et discrète, absente quand la page tient à l'écran.
- Listes déroulantes ouvertes aux couleurs de l'application (navigateurs récents).
- Thème clair : champs de formulaire plus contrastés.
- Bulle de l'assistant masquée.

### Raccourci
- Plusieurs clics rapprochés sur le raccourci n'ouvrent qu'une seule fenêtre.
- Si une fenêtre du Cockpit est déjà ouverte (même réduite), le raccourci la remet au premier plan au lieu d'en ouvrir une autre.

## 0.5.3
### Corrigé
- Création automatique des erreurs : les grosses sessions dépassaient le délai de réponse de l'IA. Seules les questions ratées (ou au score inconnu) sont maintenant envoyées à l'IA, et le délai passe de 90 s à 5 min. Une session entièrement réussie ne fait plus d'appel à l'IA.

### Ajouté
- Carnet d'erreurs : bouton « Annuler » sur un import en attente, en cours d'analyse ou en échec. Aucune erreur n'est créée, et la correction peut être renvoyée depuis edn.fr.
- Une session déjà traitée peut être renvoyée depuis edn.fr si toutes ses erreurs ont été supprimées du carnet (le renvoi reste refusé tant qu'elles y sont, pour éviter les doublons).

## 0.5.2
### Sécurité
- Content-Security-Policy stricte sur la page principale : seuls les scripts du Cockpit peuvent s'exécuter.
- Réglages : liste blanche des clés modifiables, types vérifiés et valeurs bornées (au moins 5 sauvegardes gardées, sauvegarde automatique toutes les 5 min au plus souvent, port entre 1024 et 65535). Les clés refusées sont notées dans le journal.
- Mise à jour : la décompression d'un fichier du zip est plafonnée à sa taille annoncée ; une archive qui ment sur cette taille est refusée.

### Corrigé
- Analyse IA manuelle d'un import : le carnet est relu après la réponse de l'IA, si bien qu'une erreur enregistrée pendant l'appel n'est plus écrasée.
- Mots clés en rouge dans « Ton erreur » : la recherche se fait sur le texte brut, un mot clé ne peut plus casser l'affichage d'un caractère spécial (`<`, `&`…).
- Le journal du lancement précédent est gardé dans `cockpit.prev.log`.

### Modifié
- Code mort retiré du carnet d'erreurs.

## 0.5.1
### Corrigé
- Le catalogue des items EDN et les sommaires des collèges (`public/data/`) étaient exclus du dépôt par `.gitignore`, donc absents du zip et de l'installateur de la 0.5.0. Ils sont de nouveau livrés, et un test vérifie leur présence.
- Un échec de chargement de ces fichiers est désormais signalé à l'écran et noté dans le journal, au lieu d'être ignoré.
- Clé Gemini : les modèles trouvés par « Lister les modèles » apparaissent maintenant dans la liste du champ Modèle (ils n'étaient proposés qu'en saisie libre).

### Sécurité
- Mise à jour intégrée : l'empreinte SHA-256 du zip est vérifiée avec le fichier `SHA256SUMS` publié dans chaque release. Une archive dont l'empreinte diffère est refusée ; sans `SHA256SUMS`, l'archive est signalée « non vérifiée » et l'installation demande une confirmation explicite.

### Modifié
- Intégration continue séparée de la publication : tests unitaires, API (avec couverture) et de bout en bout dans Chrome à chaque push et pull request ; la release n'est créée que sur un tag `vX.Y.Z` ou à la main, et seul le job de publication a le droit d'écriture.
- Node.js 20 minimum (`package.json`, `Lancer-Cockpit.bat`) ; la CI utilise Node 26, comme l'installateur.

## 0.5.0
### Ajouté
- Installateur Windows (NSIS) avec Node.js intégré, installation par utilisateur sans droits administrateur, raccourcis et désinstalleur. Données dans `%APPDATA%\Cockpit EDN 2027`.
- Mise à jour depuis un `.zip` dans Réglages › À propos, avec sauvegarde préalable et retour à la version précédente.
- Réglages › À propos et diagnostic : version, dossiers, journal persistant (`data/journal.log`, erreurs de la page comprises) et rapport de diagnostic sans données sensibles.
- Réglages › Sauvegardes › Importer une sauvegarde (restauration d'un export JSON).
- Publication automatique : une release (zip + setup) est créée à chaque nouvelle version sur `main`.
- Tests automatiques : unitaires et API (`npm test`), bout en bout dans le navigateur (`npm run test:e2e`).

### Modifié
- Révision par fichier de données : une fenêtre restée sur une ancienne version ne peut plus écraser le travail d'une autre (rechargement avec message). Le carnet reste fusionné.
- Sauvegardes en échec réessayées automatiquement, avec un indicateur « Non enregistré » et une confirmation avant fermeture.
- Scripts `.bat` regroupés dans `depannage/`.

### Sécurité
- Clés API chiffrées sur le disque (DPAPI sous Windows, AES-GCM ailleurs), y compris dans les sauvegardes existantes.
- Connecteur authentifié par un code secret propre à l'installation et limité à edn.fr (script v0.3.0, à réinstaller depuis les Réglages).
- Seuls les noms d'hôte `localhost` et `127.0.0.1` sont acceptés.

## 0.4.0
- Bases par matière (chapitres, code R2C, priorité, masquage) et tours : un tour crée la boucle de tous les chapitres de la matière ; plusieurs matières s'entrelacent, avec un filtre « Matière du moment ».
- Les modifications de la base pendant un tour restent en attente jusqu'à « Appliquer au tour en cours ». Les tâches faites et leurs données sont toujours conservées.
- Import des sommaires des collèges : 35 matières, 1 015 chapitres, sans créer de tâche. Nouvelle installation sans tour lancé.
- Carnet d'erreurs automatique depuis edn.fr : connecteur Tampermonkey, fiches courtes rédigées par l'IA (Gemini ou compatible OpenAI) selon des règles modifiables, mots clés en rouge, relecture rapide.
- « Reporter » décale une tâche de N tâches sans casser l'ordre de sa boucle.
- Timer : temps de la session en cours, alerte après une durée continue réglable, reprise d'un chrono interrompu.
- Pages et totaux de QCM mémorisés par chapitre.
- Statistiques : rythme, progression par semaine, tableau par matière ; sessions sans minuteur exclues des moyennes de temps.
- Ergonomie : détail d'un nœud de la piste, piste défilable, filtres par défaut, sommaire des Réglages, boutons d'enregistrement activés seulement après modification.
- Application sur le PC : lancement sans console dans une fenêtre dédiée, arrêt automatique du serveur à la fermeture, réglages de son, thème et zoom.

## 0.3.0
- Espacement compté en nombre de tâches (aucune date) : boucle d'apprentissage réglable, étapes enchaînées ou espacées, activités récurrentes.
- Types de tâche et sources personnalisables (forme, couleur, champs du formulaire de fin).
- Catalogue des 367 items EDN ; statistiques globales et par item, couvrant toutes les matières d'un même item.
- Gestion des matières et de leurs items : ajout, modification, priorité, masquage, suppression.
- Formulaire de fin de QCM : difficulté, score global et rang A, rang B déduit, totaux pré-remplis.

## 0.2.0
- Migration du schéma de données v1 → v2 côté serveur.

## 0.1.0
- Première version : piste de progression, timer, carnet d'erreurs, statistiques, réglages et sauvegardes locales.
