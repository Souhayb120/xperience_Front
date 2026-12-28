# Xperience — front end

Web app of **Xperience**, a job platform for **support-function careers in Morocco** (HR, finance, legal,
purchasing, IT, marketing, quality, training, project management).

A candidate uploads a PDF CV and sees the job offers that match it, best match first. Schools follow the
matching offers of their students; the admin manages users, schools, offers and imports. UI in French.

The REST API (Spring Boot) is a separate repository: `Souhayb120/xperience`.

---

## Tech stack

- **React 19** + **Vite**, React Router
- Plain CSS (`src/styles/global.css`), Lucide icons, Recharts (admin charts)
- Fonts: Bricolage Grotesque + Manrope (`@fontsource`)
- Light mode by default, dark mode saved in `localStorage` (`xperience.theme`)

---

## Getting started

Requirements: Node.js 20+ and the backend running on `http://localhost:8081`.

```bash
npm install
npm run dev       # http://localhost:5173 ; /api is forwarded to the backend (vite.config.js), so no CORS
npm run build     # production build in dist/
npm run preview   # serve the build locally
```

### Environment variable

| Variable | Effect |
|---|---|
| `VITE_DEMO_ACCOUNTS=true` | Shows the one-click demo login buttons (always shown in `npm run dev`). Read at build time |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth client ID; the "Continuer avec Google" button is hidden when empty. Read at build time |

---

## Pages

| Path | Who | What |
|---|---|---|
| `/` | everyone | Landing page, offer counts per function |
| `/connexion`, `/inscription` | visitors | Log in / candidate sign-up (optional school code) |
| `/espace` | logged in | "Mon espace": dashboard for the role |
| `/mes-offres` | candidate | CV card, then the matching offers with score, search and filters |
| `/offres`, `/offres/:id` | candidate | All offers / one offer (link or email to apply) |
| `/stages` | candidate | Internships only |
| `/metiers` | candidate | Browse offers by function, city, contract |
| `/profil` | logged in | Profile, CV upload, school code |
| `/admin/utilisateurs`, `/admin/ecoles`, `/admin/offres`, `/admin/sites-carrieres` | admin | Users, schools, offers (import), career sites |

Candidate pages need a login: a visitor goes to `/connexion` and comes back to the same page and filters.

---

## Project structure

```
src/
 ├─ api/client.js      fetch wrapper for /api (JWT header, loading bar)
 ├─ auth/              AuthContext (token, user, role)
 ├─ components/        Layout, Offers, Browse, NotificationBell, ConfirmDialog, RequireAuth, ...
 ├─ pages/             one file per page (Landing, Login, Matches, Jobs, JobDetail, Profile, AdminPages, ...)
 └─ styles/global.css  theme and all styles
```

---

## Deploy

Hosted on **Vercel** (auto-deploy on push to `main`). `vercel.json` forwards `/api/*` to the backend on Render
(same origin, no CORS) and sends every other path to `index.html`. After changing an env var, redeploy.

