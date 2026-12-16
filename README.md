# Cockpit EDN 2027

Application locale de suivi de révision pour l'EDN : file de tâches à répétition espacée, piste de progression, timer, carnet d'erreurs alimenté depuis edn.fr avec fiches générées par IA, et statistiques.

Tout fonctionne en local : un petit serveur Node.js sans dépendance sert l'interface sur `localhost` et enregistre les données dans des fichiers JSON. Rien n'est stocké dans le navigateur ni en ligne.

Historique des versions : [CHANGELOG.md](CHANGELOG.md).

## Installation (Windows)
1. Télécharger `Cockpit-EDN-2027-Setup-x.y.z.exe` depuis l'onglet **Releases** et l'exécuter. Node.js est inclus ; aucun droit administrateur n'est nécessaire.
   L'installateur n'est pas signé : à l'avertissement SmartScreen, choisir *Informations complémentaires* puis *Exécuter quand même*.
2. L'installateur crée le raccourci **Cockpit EDN 2027** (Bureau et menu Démarrer), ainsi qu'« Arrêter le Cockpit » et « Désinstaller ». Une option démarre le serveur avec Windows.
3. Emplacements :
   - programme : `%LOCALAPPDATA%\Programs\Cockpit EDN 2027`
   - données : `%APPDATA%\Cockpit EDN 2027\data` (conservées lors des mises à jour ; la désinstallation demande avant de les supprimer).

Le raccourci démarre le serveur en arrière-plan et ouvre le Cockpit dans une fenêtre dédiée (Edge en mode application). À la fermeture de la fenêtre, le serveur fait une sauvegarde et s'arrête de lui-même environ une minute plus tard, sauf s'il est configuré pour démarrer avec Windows.

### Migration depuis la version zip
Dans l'ancienne installation : Réglages › Sauvegardes › **Exporter en JSON**. Dans la nouvelle : **Importer une sauvegarde**. Les clés API ne sont jamais exportées : les saisir à nouveau, puis réinstaller le script du connecteur depuis les Réglages.

## Mise à jour
Réglages › **À propos et diagnostic** › **Choisir le .zip…**, avec le zip de la nouvelle version (onglet Releases), puis « Installer et redémarrer ». Le Cockpit sauvegarde les données, conserve la version en place, remplace ses fichiers et redémarre. Le bouton « Revenir à la vX » restaure la version précédente.

## Connecteur edn.fr et IA
1. Installer Tampermonkey dans Edge ou Opera et autoriser les scripts utilisateur.
2. Installer le script depuis Réglages › Carnet d'erreurs et IA : il y reçoit le code secret de l'installation, sans lequel les envois sont refusés.
3. Ajouter une clé Gemini (ou d'un service compatible OpenAI) dans la même tuile.
4. Sur une page de correction edn.fr, « Envoyer au Cockpit » : les questions ratées arrivent dans le carnet avec leur fiche.

Détails : [connector/README.md](connector/README.md).

## Raccourcis clavier
| Touche | Action |
|---|---|
| Espace | Démarrer / mettre en pause le timer (vue Focus) |
| Ctrl+Entrée | Terminer la tâche en cours |
| Ctrl+Z | Annuler la dernière validation |
| Échap | Passer le formulaire de fin / fermer une fenêtre |

## Données et sécurité
- Fichiers `tasks.json`, `errors.json`, `sessions.json` et `settings.json`, versionnés (`schemaVersion`, révision) et écrits de façon atomique. Un fichier illisible est mis de côté puis restauré depuis la dernière sauvegarde.
- Sauvegardes dans `data/backups/` : au démarrage, toutes les 30 minutes en cas de changement, à l'arrêt, et avant chaque restauration, import ou mise à jour. Les 50 dernières sont conservées.
- Deux fenêtres ouvertes en même temps ne peuvent pas s'écraser mutuellement ; une sauvegarde en échec est réessayée automatiquement.
- Clés API chiffrées (DPAPI sous Windows), jamais transmises au navigateur ni exportées ; les appels à l'IA passent par le serveur local.
- Le serveur n'écoute que sur `127.0.0.1` et n'accepte que les noms `localhost` et `127.0.0.1`.

## Dépannage
- Réglages › À propos et diagnostic affiche la version, les dossiers et le journal. **Préparer un rapport** produit un fichier texte de diagnostic, sans clé API ni contenu du carnet.
- `depannage\Lancer-Cockpit.bat` démarre le serveur dans une console pour voir ses messages ; `cockpit.log` contient ceux du lancement en arrière-plan.

## Version zip (sans installateur)
Nécessite Node.js LTS. Après extraction, `depannage\Installer-Application.bat` crée les raccourcis. Les données sont alors dans le dossier `data` du programme. `depannage\Arreter-Cockpit.bat` arrête le serveur.

## Développement
```
server/        server.js (HTTP + API), store.js (persistance, sauvegardes, migrations), ai.js,
               autoerrors.js (sessions edn.fr → erreurs), secret.js (chiffrement), update.js + zip.js (mise à jour)
public/        interface : index.html, css/, js/, data/ (items EDN, sommaires des collèges), vendor/
connector/     script Tampermonkey pour edn.fr
outils/        lanceur Windows (cockpit-app.vbs : /serveur, /arreter) et création des raccourcis
installateur/  script NSIS et construction de l'installateur
depannage/     scripts .bat
seed/          file de départ
tests/         unit/, api/, e2e/, helpers/
```
- Lancement : `node server/server.js` (variables `PORT` et `COCKPIT_DATA_DIR` facultatives). Aucune dépendance à l'exécution.
- Tests : `npm test` (aucune installation requise) ; `npm run test:e2e` après `npm install` (puppeteer-core, Chrome ou Edge ; variable `CHROME_PATH` si besoin).
- Publication : incrémenter `version` dans `package.json`, ajouter la section correspondante en tête de `CHANGELOG.md`, puis pousser sur `main`. Le workflow `.github/workflows/release.yml` exécute les tests, construit le zip et l'installateur, et crée la release `vX.Y.Z`.
- Construction manuelle de l'installateur : `bash installateur/build-setup.sh dist` (nécessite `makensis`).
