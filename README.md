# OpeningMap — Chess Openings Trainer

An interactive chess opening trainer built to help you learn openings by playing their moves on the board, understanding the strategic plan behind each move, exploring variation trees, and drilling lines with spaced repetition.

## Features

- **Curated Repertoire (34 Openings · 91 Lines)**: 16 White and 18 Black courses organized by `1.e4` and `1.d4 & Flank` structures with move-by-move plans and intent arrows.
- **Full Lichess Opening Library (134 Families · 3,865 Lines)**: Search and filter the public-domain (CC0) ECO `A00–E99` opening database by name, alias, ECO code, or side, and launch any line directly in the trainer.
- **Three Training Modes**:
  - **Learn**: Guided play with move arrows, step-by-step navigation, and position notes.
  - **Practice**: Test lines from memory with a two-attempt grace window before revealing the answer.
  - **Drill**: Mixed practice prioritizing weak and due lines.
- **Keyboard-Friendly**: Play moves via algebraic notation input (e.g. `Nf3`, `O-O`) or use shortcuts (`H` hint, `F` flip board, `R` restart with undo, `←`/`→` step).
- **Spaced Repetition & Activity Tracking**: SM-2 review queue (`1 → 3 → 7 → 14 → 30` days), 12-week practice heatmap, and streak tracking.
- **Google Sign-In & Turso Cloud Sync**: Optional Google OAuth 2.0 sign-in that merges and syncs player progress, activity logs, and preferences to a Turso (`libSQL`) database, with seamless local-only `localStorage` fallback.
- **Live Master Statistics (Optional)**: Cached Lichess Opening Explorer win/draw/loss bars via `/api/explorer` when `LICHESS_TOKEN` is configured.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `chess.js`, `react-chessboard`, `lucide-react`
- **Backend**: Express, `google-auth-library`, `@libsql/client` (Turso)
- **Deployment**: Local Node (`tsx server.ts`) or Vercel Serverless (`vercel.json` + `api/index.ts`)

## Run Locally

**Prerequisites**: Node.js 20+

1. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
2. Copy `.env.example` to `.env` and fill in any optional/cloud credentials:
   ```bash
   cp .env.example .env
   ```
   - `TURSO_DATABASE_URL` & `TURSO_AUTH_TOKEN` — for Turso cloud persistence
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET` — for Google Sign-In (redirect URI: `http://localhost:3000/api/auth/google/callback`)
   - `LICHESS_TOKEN` — optional personal token for live Opening Explorer stats
3. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` — Start Express + Vite dev server on port `3000`
- `npm run build` — Build production client bundle into `dist/`
- `npm run start` — Run production Express server serving `dist/`
- `npm run lint` — Type-check with `tsc --noEmit`
- `npx tsx --test src/chess/*.test.ts` — Run chess, SM-2, and opening library tests

## Deploying to Vercel

This repository includes `vercel.json` and `api/index.ts` to run the frontend from `dist/` and all `/api/*` routes as Vercel serverless functions:

1. Import the repository in Vercel.
2. Add your environment variables (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `APP_URL`, and optional `LICHESS_TOKEN`).
3. Add `https://<your-project>.vercel.app` and `https://<your-project>.vercel.app/api/auth/google/callback` to your Google Cloud OAuth client, then redeploy.
