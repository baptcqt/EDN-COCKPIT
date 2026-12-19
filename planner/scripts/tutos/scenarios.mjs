// Scénarios des tutos vidéo : un par « slug » de src/lib/tutos.ts.
// Chaque scénario reçoit { page, say, tap, type, wait, db } (voir record.mjs).
// Phrases courtes, une idée par sous-titre, toujours au présent et au tutoiement.

import { sportApi } from './sport-demo.mjs';
import { fileURLToPath } from 'node:url';

const PHOTO = fileURLToPath(new URL('./assets/photo-demo.jpg', import.meta.url));
const SPORT = { settings: { syncCode: 'TUTODEMOCODE1234567' }, api: sportApi() };
/** Ouvre l'onglet Sport hors caméra pour charger les séances de démo */
const loadSport = async ({ page }) => { await tab(page, 'Sport').click(); await page.waitForTimeout(2500); };

const paris = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
const nowMin = () => { const d = paris(); return d.getHours() * 60 + d.getMinutes(); };
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const base = () => ({ completed: false, completedDates: [], recurrence: 'none', alerts: [], energyLevel: 1, subtasks: [], createdAt: 1, updatedAt: 1,
  date: today(), isAllDay: false, source: 'user', icon: 'Star', color: '#3B82F6', durationMinutes: 30 });

/** Ajoute des tâches avant le tournage */
const putTasks = (db, tasks) => db((d, list) => new Promise(r => {
  const tx = d.transaction('tasks', 'readwrite'); for (const t of list) tx.objectStore('tasks').put(t); tx.oncomplete = () => r();
}), tasks);

/** Ferme la bannière « C'est l'heure » si elle s'affiche pendant le tournage */
const closeReminder = async page => {
  const x = page.getByRole('button', { name: 'Fermer le rappel' });
  if (await x.count()) { await x.first().click(); await page.waitForTimeout(500); }
};

const tab = (page, name) => page.getByRole('navigation', { name: 'Navigation principale' }).getByText(name, { exact: true });

