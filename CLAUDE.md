Workspace-wide context (data flow, domains, auth, MCP servers): see ../CLAUDE.md at workspace root.

# nq-mobile

Expo 55 / React Native app. TypeScript, React Navigation, TanStack Query, Redux/Zustand, WebRTC.

- Entry: `index.ts` → `App.tsx` → `src/app/AppRoot`
- Features: `src/features/`
- API layer: `src/api/`

Repo conventions (graphify, ponytail, frontend-design) live in `.cursor/rules/` — see:
@.cursor/rules/graphify.mdc
@.cursor/rules/ponytail.mdc
@.cursor/rules/frontend-design.mdc

Structure rules and decisions (booking-core, api layer, lint/CI gates, navigation): `docs/decisions.md`.
Before finishing: `npm run typecheck && npm run lint && npm run test:app`.

Branch: `main`
