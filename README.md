# MyEFREI Grades 📚

Application web (et PWA installable) de suivi des notes, statistiques de promo, simulation de moyenne et aide à la mobilité pour les étudiants **EFREI**.

## Fonctionnalités

### Pour les Étudiants
- 🏠 **Tableau de bord personnalisé (`/`)** : vue d'ensemble immédiate de la moyenne, des ECTS validés, du rang estimé, de la progression par UE face à la promo, des points forts/à renforcer et des nouvelles notes publiées par la promo.
- 📊 **Gestion complète des notes (`/grades`)** :
  - Support multi-parcours et multi-années (ex: P1 → P2 → I1, affichage automatique `S1`/`S2`, `S3`/`S4`, `S5`/`S6`…).
  - Calcul automatique des moyennes par sous-notes, évaluation, module, UE et semestre + suivi des ECTS.
  - ⚡ **Import rapide par copier-coller MyEFREI** : `Cmd/Ctrl + A` → `Cmd/Ctrl + C` depuis la page Notes MyEFREI, matching automatique des modules/évaluations et écran de prévisualisation avant import.
  - 🧪 **Simulateur What-If & Calculateur d'objectifs** : teste librement des scénarios sans toucher à tes vraies notes, calcule la note uniforme requise pour atteindre une moyenne cible ou un rang (*Top 50% / 25% / 15% / 10 / 3*), identifie les UEs à rattraper pour débloquer les ECTS.
  - 📄 **Export PDF & Carte « Bilan de semestre » (PNG)** : relevé académique imprimable en PDF et carte visuelle partageable (avec option de masquage de la moyenne exacte et thème clair/sombre).
  - ⌨️ **Saisie rapide** : raccourcis `Cmd/Ctrl + S` pour enregistrer, touche `Entrée` pour passer à la note suivante, et notifications toast modernes.
- 📈 **Statistiques avancées & Classements fiabilisés (`/statistics`)** :
  - Comparaison par **Groupe**, **Spécialité**, **Filière** et **Cursus** avec sélection automatique du dernier semestre actif.
  - **Histogramme de distribution** de la promo (ta tranche mise en avant, Q1, médiane, Q3, seuil Top 10%).
  - **Profil Radar** par UE/matière (toi vs moyenne groupe vs max), comparaison par matière et **courbe d'évolution multi-semestres**.
  - 🛡️ **Système de fiabilité & anti-triche** : contrôle automatique de complétion sur les notes publiées, détection d'anomalies statistiques et signalement anonyme avec file de modération.
- 🌍 **Simulateur de Mobilité & Vœux ING1 (`/mobility`)** :
  - Choix d'orientation (Classique / Apprentissage), classement des vœux S5, estimation des chances par destination, recherche par pays/ville/université, filtres par probabilité d'accès et tri dynamique.
- 📱 **PWA installable** : ajoutable sur l'écran d'accueil mobile/desktop comme une application native.
- 🔐 **Authentification sécurisée** via OAuth Google (NextAuth.js).

### Pour les Administrateurs (`/admin`)
- 🛠️ **Templates d'année académique** : création, édition, versioning automatique et synchronisation vers les étudiants (structure complète `UE → Modules → Évaluations`).
- 🛡️ **Modération des classements (`/admin/ranking-moderation`)** : traitement des signalements anonymes, vérification/exclusion de profils suspects.
- 🏆 **Classements officiels jury** : import et gestion des classements officiels par parcours.
- 👥 **Gestion des utilisateurs** et rôles administrateurs.

## Stack Technique

- **Framework** : Next.js 16 (App Router, React 19, TypeScript)
- **UI & Charts** : shadcn/ui (Radix UI), Tailwind CSS v4, Lucide Icons, Recharts
- **Auth** : NextAuth.js (Google OAuth + MongoDB Adapter)
- **Base de données** : MongoDB (pool optimisé + index automatiques)
- **Emails & Monitoring** : Resend, New Relic (optionnel)

## Installation

```bash
# Cloner le repo
git clone https://github.com/FrostBreker/myefrei-grades.git
cd myefrei-grades

# Installer les dépendances
npm install

# Configurer les variables d'environnement
cp .env.example .env
# Remplir les variables dans .env

# Lancer en développement
npm run dev
```

## Variables d'Environnement

```env
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NEXTAUTH_URL="http://localhost:3000"
NEXT_PUBLIC_BASE_URL="http://localhost:3000"
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
MONGODB_URI=""
NEXTAUTH_SECRET=""

# New Relic (optionnel)
ENABLE_NEW_RELIC="false"
NEW_RELIC_APP_NAME="myEfreiGrades-Dev"
NEW_RELIC_LICENSE_KEY=""

# Resend (emails de vérification)
RESEND_API_KEY=""
```

## Structure du Projet

```text
app/
├── admin/                  # Templates d'année, utilisateurs, modération classements, jury
├── api/                    # Routes API (grades, stats, cohort-distribution, mobility, admin, auth)
├── changelogs/             # Historique des mises à jour
├── components/
│   ├── dialogs/            # Modales parcours & profil
│   ├── grades/             # Onglets semestres, What-If, Import MyEFREI, Export PDF/PNG
│   ├── main_components/    # Navbar, Footer
│   ├── mobility/           # Graphiques demande mobilité
│   ├── pages/              # Dashboard, GradesPage, SemesterGradesEditor, StatisticsPage, MobilityPage...
│   ├── statistics/         # Histogramme distribution, Radar UE, Évolution multi-semestres, Leaderboards
│   └── ui/                 # ToastProvider
├── grades/                 # Gestion des notes & simulateur
├── lib/
│   ├── db/                 # Index MongoDB automatiques
│   ├── grades/             # Calculs moyennes, What-If, parser MyEFREI, services
│   ├── mobility/           # Moteur de simulation mobilité
│   ├── stats/              # Classements, fiabilité/anti-triche, distributions
│   └── user/               # Session, auth centralisée (React.cache), préférences
├── mobility/               # Mobilité internationale & vœux ING1
├── profile/                # Profil étudiant
├── settings/               # Paramètres & confidentialité
├── setup/                  # Onboarding premier parcours
├── statistics/             # Statistiques & classements de promo
└── manifest.ts             # Manifest PWA
```

## Développement

```bash
npm run dev      # Serveur de développement
npx tsc --noEmit # Vérification TypeScript
npm run lint     # Vérification ESLint (0 erreur, 0 warning)
npm run build    # Build production
npm run start    # Démarrage production
```

## License

Projet personnel — Tous droits réservés.