export const SCENARIOS = {
  'creer-tache': {
    run: async ({ page, say, tap, type }) => {
      await say('Pour ajouter une tâche, touche le bouton +.');
      await tap(page.getByRole('button', { name: 'Ajouter une tâche' }));
      await say('Écris ce que tu veux faire.');
      await type(page.getByPlaceholder('Que veux-tu faire ?'), 'Appeler le dentiste');
      await say('Choisis une catégorie : la couleur et l’icône suivent.');
      await tap(page.getByText('Santé', { exact: true }));
      await tap(page.getByRole('button', { name: 'Continuer' }));
      await say('Ensuite le jour, l’heure et la durée.', { pos: 'low' });
      await tap(page.getByRole('button', { name: '30m', exact: true }));
      await say('« Horaire fixe » : elle ne bouge jamais quand une autre déborde.', { pos: 'low', ms: 2800 });
      await tap(page.getByRole('button', { name: 'Ajouter à l\'agenda' }), 1200);
      await closeReminder(page);
      await say('Elle apparaît dans ton agenda.', { ms: 2200 });
    },
  },

  'sous-taches': {
    prepare: async ({ db }) => putTasks(db, [{ ...base(), id: 'tuto-ss', title: 'Ranger le bureau', icon: 'Home', color: '#EAB308',
      startTime: hm(Math.min(nowMin() + 60, 22 * 60)), durationMinutes: 45,
      subtasks: [{ id: 's1', title: 'Vider la poubelle', completed: false }, { id: 's2', title: 'Trier les papiers', completed: false }] }]),
    run: async ({ page, say, tap, type }) => {
      await say('Une grosse tâche fait peur ? Découpe-la en étapes.');
      await tap(page.getByText('Ranger le bureau').first(), 1400);
      await say('Coche chaque étape au fur et à mesure.', { pos: 'low' });
      await tap(page.locator('div.min-h-\\[44px\\]', { hasText: 'Vider la poubelle' }).locator('button').first(), 1000);
      await say('Pour en ajouter : « Modifier ».', { pos: 'low' });
      await tap(page.getByText('Modifier', { exact: true }), 900);
      await tap(page.getByRole('button', { name: 'Continuer' }), 700);
      const input = page.getByPlaceholder('Ajouter une sous-tâche…');
      await input.scrollIntoViewIfNeeded();
      await type(input, 'Passer l’aspirateur');
      await page.keyboard.press('Enter'); await page.waitForTimeout(700);
      await tap(page.getByRole('button', { name: 'Enregistrer' }), 1000);
      await say('Chaque étape cochée te rapproche du but.', { ms: 2200 });
    },
  },

  focus: {
    prepare: async ({ db }) => putTasks(db, [{ ...base(), id: 'tuto-f', title: 'Réviser le chapitre 3', icon: 'BookOpen', color: '#A78BFA',
      startTime: hm(Math.min(nowMin() + 30, 22 * 60)), durationMinutes: 25 }]),
    run: async ({ page, say, tap, wait }) => {
      await say('Ouvre une tâche, puis lance le mode Focus.');
      await tap(page.getByText('Réviser le chapitre 3').first(), 900);
      await tap(page.getByText('Lancer le mode Focus'), 300);
      await say('5 secondes pour respirer…', { pos: 'top', ms: 5200 });
      await say('Puis le minuteur démarre. L’écran reste simple.', { pos: 'top', ms: 2600 });
      await tap(page.getByRole('button', { name: 'Pause' }));
      await say('Une pause ? Le temps s’arrête aussi.', { pos: 'top' });
      await tap(page.getByRole('button', { name: 'Reprendre' }));
      await say('Quand c’est fait : « J’ai fini ».', { pos: 'top' });
      await tap(page.getByRole('button', { name: 'J\'ai fini' }), 1000);
      await say('Au-delà d’une minute, ton temps réel est gardé et comparé au temps prévu.', { pos: 'top', ms: 3200 });
      await tap(page.getByText('Marquer comme terminée'), 1000);
      await wait(300);
    },
  },

  deborde: {
    prepare: async ({ db }) => {
      const n = nowMin();
      await putTasks(db, [
        { ...base(), id: 'tuto-a', title: 'Rédiger le rapport', icon: 'FileText', startTime: hm(n - 63), durationMinutes: 60 },
        { ...base(), id: 'tuto-b', title: 'Appel client', icon: 'Phone', color: '#10B981', startTime: hm(n + 5), durationMinutes: 30 },
        { ...base(), id: 'tuto-c', title: 'Courses', icon: 'ShoppingCart', color: '#EAB308', startTime: hm(n + 40), durationMinutes: 30 },
      ]);
    },
    run: async ({ page, say, tap }) => {
      await say('Une tâche finit sans être cochée ? L’app te demande si tu continues.', { pos: 'top', ms: 3000 });
      await tap(page.getByRole('button', { name: '+15 min' }), 1000);
      await say('Tu vois ce qui se décale avant de valider.', { pos: 'top', ms: 2600 });
      await tap(page.getByRole('button', { name: 'Appliquer' }), 1200);
      await say('La suite glisse, sans toucher aux horaires fixes.', { pos: 'top', ms: 2600 });
      await say('À l’inverse, finis en avance : l’app propose d’avancer la suite.', { pos: 'top', ms: 3200 });
    },
  },

  filtre: {
    run: async ({ page, say, tap }) => {
      await say('Trop de choses à l’écran ? Filtre par catégorie.');
      await tap(page.getByRole('button', { name: 'Filtrer par catégorie' }));
      await tap(page.getByText('Santé', { exact: true }));
      await say('Coche une ou plusieurs catégories.');
      await say('« Modifier » permet de renommer, recolorer ou supprimer.', { ms: 2600 });
      await tap(page.getByRole('button', { name: 'Modifier' }), 1200);
      await page.keyboard.press('Escape');
    },
  },

  boite: {
    run: async ({ page, say, tap, type }) => {
      await tap(tab(page, 'Boîte'), 800);
      await say('La boîte, c’est pour noter vite une idée, sans heure.');
      await tap(page.getByText('Ajouter une tâche…'));
      await type(page.getByPlaceholder('Que veux-tu faire ?'), 'Acheter un cadeau pour Léa');
      await tap(page.getByRole('button', { name: 'Continuer' }));
      await say('« Boîte de réception » est déjà choisi.');
      await tap(page.getByRole('button', { name: /^Ajouter/ }).last(), 1200);
      await say('Coche-la quand c’est fait, ou planifie-la plus tard.', { ms: 2600 });
      await tap(page.getByRole('button', { name: 'Planifier' }), 1200);
      await say('Choisis le jour et l’heure, et elle passe dans l’agenda.', { pos: 'low', ms: 2600 });
      await tap(page.getByRole('button', { name: 'Enregistrer' }), 1000);
      await closeReminder(page);
      await tap(tab(page, 'Agenda'), 1500);
    },
  },

  modeles: {
    run: async ({ page, say, tap, type }) => {
      await tap(tab(page, 'Boîte'), 800);
      await say('Les modèles : les tâches que tu refais souvent.');
      await say('Touche-en un : il est prêt, il ne reste qu’à valider.');
      await tap(page.getByText('Déjeuner', { exact: true }), 1000);
      await tap(page.getByRole('button', { name: 'Ajouter à l\'agenda' }), 1000);
      await closeReminder(page);
      await say('Pour en créer un, écris son nom ici.');
      await type(page.getByLabel('Nouveau modèle'), 'Sortir le chien');
      await tap(page.getByRole('button', { name: 'Ajouter le modèle' }), 1000);
      await say('Sa fiche s’ouvre : durée, étapes et statistiques.', { pos: 'low', ms: 2600 });
    },
  },

  sport: {
    ...SPORT,
    prepare: loadSport,
    run: async ({ page, say, tap, wait }) => {
      await tap(tab(page, 'Sport'), 1000);
      await say('L’onglet Sport : ta semaine en un coup d’œil.');
      await say('Les jours entourés sont ceux prévus dans ton planning.', { ms: 2600 });
      await tap(page.getByRole('button', { name: 'Semaine précédente' }), 1000);
      await say('Une séance faite passe au vert, avec sa durée.', { ms: 2600 });
      await tap(page.getByText('Street workout').first(), 1200);
      await say('Touche-la pour voir le détail : séries, répétitions, muscles.', { pos: 'low', ms: 3000 });
      await page.mouse.click(195, 20); await wait(900);
      await say('Ta flamme compte les semaines où tout est fait.', { ms: 2600 });
      await tap(page.getByText('0/3').first(), 1200);
      await tap(page.getByText('Calendrier', { exact: true }), 1000);
      await say('Chaque semaine complète s’allume. Ne casse pas la chaîne !', { pos: 'low', ms: 3000 });
    },
  },

  activite: {
    ...SPORT,
    prepare: loadSport,
    run: async ({ page, say, tap, wait }) => {
      await tap(tab(page, 'Sport'), 1000);
      await say('Une séance faite sans montre ? Touche +.');
      await tap(page.getByRole('button', { name: 'Ajouter une tâche' }), 1000);
      await say('Choisis le sport, le moment et la durée.', { pos: 'low' });
      await tap(page.getByRole('button', { name: /^Course$/ }));
      await tap(page.getByRole('button', { name: '30m', exact: true }));
      const photos = page.getByText('Photos', { exact: true });
      await photos.scrollIntoViewIfNeeded(); await wait(500);
      await say('Ajoute des photos : photothèque ou appareil photo.', { pos: 'low', ms: 2600 });
      await page.locator('input[type=file]:not([capture])').first().setInputFiles(PHOTO);
      await wait(1200);
      await page.getByRole('button', { name: 'Retirer la photo' }).first().scrollIntoViewIfNeeded(); await wait(1200);
      await tap(page.getByRole('button', { name: 'Ajouter l\'activité' }), 1500);
      await say('Elle compte dans ta semaine, comme les autres.', { ms: 2400 });
      await tap(page.getByText('0/3').first().or(page.getByText('1/3').first()), 1200);
      await tap(page.getByText('Souvenirs', { exact: true }), 1200);
      await say('Et ta photo rejoint tes Souvenirs, et le calendrier de la flamme.', { pos: 'low', ms: 3000 });
    },
  },

  budget: {
    // L'assistant « Prépare ton mois » ne s'ouvre pas tout seul pendant le tournage
    prepare: async ({ page }) => page.evaluate(() => localStorage.setItem(`planneros:budget-wizard:${new Date().toISOString().slice(0, 7)}`, '1')),
    run: async ({ page, say, tap, type }) => {
      await tap(tab(page, 'Budget'), 800);
      await say('Une dépense ? Touche + depuis l’onglet Budget.');
      await tap(page.getByRole('button', { name: 'Ajouter une dépense' }));
      await type(page.getByLabel('Montant'), '12,50');
      await type(page.getByPlaceholder(/Monoprix/), 'Boulangerie');
      await say('La catégorie est devinée toute seule ; touche-en une autre pour changer.', { pos: 'low', ms: 3000 });
      await tap(page.getByRole('button', { name: 'Ajouter', exact: true }), 1200);
      await say('Le mois se met à jour : dépensé, reçu, et ce qu’il te reste.', { ms: 2800 });
    },
  },

  synchro: {
    run: async ({ page, say, tap }) => {
      await tap(tab(page, 'Paramètres'), 800);
      await say('La synchro garde tes données à l’abri, même si tu supprimes l’app.', { ms: 3000 });
      await tap(page.getByText('Sauvegarde et synchro'));
      await say('Pas de compte : un code secret relie tes appareils.');
      await say('Touche « Activer » et garde le code précieusement.', { ms: 2600 });
      await say('Sur un autre appareil : « J’ai déjà un code ».', { ms: 2600 });
    },
  },

  calendriers: {
    run: async ({ page, say, tap, type }) => {
      await tap(tab(page, 'Paramètres'), 800);
      await say('Tes calendriers Google ou iCloud peuvent s’afficher dans l’agenda.', { ms: 3000 });
      await tap(page.getByText('Calendriers', { exact: true }));
      await say('Colle l’adresse secrète du calendrier (format iCal).', { ms: 2800 });
      await type(page.getByPlaceholder('Nom du calendrier (ex: iCloud)'), 'Travail');
      await say('Dans Google Agenda : Paramètres › ton agenda › « Adresse secrète au format iCal ».', { ms: 3800 });
      await say('Les événements arrivent en pointillés, et se mettent à jour tout seuls.', { ms: 3000 });
    },
  },

  api: {
    settings: { syncCode: 'TUTODEMOCODE1234567' },
    run: async ({ page, say, tap }) => {
      await tap(tab(page, 'Paramètres'), 800);
      await say('Garmin, Hevy et l’IA se branchent avec une clé personnelle.', { ms: 2800 });
      await tap(page.getByText('Sport · Hevy et Garmin'));
      await say('D’abord, active la synchro : elle relie ces services à tes appareils.', { ms: 3000 });
      await say('Hevy : sur hevy.com, depuis un ordinateur, Settings › Developer (Hevy Pro).', { ms: 3600 });
      await say('Colle la clé, « Relier Hevy » : tes séances arrivent dans l’onglet Sport.', { ms: 3200 });
      await page.getByText('Garmin').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
      await say('Garmin : sur connect.garmin.com, « Personal API Key », puis colle-la ici.', { ms: 3600 });
      await say('Sommeil, pas et activités de ta montre arrivent ensuite tout seuls.', { ms: 2800 });
      await tap(page.getByRole('button', { name: 'Retour' }));
      await tap(page.getByText('Avancé', { exact: true }));
      await say('L’IA (Gemini ou autre) : colle ta clé ici. Elle reste sur ton téléphone.', { ms: 3400 });
      await say('Les fonctions IA sont dans « Fonctionnalités 2.0 ».', { ms: 2600 });
    },
  },
};
