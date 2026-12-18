// Catégories proposées par défaut (modifiables) et pré-classement des commerçants.
import type { Category } from './types';

const c = (id: string, kind: Category['kind'], name: string, icon: string, color: string, subcategories: string[]): Category =>
  ({ id, kind, name, icon, color, subcategories });

export const DEFAULT_CATEGORIES: Category[] = [
  c('tcg', 'expense', 'Collection (TCG)', 'Layers', '#BF5AF2', ['Cartes à l’unité', 'Boosters & displays', 'Accessoires']),
  c('soirees', 'expense', 'Soirées & sorties', 'Martini', '#FF375F', ['Bars', 'Boîte & concerts', 'Courses de soirée']),
  c('transports', 'expense', 'Transports', 'TrainFront', '#0A84FF', ['Abonnements', 'Trains', 'Métro & bus', 'Trottinettes & vélos', 'Taxi & VTC', 'Voiture & essence']),
  c('voyages', 'expense', 'Voyages', 'Plane', '#64D2FF', ['Transport', 'Logement', 'Sur place', 'Visa & administratif']),
  c('restos', 'expense', 'Restos & livraisons', 'UtensilsCrossed', '#FF9F0A', ['Restaurant', 'Snack & fast-food', 'Café & boulangerie', 'Livraison']),
  c('courses', 'expense', 'Courses', 'ShoppingCart', '#30D158', ['Alimentation', 'Hygiène & entretien']),
  c('shopping', 'expense', 'Shopping', 'ShoppingBag', '#FF6482', ['Vêtements & chaussures', 'Tech', 'Maison & déco']),
  c('loisirs', 'expense', 'Loisirs & activités', 'Ticket', '#FFD60A', ['Sport', 'Culture', 'Parcs & sorties', 'Matchs', 'Jeux vidéo', 'Livres', 'Paris sportifs']),
  c('abonnements', 'expense', 'Abonnements', 'Repeat', '#5E5CE6', ['Streaming', 'Logiciels & IA', 'Téléphone & internet', 'Salle de sport', 'Apprentissage']),
  c('cadeaux', 'expense', 'Cadeaux & dons', 'Gift', '#FF453A', ['Noël', 'Anniversaires', 'Cagnottes', 'Dons']),
  c('sante', 'expense', 'Santé & soins', 'HeartPulse', '#66D4CF', ['Pharmacie', 'Médecin', 'Coiffeur & beauté']),
  c('animaux', 'expense', 'Animaux', 'PawPrint', '#AC8E68', ['Nourriture', 'Vétérinaire', 'Accessoires']),
  c('logement', 'expense', 'Logement', 'House', '#8E8E93', ['Loyer', 'Charges', 'Assurance']),
  { ...c('tabac', 'expense', 'Tabac & vape', 'Cigarette', '#A2845E', ['Cigarettes', 'Vape', 'Autre']), hidden: true },
  c('frais', 'expense', 'Frais & divers', 'Receipt', '#98989D', ['Petits achats', 'Frais bancaires & agios', 'Administratif', 'Assurances']),
  c('salaire', 'income', 'Salaire & stage', 'Briefcase', '#30D158', []),
  c('famille', 'income', 'Famille', 'Users', '#64D2FF', []),
  c('rembours', 'income', 'Remboursements', 'RotateCcw', '#0A84FF', ['Amis', 'Mutuelle', 'Avances']),
  c('ventes', 'income', 'Ventes', 'Tag', '#FF9F0A', ['Vinted', 'Cartes', 'Autre']),
  c('aides', 'income', 'Aides', 'HandCoins', '#5E5CE6', ['CAF', 'Bourse']),
  c('autre-r', 'income', 'Autre', 'CircleDollarSign', '#98989D', []),
];

/** Pré-classement des commerçants courants : mot-clé (minuscules) → [catégorie, sous-catégorie] */
export const MERCHANT_PRESETS: [RegExp, string, string?][] = [
  [/monoprix|carrefour|franprix|lidl|auchan|super u|picard|intermarch|leclerc|casino|naturalia/, 'courses', 'Alimentation'],
  [/navigo|ratp|ilevia|tcl|métro|metro/, 'transports', 'Métro & bus'],
  [/sncf|ouigo|trainline|tgv/, 'transports', 'Trains'],
  [/lime|dott|velib|cooltra|tier/, 'transports', 'Trottinettes & vélos'],
  [/uber eats|deliveroo|just eat/, 'restos', 'Livraison'],
  [/uber|bolt|g7|heetch/, 'transports', 'Taxi & VTC'],
  [/total|esso|bp |shell|sanef|sapn|aprr|péage|peage/, 'transports', 'Voiture & essence'],
  [/booking|airbnb|hotel|trip\.?com|getyourguide|expedia/, 'voyages'],
  [/cardmarket|whatnot|vinted|hikaru|sammelkarten/, 'tcg', 'Cartes à l’unité'],
  [/mcdonald|burger|kfc|o tacos|subway|five guys/, 'restos', 'Snack & fast-food'],
  [/boulangerie|fournil|paul|brioche|starbucks|café|cafe|coffee/, 'restos', 'Café & boulangerie'],
  [/pharma|pharmacie/, 'sante', 'Pharmacie'],
  [/coiff/, 'sante', 'Coiffeur & beauté'],
  [/netflix|spotify|prime video|disney|deezer|canal/, 'abonnements', 'Streaming'],
  [/apple\.com|google one|chatgpt|openai|claude|anthropic|icloud/, 'abonnements', 'Logiciels & IA'],
  [/fitness|basic fit|salle/, 'abonnements', 'Salle de sport'],
  [/duolingo|babbel/, 'abonnements', 'Apprentissage'],
  [/amazon|fnac|darty|boulanger/, 'shopping', 'Tech'],
  [/uniqlo|zara|h&m|levi|jules|new balance|nike|adidas/, 'shopping', 'Vêtements & chaussures'],
  [/leetchi|lydia.*cagnotte/, 'cadeaux', 'Cagnottes'],
  [/fleur/, 'cadeaux'],
  [/maif|macif|axa|matmut/, 'frais', 'Assurances'],
  [/tabac|vape|vapot|cigarette|e-liquide/, 'tabac'],
];
