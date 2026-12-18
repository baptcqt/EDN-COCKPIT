# PlannerOS

Planificateur visuel de journée pensé pour les personnes TDAH : timeline avec créneaux libres, boîte de réception, replanification par swipe, mode Focus, moniteur d'énergie, rappels et notifications push.

PWA React 19 + TypeScript + Vite. Les données restent sur l'appareil (IndexedDB). Le seul serveur sert aux notifications push et à la synchro des calendriers `.ics` (fonctions Vercel dans `api/`).

## Développement

```bash
npm install
npm run dev      # app sur http://localhost:5173 (sans service worker ni push)
npm run build    # vérification TypeScript (app + api) puis build dans dist/
npm run preview  # sert dist/ avec le service worker
```

## Déploiement sur Vercel (gratuit)

1. **Importer le repo** sur [vercel.com](https://vercel.com) › Add New › Project. Vercel détecte Vite tout seul (`vercel.json`).
   Pour déployer une autre branche que `main` en production : Settings › Environments › Production › Branch Tracking.
2. **Base de données des rappels** : dans le projet Vercel › Storage › Create Database › **Upstash for Redis** (offre gratuite), puis connecter la base au projet. Les variables `KV_REST_API_URL` / `KV_REST_API_TOKEN` sont ajoutées automatiquement.
3. **Redéployer** (Deployments › ⋯ › Redeploy) pour que les variables soient prises en compte.
4. **Déclencher l'envoi chaque minute** : le cron de Vercel gratuit ne tourne qu'une fois par jour, on utilise donc [cron-job.org](https://cron-job.org) (gratuit) :
   - URL : `https://<ton-app>.vercel.app/api/push/send-reminders`
   - Planification : toutes les minutes.
   - Optionnel : définir `CRON_SECRET` dans Vercel et ajouter `?key=<secret>` à l'URL.

Les clés VAPID (identité du serveur push) sont générées automatiquement au premier appel et stockées dans Redis. Pour les fixer soi-même : variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:…`).

## Notifications

- **App ouverte** : bandeau + son + vibration à l'heure de chaque alerte.
- **App fermée** : Paramètres › Notifications & Alertes › *Activer les notifications*. L'app envoie au serveur les rappels des 14 prochains jours à chaque modification ; le cron les envoie via Web Push.
- **iPhone** : il faut iOS 16.4+ et l'app installée sur l'écran d'accueil (Safari › Partager › « Sur l'écran d'accueil »), ouverte depuis l'icône.

## Synchro entre appareils

Paramètres › Sauvegarde et synchro › *Activer* génère un code secret (20 caractères). Sur l'autre appareil : *J'ai déjà un code*. Les tâches sont fusionnées une par une (la modification la plus récente l'emporte, suppressions comprises) au lancement, au retour sur l'app, chaque minute et 3 s après chaque modification. Les réglages restent propres à chaque appareil. Stockage : même base Upstash que les notifications.

## API (`api/`)

| Route | Rôle |
| --- | --- |
| `GET /api/push/public-key` | Clé publique VAPID |
| `POST /api/push/sync` | Enregistre l'abonnement et remplace la liste de rappels |
| `POST /api/push/test` | Notification de test immédiate |
| `POST /api/push/unsubscribe` | Supprime l'abonnement |
| `GET /api/push/send-reminders` | Envoie les rappels dus (cron, chaque minute) |
| `POST /api/sync` | Synchro des tâches entre appareils (code secret) |
| `GET /api/ics-proxy?url=` | Récupère un calendrier `.ics` (contourne le CORS) |
