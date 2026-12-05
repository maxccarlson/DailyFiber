# DailyFiber — Field Operations Work Orders

Responsive React 19 + TypeScript + Vite SPA for fiber repair and installation work orders across desktop dispatch consoles and mobile field phones.

## Quick Start & Deploy

- **Local:** `npm install` then `npm run dev` (`npm test` runs 47 Vitest checks).

- **Live deployment:** dailyfiber.pages.dev

## Assumptions & Dirty-CSV Rules

- **Auto-cleaned with warnings (3 sample rows):** Normalizes `priority`/`status` casing (`WO-1002`: `medium`/`new`; `WO-1006`: `In progress`), defaults blank `priority` to `Medium` (`WO-1005`), and converts validated `MM/DD/YYYY` dates to `YYYY-MM-DD` (`WO-1006`: `11/08/2026` → `2026-11-08`).
- **Hard-rejected with diagnostics (3 sample rows):** Rejects duplicate IDs (`WO-1002` row 7, or existing IDs in Merge mode), `Completed` rows without `assigned_to` (`WO-1008`), `due < created` (`WO-1010`), missing required fields, invalid enums, or impossible calendar dates. Initial seed loads **7 of 10** rows with an inspectable report.
- **Workflow & metrics:** Enforces one-step progression (`New → Scheduled → In Progress → Completed`, requiring an assignee for `Completed`). Any non-cancelled state—including `Completed`—can move to terminal `Cancelled`. Open orders (`status ∉ {Completed, Cancelled}`) with `due < today` are **Past Due**. **Avg Days Open** uses `(latest 'Completed' audit date − created)`, else `(due − created)` (`WO-1004` = `2.0` days), excluding cancelled orders.

## What Worked & What Did Not

- **Worked:** Dirty CSV import studio (upload/drag-drop/paste, Merge/Replace, warning & rejection report), **Dispatcher** vs. **Technician** views, search/filters/due-date sort, validated create/edit modals, field-diff audit log, filtered CSV export, sample reset, and responsive Aero glass desktop table + mobile cards/bottom sheets (`>= 44px` targets, `16px` inputs).
- **Did not / limits:** State persists in browser `localStorage` with a UI role switcher rather than multi-user sync or real auth; QA paired `vite preview` verification with programmatic Vitest workflow, mobile CSS, and WCAG contrast checks when Chrome remote debugging was closed.

## How AI Was Used

- **Asked & accepted:** Built 7 slices across targeted models: scaffolding (`Gemini 4 Neon`), domain/CSV/workflow engine + tests and QA (`Gemini 4 Carbon` High), Frutiger Aero CSS & CSV studio (`Claude Sonnet 5.5`), explorer views (`Gemini 4 Hydrogen`), and modals/audit drawer (`Claude Opus 5.5`).
- **Changed or rejected:** Rejected external CSV/date/UI packages for zero-dependency modules; rejected blocking `Completed → Cancelled` so cancellation matches the spec while updating completed averages; darkened pale gel-button stops (`--gel-primary-bg`) and muted text tokens for WCAG contrast

## Before Running on Real Customer Data

1. **Server Auth & RBAC/IDOR:** OIDC/SSO sessions (`HttpOnly`/`Secure`/`SameSite` cookies, CSRF) and server-enforced technician scoping.
2. **Transactional DB & Audit:** Postgres or Cloudflare D1 with optimistic locking and append-only, server-stamped audit logs tied to verified user IDs.
3. **PII & Ingestion Hardening:** Customer PII redaction, CSP/TLS headers, server-side CSV size/row caps, idempotent imports, and rate limiting.
