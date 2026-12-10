# VaultMatch AI — Privacy-First 4-Agent Lost & Found Platform

VaultMatch AI is a full-stack TypeScript monorepo built around a **Blind-Match & AI Gatekeeper** 4-Agent architecture for educational institutions, transit/retail hubs, and large events.

## Architecture
- `/client`: React 18 + Vite + Tailwind CSS + Leaflet / Google Maps + `qrcode.react` (WCAG 2.1 AA)
- `/server`: Node.js + Express + TypeScript + Zod + Multer + Helmet + JWT + `@google/genai`
- `/shared`: Drizzle ORM PostgreSQL schema, Zero-Knowledge DTO security mappers, and 4-Agent domain engines
- `/api/index.ts` & `vercel.json`: Production Vercel Serverless + Static CDN configuration

## Local Development
```bash
npm install
cp .env.example .env
npm run dev
```
- Frontend (Vite): `http://localhost:5173`
- Backend (Express API): `http://localhost:4000`
- Production Single-Server Start: `npm run build && npm start`

## Verification Commands
```bash
npm run typecheck   # Strict tsc --noEmit across shared, server, client & api
npm test            # Vitest unit, API integration, Vercel handler & A11y tests
npm run build       # Vite production client + TypeScript server compilation
npm run db:seed     # Idempotent database seeding
```

## Deploy to Vercel
1. Push this repository to GitHub (`https://github.com/nihal99/ValutMatch-2.0.git`).
2. Open [Vercel Dashboard](https://vercel.com/new) and import `nihal99/ValutMatch-2.0`.
3. Vercel automatically reads `vercel.json`:
   - **Build Command:** `npm run build:client`
   - **Output Directory:** `dist/client`
   - **API Rewrites:** `/api/(.*)` -> `/api/index`
4. Add your **Environment Variables** in Vercel Project Settings:
   - `JWT_SECRET`: strong 64-char random secret
   - `GEMINI_API_KEY`: Google Gemini API key (optional; simulation engine runs automatically if omitted)
   - `DATABASE_URL`: PostgreSQL connection string (e.g. Neon / Supabase Postgres for persistent storage across serverless invocations)
   - `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`: optional for Google OAuth
   - `VITE_GOOGLE_MAPS_API_KEY`: optional for Google Maps Embed API view
5. Click **Deploy**.
