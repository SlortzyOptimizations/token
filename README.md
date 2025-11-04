# Fortnite Tokens Training Platform (Discord MVP)

Plateforme d'entraînement compétitif Fortnite basée sur un bot Discord, avec économie interne de tokens, escrow, gestion de matchs et traçabilité complète. Pensée pour évoluer vers un modèle Play-to-Earn avec intégration site web et paiements.

## Architecture

- **Bot Discord** (`src/bot.js`)
  - Gestion des wallets, défis, acceptation, annulation.
  - Escrow automatisé, règlement 80/20, litiges, leaderboard, historique.
  - Salons privés par match, accès staff, journaux détaillés.
- **MongoDB**
  - Collections `users`, `matches`, `transactions`.
  - Soldes séparés (`available`, `escrow`), statistiques, suivi des frais.
- **Services** (`src/services/*`)
  - `economy`: invariants wallets, écritures atomiques, logging transactions.
  - `match`: orchestration salons, états du match, confirmations.
- **Futur** : API REST/GraphQL + site (gestion compte, stats, dépôts/retraits).

## Prise en main

1. Copier `.env.example` vers `.env` puis compléter :
   - `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `GUILD_ID` (guild de dev recommandée),
   - `MONGODB_URI`,
   - `FEE_RATE` (par défaut 0.2 ? 20 % de frais plateforme),
   - `STAFF_ROLE_ID` (rôle modérateur arbitre),
   - `MATCH_CATEGORY_NAME` (optionnel, catégorie Discord pour les salons de matchs).
2. Installer les dépendances : `npm install`.
3. Enregistrer les commandes slash (guild) : `npm run register`.
4. Lancer le bot : `npm run start` (ou `npm run dev` pour auto-reload).

> Pense à activer les intents **Guilds**, **Guild Members**, **Message Content** sur le portail Discord Developer.

## Commandes clés

- `/balance` : affiche le solde disponible et bloqué.
- `/challenge @joueur mise` : défie un adversaire, verrouille ta mise, crée un salon privé.
- `/accept` / `/cancel` : accepte ou annule depuis le salon du match.
- `/report gagnant=me|opponent` + `/confirm ok=true|false` : déclaration du vainqueur, double validation.
- `/leaderboard` : top joueurs par gains nets.
- `/history` : 10 derniers matchs d’un joueur (réponse éphémère).
- `/admin_credit` & `/admin_debit` : commandes staff pour ajuster les soldes.

## Économie (configurable)

- Deux joueurs misent `S` chacun.
- Gagnant récupère `S` (mise remboursée) + `(1 - fee) * S`.
- Perdant perd `S`. La plateforme prélève `fee * S`.
- Exemple avec `fee = 0.2` : mise 10 ? gagnant 18, perdant -10, plateforme +2.
- Les frais alimentent un compte spécial `platform` (changeable).

## Base de données

- `users`: `discordId`, `wallet.available`, `wallet.escrow`, `stats` (wins/losses/net/volume), `flags`.
- `matches`: états `pending` ? `accepted` ? `awaiting_confirmation` ? `completed`/`disputed`/`cancelled`, `logs`, `payouts`.
- `transactions`: journal détaillé (`credit`, `escrow_lock`, `payout`, `fee`, `refund`...).

## Déploiement & Hébergement

- **Local** : `npm start` avec MongoDB local ou Docker (`docker-compose up -d`).
- **Hébergement économique** :
  1. Railway (bot + MongoDB) — gratuit avec veille auto, idéal MVP.
  2. Render (Web Service + Mongo géré) — ~7?$/mois, stable.
  3. Fly.io (Docker global + volume persistant Mongo) — ~5?€/mois.
  4. VPS (Hetzner CX22, OVH SSD) — ~5-6?€/mois, Docker Compose + backups.
  5. MongoDB Atlas M0 (gratuit) + bot sur Railway/Render pour dissocier stockage/compute.
- Surveiller la consommation CPU/RAM des plans gratuits et prévoir alertes (BetterStack/Healthchecks).
- Sauvegardes Mongo régulières (`mongodump`) et export `transactions` pour audit.

## Roadmap d’évolution

1. **Commandes staff supplémentaires** (`/resolve`, `/refund`) pour arbitrage.
2. **API REST** (Express + JWT Discord OAuth2) afin d’exposer stats, soldes, classement.
3. **Site web** (Next.js) : tableau de bord joueurs, dépôts Stripe/PayPal, espace communauté.
4. **Retraits & conformité** : KYC, lutte anti-blanchiment, gestion fiscale selon juridictions.
5. **Anti-fraude avancée** : détection multi-compte, scoring de risque, intégration replay/capture obligatoire.
6. **Play-to-Earn** : conversion tokens ? monnaie fiat, marketplace interne, tournois sponsorisés.

## Tests rapides

1. Staff crédite : `/admin_credit @joueur 100`.
2. Joueur A `/challenge @joueurB 10`.
3. Joueur B `/accept`.
4. Après match ? `/report gagnant=me` (joueur A) puis `/confirm ok=true` (joueur B).
5. Vérifier : `/balance`, `/leaderboard`, collection `transactions`.

## Contributions

- Node.js = 20 recommandé.
- Respecter l’ESLint/Prettier (à ajouter selon préférence).
- Tests automatisés (Jest) à planifier pour services `economy` et `match`.
- Toute modification sur l’économie doit préserver les invariants (soldes jamais négatifs, logs cohérents).
