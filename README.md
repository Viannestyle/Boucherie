# Boucherie Congelée POS — Gestion 100 % Offline (Congo-Brazzaville)

Application web locale et 100 % hors-ligne pour la gestion d'une boucherie de produits congelés (cartons, détail, sachets) en Francs CFA (`XAF` / `FCFA`), avec **SQLite** comme unique base de données et génération de rapports PDF de clôture journalière.

## Stack technique

- **Backend** : Node.js + Express
- **Base de données** : SQLite via `better-sqlite3` (`./data/boucherie.db` créé et initialisé automatiquement)
- **PDF** : `pdfkit` (génération 100 % locale sans internet ni navigateur headless)
- **Frontend** : HTML / CSS / JS natif, thème sombre tactile, zéro dépendance CDN externe

## Installation & Lancement en local (sans internet après installation)

1. Installer les dépendances (une seule fois avec connexion) :
   ```bash
   npm install
   ```

2. Initialiser la base SQLite (optionnel, fait automatiquement au démarrage) :
   ```bash
   npm run init
   ```

3. Démarrer le serveur local :
   ```bash
   npm start
   ```

4. Ouvrir le navigateur sur :
   `http://localhost:3000`

> Une fois `node_modules` installé, l'application fonctionne **100 % sans connexion internet** (idéal pour les coupures réseau au comptoir).

## Fonctionnalités principales

- **Vente express** : grille tactile produits & formats (`Carton entier`, `1 kg`, `0,5 kg`, `Sachet`), calcul instantané, boutons billets FCFA (`Exact`, `5 000`, `10 000`, `20 000`), affichage géant de la monnaie à rendre, paiements `Cash`, `MoMo`, `Mixte` et `Crédit client`, décrémentation automatique du stock.
- **Entrées & Fins de cartons** : ajout rapide (`+5`, `+10`, `+20` cartons) par chambre froide, déclaration de cartons finis et pertes de dégivrage/givre.
- **Mes Prix** : modification directe des tarifs par le gérant (PIN par défaut : `1234`, désactivable) avec historisation complète dans `price_history`.
- **Tableau de bord & Clôture** : suivi temps réel de la journée, fond de caisse du matin, calcul automatique d'écart, et génération d'un **PDF de clôture journalière** avec numéro séquentiel `#N` et empreinte **SHA-256** de contrôle.
