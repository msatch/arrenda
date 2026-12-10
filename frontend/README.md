# Arrendatario Express — Frontend

React + TypeScript + Vite + Material UI (MUI) single-page application for **Arrendatario Express**.
Deploys as static assets to S3 + CloudFront and calls the backend API under `/api/v1/*`.

## Requisitos

- Node.js 20+
- `pnpm` 10+

## Desarrollo local

```bash
cd frontend
pnpm install
pnpm dev
```

La app queda disponible en `http://localhost:5173`.
En desarrollo local, Vite redirige automáticamente `/api/*` hacia `http://127.0.0.1:8080` (backend Rust local), por lo que `VITE_API_BASE_URL` puede quedar vacío (ver `.env.example`).

## Scripts

- `pnpm dev` — Levanta el servidor de desarrollo con HMR.
- `pnpm typecheck` — Ejecuta `tsc -b --noEmit` en modo estricto.
- `pnpm test` — Ejecuta los tests unitarios con Vitest + Testing Library.
- `pnpm test:watch` — Ejecuta Vitest en modo watch.
- `pnpm build` — Valida tipos y genera el bundle de producción en `dist/`.
- `pnpm preview` — Sirve localmente el contenido de `dist/`.

## Arquitectura

- `src/theme/index.ts` — Tema MUI neutral listo para inyectar tokens de diseño.
- `src/app/` — `App.tsx`, `providers.tsx` (`ThemeProvider`, `CssBaseline`, `QueryClientProvider`, `ErrorBoundary`) y `router.tsx`.
- `src/api/` — Cliente `fetch` tipado (`client.ts`) y hooks de React Query (`health.ts`).
- `src/shared/` — Layouts estructurales (`BrokerLayout`, `PublicFlowLayout`), `ErrorBoundary`, DTOs de dominio (`types/domain.ts`) y utilidades chilenas (`utils/chile.ts`).
- `src/features/` — Vistas separadas por superficie de usuario:
  - `broker/`: `/dashboard`, `/dashboard/properties/new`, `/dashboard/properties/:id`
  - `applicant/`: `/p/:slug`, `/apply/:resumeToken`, `/delegate/:delegateToken`
  - `landlord/`: `/ficha/:shareToken`

## Personalización futura del tema MUI

El diseño visual, paleta de colores y tipografía definitiva se centralizan en `src/theme/index.ts`.
Cuando el sistema de diseño esté definido, actualiza `palette`, `typography`, `shape` y `components` en ese archivo sin necesidad de refactorizar los layouts ni las rutas.
