# Onglet Budget v2 — arbre des interactions

Principe : **à première vue épuré et visuel** (logos, icônes, chiffres en gros), **tout le détail en « poupées russes »** : chaque élément se touche et ouvre un niveau plus précis. Pas de petit texte d'explication, pas de notification : les infos importantes sont des éléments visibles qui s'ouvrent.

Légende : `[tap]` toucher · `[appui long]` · `[glisser ↔]` · `[glisser ↓]` · `→` ouvre · `⤷` niveau suivant.

---

## 0. Cadre commun (les 3 vues)

- **En-tête**
  - Mois : `‹  Décembre 2026  ›`
    - [tap ‹ / ›] → mois précédent / suivant (pas de mois futur au-delà de M+1 pour la saisie ; les projections, elles, vont plus loin dans les fiches de compte).
    - [tap sur le mois] → revient au mois en cours.
  - 3 boutons à icône : **Budget** (anneau) · **Comptes** (portefeuille) · **Transactions** (liste)
    - [tap] → affiche la vue ; le bouton actif est coloré.
  - [glisser ↔ sur le contenu] → vue précédente / suivante (un seul axe : un geste vertical fait défiler, un geste horizontal change de vue).
- **Bouton + (en bas, comme aujourd'hui)** → feuille « Nouvelle transaction » (voir §4).
- **Synchro** : automatique (ouverture de l'onglet + après chaque saisie). Erreur de synchro → pastille rouge sur l'icône Paramètres (pas de texte dans l'onglet).

---

## 1. Vue BUDGET

### 1.1 Encart du haut (3 pages, points de pagination dessous)
- [glisser ↔ dans l'encart] → page suivante / précédente de l'encart (prioritaire sur le changement de vue quand le doigt est sur l'encart).
- [tap sur un point] → page correspondante.

**Page A — Budget du jour** (page par défaut)
- Jauge en arc : dépensé aujourd'hui / budget du jour ; pastille % au bout de l'arc ; au centre le reste du jour en gros ; sous l'arc à gauche « Dépensé », à droite « Budget du jour ».
- Vert → orange (> 80 %) → rouge (dépassé, « Dépassé de X € »).
- Se remet à zéro chaque jour.
- Si le budget du mois est déjà dépassé : la page affiche « Budget quotidien indisponible » + « Budget mensuel dépassé », et la page B devient la page par défaut.
- [tap sur l'arc] → ⤷ **Feuille « Aujourd'hui »** : transactions du jour (tap → §4.2), budget du jour de base, budget du jour ajusté (s'il a baissé à cause d'un dépassement), bonus disponible (économies des jours précédents).

**Page B — Mois : réel vs budget**
- Même jauge en arc : dépensé du mois / budget du mois ; centre : reste du mois + « ≈ X €/jour » ; dépassé → arc rouge, « Dépassé de X € », % > 100.
- [tap sur l'arc] → ⤷ **Feuille « Ce mois-ci »** : budget, dépensé, reste, épargne prévue vs épargne actuelle (le surplus du mois), avances en attente.

**Page C — Budget prévu par catégorie**
- Anneau coloré (une couleur par catégorie) + « Mensuel » + total en gros + « ≈ X €/jour ».
- [tap sur une couleur de l'anneau] → ⤷ **Fiche catégorie** (§1.3).
- [tap sur le total / bouton crayon] → ⤷ **Budget du mois** (§5.3).

### 1.2 Liste des catégories (sous l'encart)
- Une ligne par catégorie : icône ronde colorée · nom · barre dépensé / budget · montant dépensé · reste.
  - Barre orange > 80 %, rouge si dépassé ; cadenas si plafond strict.
- [tap sur une ligne] → ⤷ **Fiche catégorie** (§1.3).
- Bouton « Afficher toutes les catégories » (celles à 0 € sont masquées par défaut).

### 1.3 Fiche catégorie (feuille, poupée n°2)
- Titre : nom de la catégorie · bouton liste (en haut à droite).
- Encart **Sous-catégories** : anneau par sous-catégorie, bascule **% / €**, étiquette sur la part principale.
  - [tap sur une couleur] → ⤷ transactions de cette sous-catégorie (§1.4).
- Ligne catégorie : total · `›` → ⤷ toutes les transactions de la catégorie (§1.4).
- Lignes sous-catégories : nom · pastille % · barre · montant · « n tx. » · `›` → ⤷ §1.4.
- Budget de la catégorie ce mois (si défini) : jauge budget / dépensé ; [tap] → modifier le budget de la catégorie (§5.3).
- [bouton liste] → ⤷ §1.4 directement.

### 1.4 Liste de transactions filtrée (poupée n°3)
- En-tête : période `‹ 01.12 – 01.01 ›` (change de mois), bouton « tri » (date / montant).
- Ligne « Total » : SORTIES X € (et ENTRÉES si recettes).
- Transactions groupées par jour (en-tête jour : ENTRÉES / SORTIES du jour).
- [tap sur une transaction] → ⤷ **Détail transaction** (§4.2).

### 1.5 Éléments qui restent dans la vue Budget
- **Prévus non saisis / en retard** (fixe ou recette prévue dont la date est passée) : une carte avec icône par élément.
  - [tap] → ⤷ « C'est fait ? » : confirmer (crée la transaction), modifier le montant avant d'enregistrer, ou reporter.
- **Avances à se faire rembourser** : une carte (icône main + total).
  - [tap] → ⤷ liste des avances ouvertes ; [tap une avance] → §4.2 ; « Remboursé » → crée la recette liée.

---

## 2. Vue COMPTES

### 2.1 Encart patrimoine
- Titre « Patrimoine net » · total en gros · en dessous **Ce que j'ai** | **Ce que je dois**.
- [tap œil] → masque / affiche les montants (mémorisé).
- [tap icône courbe] → ⤷ **Évolution** (§2.5) pour le patrimoine net.
- [tap « Ce que j'ai » / « Ce que je dois »] → ⤷ Évolution filtrée sur l'actif / le passif.

### 2.2 Groupes de comptes
- Groupes : **Courant** · **Épargne** · **Espèces** · **Cartes de crédit** · **Autres**.
- En-tête de groupe : nom · total du groupe · chevron (replier / déplier, mémorisé).
- Tuiles de compte (grille 2 colonnes) : **logo de la banque** · nom · solde en gros · sous le solde, une **pastille « À venir »** bien visible (icône + montant + date, ex. 💳 −230 € · 10 déc.) s'il y a un prochain débit / une prochaine opération prévue.
  - Compte courant proche du découvert / carte proche du plafond : bordure orange (≥ 80 %), rouge (dépassé).
- [tap sur une tuile] → ⤷ **Fiche compte** (§2.3).
- [tap sur la pastille « À venir »] → ⤷ Fiche compte, ouverte directement sur le bloc « À venir ».
- [appui long sur une tuile] → mode édition : croix rouge pour supprimer (confirmation), glisser-déposer pour réordonner, « Compte par défaut » (maison) = compte pré-choisi dans les nouvelles transactions.
- Bouton **+** (en haut à droite de la vue) → ⤷ **Ajouter un compte** (§2.4).

### 2.3 Fiche compte (feuille)
- Carte du compte en haut : logo · nom · solde en gros · selon le type :
  - Courant : « Découvert autorisé X € » + jauge si le solde est négatif.
  - Carte de crédit / débit différé : « Encours X € / plafond Y € » + jauge, « Prélevé le 10 sur [logo] Compte courant ».
  - Épargne : taux (facultatif).
- Boutons ronds sur la carte :
  - **+** → nouvelle transaction avec ce compte pré-choisi (§4.1).
  - **⇄** → nouveau virement depuis ce compte (§4.1, onglet Virement).
  - **Ajuster le solde** → saisir le solde réel ; l'app crée un ajustement hors budget (visible dans l'historique, icône balance).
- Bouton **Modifier** (en haut) → ⤷ réglages du compte (§5.2).
- Bloc **À venir** (projections, chaque ligne avec icône/logo, montant en gros) :
  - débit de carte (ex. 💳 Carte Visa · 10 déc. · −230 €), fixes prévus, recettes prévues (salaire).
  - [tap sur une ligne] → ⤷ détail : ce qui compose le débit (les dépenses de la carte concernées), ou la ligne du plan (modifier / confirmer).
  - Ligne « Fin du mois prévue : X € » (rouge si sous le découvert).
- **Courbe du solde** (style « Trend ») : mois passés en trait plein, mois futurs en **pointillés** (projection), zone colorée sous la courbe, grille en pointillés.
  - [tap sur un point] → bulle avec la valeur du mois ; mois futur : bulle « prévu ».
  - [tap sur la courbe] → ⤷ Évolution plein écran (§2.5).
- **Transactions du compte** : bascule **Jour / Mois** ; groupées par jour (ENTRÉES / SORTIES du jour, solde après chaque opération en petit gris).
  - [tap sur une transaction] → ⤷ §4.2.

### 2.4 Ajouter un compte
- Liste de types avec icône :
  - **Courant** · **Épargne** (Livret A, LDDS, PEL…) · **Espèces** · **Carte de débit** · **Carte de crédit / débit différé** · **PayPal / Lydia / autre portefeuille** · **Prêt / Emprunt** · **Argent prêté / emprunté** · **Investissement** (bourse, assurance-vie, crypto) — à trier ensemble (voir question en bas).
- [tap sur un type] → ⤷ choix de la **banque** (grille de logos des banques françaises + recherche + « Autre ») — sauté pour Espèces.
- ⤷ formulaire : nom, solde de départ + date du solde, plafond / découvert, et pour une carte : jour de prélèvement + **compte débité** (choisir parmi les comptes, avec logo) + plafond.

### 2.5 Évolution (feuille)
- En-tête : période `‹ 2026.01 – 2026.12 ›`.
- Menu déroulant : **Patrimoine net** / **Ce que j'ai** / **Ce que je dois** / un compte précis.
- Courbe (passé plein, futur pointillé) + valeur actuelle en haut à droite.
- Liste des mois : mois · solde · variation (vert / rouge) ; mois futurs en gris « prévu ».
  - [tap sur un mois] → ⤷ transactions de ce mois pour la sélection (§1.4).

---

## 3. Vue TRANSACTIONS

### 3.1 Bascule en haut de la vue : **Liste** | **Stats**

### 3.2 Liste
- **Calendrier du mois** (repliable)
  - Chaque jour : numéro, en vert les entrées, en rouge les sorties ; point sous aujourd'hui ; jours hors mois grisés.
  - [tap sur un jour] → la liste défile jusqu'à ce jour (et le met en avant).
  - Bouton **replier / déplier** (icône calendrier) → replié, la liste remonte ; état mémorisé.
  - Sous le calendrier : **Entrées** · **Sorties** · **Solde du mois**.
    - [tap sur Entrées / Sorties] → filtre la liste sur les entrées / sorties (re-tap pour enlever).
- **Liste par jour** (aujourd'hui en haut puis les jours passés ; les opérations prévues à venir du mois en gris, en bas, sous « À venir »).
  - En-tête de jour : date · ENTRÉES / SORTIES du jour.
  - Ligne : icône ronde de catégorie · catégorie + sous-catégorie (ou titre) · montant (rouge / vert) · **logo du compte** · heure.
  - [tap] → ⤷ **Détail transaction** (§4.2).
  - [glisser ← sur une ligne] → Supprimer (avec annuler).
- Bouton **filtre** (en-tête) → par compte, catégorie, type (dépense / recette / virement), fixe, avance, hors budget ; recherche texte.

### 3.3 Stats (3 graphes, voir § « Graphes » plus bas)
- **Tendance** : courbe jour par jour du mois.
  - Menu « Toutes » ▾ → choisir une catégorie (la courbe ne montre qu'elle).
  - [tap sur un point] → bulle avec le montant du jour + trait vertical pointillé ; [tap sur la bulle] → ⤷ transactions de ce jour (§1.4).
  - Sous la courbe : **Dépenses X €** | **Recettes Y €** (bascule : la courbe montre l'un ou l'autre).
- **Catégories** : anneau, bascule % / €, étiquettes sur les grosses parts (icône + valeur).
  - Sous l'anneau : bascule **Dépenses** | **Recettes**.
  - « Voir plus / moins » → **Détail par catégorie** : icône · nom · pastille % · barre · montant · « n tx. » · `›`.
  - [tap sur une couleur de l'anneau] ou [tap sur une ligne] → ⤷ **Fiche catégorie** (§1.3).
- **Par compte** (seulement si ≥ 2 comptes) : anneau de la répartition des dépenses (ou recettes) par compte, étiquette avec logo.
  - [tap sur une couleur] → ⤷ transactions du mois de ce compte (§1.4).

---

## 4. Transactions

### 4.1 Nouvelle transaction (bouton + ; méthode actuelle conservée)
- Onglets : **Dépense** · **Recette** · **Virement**.
- Montant (clavier numérique) · titre (facultatif) · **catégorie devinée** à partir du titre (modifiable) · sous-catégorie · date · **compte** (logos ; compte par défaut pré-choisi) · photo du ticket (facultatif).
- Options (repliées) : **Fixe** (revient chaque mois) · **Avance, à me faire rembourser** · **Ça rembourse** (lier à une avance) · **Hors budget du jour** (grosse dépense prise sur l'épargne).
- Virement : **De** (compte) → **Vers** (compte) · montant · date (sert aussi à rembourser une carte à la main).
- Enregistrer.

### 4.2 Détail transaction (feuille, tout le détail est ici)
- Grand montant · icône catégorie · titre · date et heure · **compte (logo + nom)** · catégorie › sous-catégorie · note · photo (tap → plein écran).
- Selon le cas : « Payée avec la carte X, prélevée le 10 sur le compte courant » · « Avance : remboursée / en attente » · « Fixe » · « Hors budget ».
- Effet : « Dans ton budget du jour du 14 déc. » / « Hors budget ».
- Actions : **Modifier** (§4.1 pré-rempli) · **Dupliquer** · **Supprimer** (confirmation + annuler).
- [tap sur la catégorie] → ⤷ Fiche catégorie (§1.3) · [tap sur le compte] → ⤷ Fiche compte (§2.3).

---

## 5. Paramètres › Budget (section en bas de Paramètres)

### 5.1 Comptes et cartes
- Liste groupée par type (logo · nom · `…`).
  - `…` → Modifier · Réordonner · Masquer · Supprimer.
- `+` → §2.4.

### 5.2 Réglages d'un compte
- Nom · banque (logo) · type · solde de départ + date · plafond / découvert autorisé.
- Carte : jour de prélèvement (ou « dernier jour du mois ») · **compte débité** · plafond.
- « Compte par défaut » · « Masquer » · « Supprimer ».

### 5.3 Budget du mois (raccourci aussi depuis la vue Budget)
- Anneau + total mensuel (crayon pour le modifier) + « ≈ X €/jour ».
- Liste des catégories avec leur budget en pastille ; [tap] → modifier le montant ; cadenas = plafond strict.
- **Calcul automatique** (interrupteur) : total = somme des catégories.
- **Reconduire chaque mois** (interrupteur) : le budget est repris le mois suivant ; sinon il faut le préparer chaque mois.
- « Réinitialiser le budget ».

### 5.4 Fixes et recettes récurrentes
- Onglets : **Récurrent** (loyer, salaire, abonnements) · **Échéancier** (paiement en plusieurs fois) .
- Ligne : icône · nom · montant · jour du mois · compte ; [tap] → modifier ; `+` → nouvelle ligne.

### 5.5 Catégories
- Dépenses / Recettes, chacune avec `+`.
- Ligne : icône ronde · nom · `…` → Modifier (nom, icône, couleur) · Sous-catégories · Réordonner · Masquer · Supprimer.

### 5.6 Autres
- Masquer les montants par défaut · jour de début du mois budgétaire (1er par défaut) · rappels (« Note tes dépenses » le soir) · export / import (déjà dans l'export général) · synchro manuelle.

---

## Graphes : ce que chacun montre (et ce qu'on garde)

| Graphe | Question à laquelle il répond | Où | Décision |
|---|---|---|---|
| Jauge budget du jour | Combien je peux encore dépenser aujourd'hui ? | Budget, page A | Garder (par défaut) |
| Jauge du mois | Où j'en suis par rapport à mon budget du mois ? | Budget, page B | Garder |
| Anneau budget prévu | Comment mon budget est réparti entre catégories ? | Budget, page C | Garder |
| Tendance (courbe jour par jour) | Quels jours j'ai dépensé, et combien ? | Transactions › Stats | Garder |
| Catégories (anneau) | Où part mon argent ce mois-ci ? | Transactions › Stats | Garder |
| Par compte (« Expenses & Income Overview » de l'app copiée) | Avec quel compte / carte je dépense ? | Transactions › Stats | Garder seulement si ≥ 2 comptes |
| Actif / passif (« Asset & Liabilities ») | Quelle part de mon patrimoine est sur chaque compte ? | — | **Supprimé** : déjà dans l'encart patrimoine de Comptes |
| Courbe du solde (passé + projection) | Combien j'aurai sur ce compte dans les prochains mois ? | Fiche compte + Évolution | Garder (projection en pointillés) |
| Cascade « solde de départ → … → fin du mois » | — | — | **Supprimée** |

## Fonctions actuelles → nouvelle place

| Aujourd'hui | Demain |
|---|---|
| « Il te reste aujourd'hui » + bonus + budget réduit | Budget › page A + feuille « Aujourd'hui » |
| Argent réel / fin du mois prévue | Fiche du compte courant (carte + bloc À venir) |
| Surplus / épargne prévue | Budget › page B › feuille « Ce mois-ci » |
| Alerte découvert | Tuile du compte courant (bordure + pastille) et bloc À venir de sa fiche |
| Courbe d'argent du mois | Remplacée par la courbe du solde (style Trend) dans la fiche compte |
| Cascade des comptes (AccountLines) | Supprimée |
| Plan du mois (assistant) | Paramètres › Budget › Budget du mois + Fixes et recettes (raccourcis depuis la vue Budget) |
| Solde de départ du plan | Solde de départ / « Ajuster le solde » du compte courant |
| Encours et prochain débit des cartes | Comptes de type carte (encours, jour, compte débité) |
| Prévus non saisis (LateItems) | Budget › 1.5 |
| Avances | Budget › 1.5 + options d'une transaction |
| Barres par catégorie + détail | Budget › 1.2 / 1.3 |
| Réglages (cartes, catégories) | Paramètres › Budget |
| Bouton synchro | Automatique + Paramètres |
| Swipe = changer de mois | Flèches ‹ › ; swipe = changer de vue |

## Questions ouvertes
1. Types de comptes à garder dans §2.4 (investissement, prêts, argent prêté : utile pour toi ?).
2. Échéancier (paiement en plusieurs fois) : utile ou pas ?
3. Jusqu'où vont les projections : fin du mois, 3 mois, 12 mois ?
