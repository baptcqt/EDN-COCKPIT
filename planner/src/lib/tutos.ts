// Bibliothèque de tutos vidéo (Paramètres › Aide › Tutos vidéo).
// Les vidéos sont filmées dans l'app elle-même, avec les données de démo, par le script
// scripts/tutos/record.mjs : courtes, sans voix, sous-titrées. On relance le script dès
// qu'un écran change, pour que les tutos restent toujours à jour.
// Pour ajouter un tuto : une ligne ici + un scénario du même « slug » dans le script.
import { TUTO_VIDEOS } from './tutos.generated';

export interface Tuto {
  slug: string;
  title: string;
  /** Une phrase : ce que la vidéo montre */
  desc: string;
  group: 'Agenda' | 'Boîte' | 'Sport' | 'Budget' | 'Connexions';
}

export const TUTOS: Tuto[] = [
  { slug: 'creer-tache', group: 'Agenda', title: 'Créer une tâche', desc: "Le bouton +, l'heure, la durée et la couleur." },
  { slug: 'sous-taches', group: 'Agenda', title: 'Découper en sous-tâches', desc: 'Des petites étapes à cocher une par une.' },
  { slug: 'focus', group: 'Agenda', title: 'Le mode Focus', desc: 'Un minuteur plein écran pour rester sur une tâche.' },
  { slug: 'deborde', group: 'Agenda', title: 'Ça déborde ou prendre de l’avance', desc: 'Décaler la suite quand une tâche dure plus, ou moins.' },
  { slug: 'filtre', group: 'Agenda', title: 'Filtrer et gérer les catégories', desc: 'Ne voir qu’une catégorie, en créer une nouvelle.' },
  { slug: 'boite', group: 'Boîte', title: 'La boîte de réception', desc: 'Noter vite une idée, la cocher ou la planifier plus tard.' },
  { slug: 'modeles', group: 'Boîte', title: 'Les modèles', desc: 'Réutiliser une tâche que tu fais souvent.' },
  { slug: 'sport', group: 'Sport', title: 'Planning sport et flamme', desc: 'Les séances de la semaine et ta régularité.' },
  { slug: 'activite', group: 'Sport', title: 'Ajouter une activité et des photos', desc: 'Une séance faite sans montre, avec ses photos.' },
  { slug: 'budget', group: 'Budget', title: 'Saisir une dépense', desc: 'Le montant, la catégorie, et où en est ton mois.' },
  { slug: 'synchro', group: 'Connexions', title: 'Activer la synchro', desc: 'Retrouver tes données sur un autre appareil ou après une réinstallation.' },
  { slug: 'calendriers', group: 'Connexions', title: 'Ajouter un calendrier', desc: 'Voir Google ou iCloud dans ton agenda.' },
  { slug: 'api', group: 'Connexions', title: 'Connecter Garmin, Hevy et l’IA', desc: 'Où coller tes clés et ce que chaque connexion apporte.' },
];

/** Vidéo disponible pour ce tuto (générée par le script) */
export const tutoVideo = (slug: string) => TUTO_VIDEOS[slug] ?? null;
