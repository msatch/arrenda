# Arrendatario Express — Frontend

React + TypeScript + Vite + Material UI (MUI) single-page application for **Arrendatario Express**.
Deploys as static assets to a private S3 bucket behind CloudFront (OAC) and calls the Rust Lambdalith API under relative `/api/v1/*` routes.

## Requisitos

- Node.js 20+
- `pnpm` 9+ / 10+

## Desarrollo local

```bash
cd frontend
pnpm install
pnpm dev
```

La aplicación queda disponible en `http://localhost:5173`.
En desarrollo local, Vite redirige automáticamente `/api/*` hacia `http://127.0.0.1:8080` (backend Rust local), por lo que `VITE_API_BASE_URL` puede quedar vacío (ver `.env.example`).

## Scripts

- `pnpm dev` — Levanta el servidor de desarrollo con HMR.
- `pnpm typecheck` — Ejecuta `tsc -b --noEmit` en modo estricto.
- `pnpm test` — Ejecuta la suite de tests con Vitest + Testing Library.
- `pnpm test:watch` — Ejecuta Vitest en modo watch.
- `pnpm build` — Valida tipos y genera el bundle de producción en `dist/`.
- `pnpm preview` — Sirve localmente el contenido de `dist/`.

## Arquitectura y Superficies

- `src/theme/index.ts` — Sistema de diseño **FinTech / Legal-Tech** (inspirado en Stripe / Fintoc / Linear): superficies blancas/slate (`#FFFFFF` / `#F8FAFC`), encabezados deep navy (`#0F172A`), acento esmeralda (`#059669`), semáforo de verificación (`pass` / `amber` / `red`), tipografía `Plus Jakarta Sans` + `Inter` y cifras financieras en `tabular-nums`.
- `src/app/` — `App.tsx`, `auth.tsx` (`RequireBrokerAuth`), `providers.tsx` y `router.tsx`.
- `src/api/` — Cliente HTTP tipado (`client.ts`) y hooks/mutaciones de React Query (`auth.ts`, `brokers.ts`, `properties.ts`, `applications.ts`, `fichas.ts`, `billing.ts`, `health.ts`).
- `src/shared/` — Layouts (`BrokerLayout`, `PublicFlowLayout`), `ErrorBoundary`, DTOs alineados 1-a-1 con el backend Rust (`types/domain.ts`) y utilidades chilenas (`utils/chile.ts`: RUT Módulo 11, formato CLP/UF).
- `src/features/` — Vistas por actor:
  - `broker/`: `/login`, `/register`, `/dashboard`, `/dashboard/perfil`, `/dashboard/planes`, `/dashboard/properties/new`, `/dashboard/properties/:id`, `/dashboard/properties/:id/comparar`, `/dashboard/applications/:id` y `/checkout/:provider/:checkoutId`.
  - `applicant/`: `/p/:slug` (pre-calificación 60s), `/apply/:resumeToken` (checklist dinámico + Ley 21.719 + enlaces delegados) y `/delegate/:delegateToken` (portal aislado para Co-postulante / Aval).
  - `landlord/`: `/ficha/:shareToken` (Ficha del Postulante ejecutiva imprimible en 1 página `@media print`, desbloqueo PIN, carpeta de respaldos y decisión en 1 clic).
  - `calculator/`: `/calculadora` (herramienta pública SEO de renta 3x CLP/UF + checklist descargable).
