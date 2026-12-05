# DailyFiber — Implementation Plan (Part 6)

**DailyFiber** is a responsive internal field-operations web application for managing fiber repair and installation work orders, replacing an outgoing third-party SaaS tool. It handles messy legacy CSV exports deterministically, enforces workflow and technician-assignment invariants, maintains a full per-order audit log, supports both **Dispatcher** and **Technician** operational views, and presents a bright, tactile **Frutiger Aero** interface optimized for both desktop dispatch monitors and mobile field phones.

---

## 1. Resolved Product & Architecture Decisions

All key architectural and product ambiguities have been resolved upfront:

1. **Hosting & Minimal Stack (Cloudflare Pages):**
   - **Pure Static SPA:** **Vite + React 19 + TypeScript (strict)** with **Vanilla CSS** (CSS custom properties + modular stylesheets) and **Vitest** for fast domain unit tests.
   - **Zero runtime bloat:** Only `react` and `react-dom` as production dependencies. CSV parsing/serialization (RFC-4180), date normalization, state-machine validation, and audit diffing are small, pure, unit-tested TypeScript modules.
   - **Persistence:** Versioned browser `localStorage` seeded automatically on first load from `public/sample-work-orders.csv`, paired with a one-click **"Reset to Sample CSV"** action.
   - **Cloudflare Pages fit:** Builds to static `dist/` (`npm run build`) with `public/_redirects` (`/* /index.html 200`). Zero D1/KV bindings or secrets required; local setup is two commands (`npm install` and `npm run dev`), and every evaluator visiting the hosted URL gets an isolated sandbox.

2. **All "Optional" Features Promoted to Hard Requirements:**
   - **Two role views:** Header persona switcher toggling between **Dispatcher** (all work orders, full creation/assignment/editing, CSV import & export) and **Technician** (scoped strictly to the selected technician's own work orders, status updates, operational edits, and scoped CSV export).
   - **CSV Import + Rejection/Normalization Report:** Upload `.csv`, drag-and-drop, or paste CSV text (in **Merge** or **Replace** mode) and display a structured report showing accepted count, auto-cleaned warnings, and rejected rows with exact line numbers, IDs, and reasons.

3. **Dirty Sample CSV Handling Policy:**
   - **Auto-cleaned with logged warnings (accepted):**
     - Whitespace trimming and case normalization on `priority` (`medium` -> `Medium`) and `status` (`new` -> `New`, `In progress` -> `In Progress`) — fixes `WO-1002` (row 2) and `WO-1006`.
     - Missing `priority` defaulted to `Medium` with an explicit import warning — fixes `WO-1005`.
     - `MM/DD/YYYY` date parsing (`11/08/2026` -> `2026-11-08`) with strict calendar-day checks — fixes `WO-1006`.
   - **Hard-rejected with explicit diagnostic reasons:**
     - Duplicate work order ID within the CSV or colliding with existing records in Merge mode — rejects duplicate `WO-1002` on row 7.
     - `status = Completed` with no assigned technician (`assigned_to` empty) — rejects `WO-1008`.
     - `due < created` (`2026-11-05 < 2026-11-12`) — rejects `WO-1010`.
     - Missing required fields (`id`, `customer`, `town`, `issue`, `status`, `created`, `due`), invalid status/priority values, or malformed/impossible calendar dates.
   - **Initial sample outcome:** Out of the 10 sample rows, **7 load** (4 clean + 3 auto-cleaned with inspectable warnings) and **3 are rejected** (`WO-1002` duplicate, `WO-1008`, `WO-1010`), surfaced immediately via a non-intrusive **"Initial CSV Import Report"** pill in the workspace.

4. **Status State Machine & Completion Metrics:**
   - **Strict forward progression:** `New -> Scheduled -> In Progress -> Completed` (one forward step at a time; no skipping steps or moving backward).
   - **Literal cancellation rule:** Any non-cancelled work order—including `New`, `Scheduled`, `In Progress`, **and `Completed`**—can transition to `Cancelled`. `Cancelled` is terminal.
   - **Technician completion guard:** Moving to `Completed` requires a non-empty `assigned_to` technician.
   - **Past-due definition:** `due < today` (local calendar date `YYYY-MM-DD`) **and** `status NOT IN ('Completed', 'Cancelled')`.
   - **Average days open (`Completed` orders):** Uses `(latest 'Completed' audit timestamp date - created)` when completed in-app, falling back to `(due - created)` for orders imported already in `Completed` status (such as `WO-1004`: `2026-10-30 - 2026-10-28 = 2.0` days), matching Part 3's SQL rule. Orders later moved from `Completed -> Cancelled` are excluded from the `Completed` average.

---

## 2. Frutiger Aero Aesthetic & Mobile UX Specification

### Visual Language: *"Sunlit Aqua & Fiber Light"*
- **Atmospheric Nature-Tech Backdrop:** Soft sky-cyan to spring-meadow gradient (`#c5edff -> #eafbff -> #dcf6e5`) accented with lightweight inline SVG horizon waves, subtle water caustics/droplets, botanical leaf silhouettes, and crisp diagonal light streaks evoking fiber-optic light transmission.
- **Glossy & Translucent Aero Surfaces:** Frosted glass panels (`rgba(255, 255, 255, 0.74)`, `backdrop-filter: blur(16px) saturate(165%)`), luminous 1px inner white rims (`rgba(255, 255, 255, 0.9)`), soft aqua drop shadows, and upper-half specular gloss highlights on headers, cards, and modals.
- **Skeuomorphic Controls & Jewel Badges:**
  - Tactile aqua-emerald gel primary buttons with convex top shine, inner bottom luminescence, and physical `:active` press feedback.
  - Translucent liquid-glass status orbs & priority pills (`New`: sky cyan, `Scheduled`: cobalt, `In Progress`: sunlit lime-amber, `Completed`: emerald leaf, `Cancelled`: frosted slate, `Past Due`: glowing coral-ruby alert pill).
- **Readability & Contrast Guardrails:** Deep ocean-slate text (`#0c2d3e`) over bright frosted interiors (`>= 7:1` WCAG AAA contrast for primary text), avoiding low-contrast white-on-pale-cyan text. Respects `prefers-reduced-motion` for ambient water/shimmer effects.

### Mobile-First Ergonomics (`< 768px`)
- **Zero horizontal table scrolling:** Desktop (`>= 768px`) displays an Aero glass data table; mobile (`< 768px`) automatically switches to stacked, thumb-friendly **Aero Work Order Cards** with prominent ID, customer/town, due/past-due badge, assignee, and one-tap status progression / audit / edit buttons (`>= 44x44px` touch targets).
- **Compact Filter Drawer:** Sticky mobile search bar + quick status/past-due chips, with Town, Priority, and Sort controls tucked into a collapsible glass drawer displaying an active-filter count badge.
- **Bottom-Sheet Modals:** Create/Edit Work Order, Audit Log Timeline, and CSV Import Report render as centered glass dialogs on desktop and smooth, full-width slide-up bottom sheets on mobile (`font-size: 16px` minimum on all inputs to prevent iOS Safari auto-zoom on focus).

---

## 3. Proposed Project Structure

```text
DailyFiber/
├── public/
│   ├── sample-work-orders.csv     # Exact 10-row sample CSV from Assessment
│   └── _redirects                 # Cloudflare Pages SPA fallback: /* /index.html 200
├── src/
│   ├── domain/
│   │   ├── types.ts               # WorkOrder, Status, Priority, AuditEntry, ImportReport, ViewRole
│   │   ├── csv.ts                 # RFC-4180 parser & serializer (zero external deps)
│   │   ├── importer.ts            # Dirty-row normalization, validation, Merge/Replace engine
│   │   ├── workflow.ts            # Status state machine, role guards, field-diff audit builder
│   │   ├── metrics.ts             # Past-due check, status counts, avg days open, search/filter/sort
│   │   └── storage.ts             # Versioned localStorage state + sample CSV seed/reset
│   ├── domain/__tests__/          # Vitest unit tests covering all domain rules & sample CSV rows
│   ├── components/
│   │   ├── AeroBackdrop.tsx       # SVG sky/meadow horizon, water droplets & fiber-light rays
│   │   ├── TopBar.tsx             # Branding, Dispatcher/Technician switcher, Import/Export/Reset actions
│   │   ├── SummaryRibbon.tsx      # Glossy bento tiles: status counts, past-due alert, avg days open
│   │   ├── FilterToolbar.tsx      # Search, status/town/priority filters, due sort, mobile filter drawer
│   │   ├── WorkOrderList.tsx      # Responsive Aero glass table (desktop) + card stack (mobile)
│   │   ├── WorkOrderModal.tsx     # Validated Create/Edit modal (desktop) / bottom sheet (mobile)
│   │   ├── AuditDrawer.tsx        # Chronological field-level & status audit timeline per order
│   │   └── ImportModal.tsx        # CSV upload/paste, Merge/Replace toggle, warnings & rejection report
│   ├── styles/
│   │   ├── aero-tokens.css        # Palette, glass elevation, specular gradients, typography, breakpoints
│   │   └── app.css                # Component & responsive mobile/desktop layout styles
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md                      # 1-page max assessment deliverable README
```

---

## 4. Agent & Thinking Effort Allocation Summary

Each slice below is mapped to the best-fit model from the available model selector (`Gemini 4 Neon`, `Gemini 4 Hydrogen`, `Gemini 4 Carbon`, `Orchestrator`, `Claude Opus 5.5`, `Claude Sonnet 5.5`) and an explicit thinking effort (`Low`, `Medium`, `High`):

| Slice | Focus | Recommended Agent / Model | Thinking Effort | Why This Pairing |
| :--- | :--- | :--- | :--- | :--- |
| **Slice 1** | Scaffolding, Sample CSV, Types & Cloudflare Config | `Gemini 4 Neon` | **Low** | Fast, deterministic setup, config files, and core TypeScript interfaces with minimal reasoning overhead. |
| **Slice 2** | Domain Engine: Dirty CSV, Workflow, Audit & Vitest Suite | `Gemini 4 Carbon` | **High** | Concentrates every subtle data/workflow edge case and unit test; benefits from deep analytical verification. |
| **Slice 3** | Frutiger Aero Design System, SVG Art, Header & Summary UI | `Claude Sonnet 5.5` | **High** | Best-in-class CSS craftsmanship for specular gloss, glassmorphism, SVG water/nature motifs, and mobile ergonomics. |
| **Slice 4** | Work Order Explorer: Search, Filters, Sort & Mobile Cards | `Gemini 4 Hydrogen` | **Medium** | Balanced speed and UI accuracy when wiring tested selectors into responsive table/card views. |
| **Slice 5** | Validated Create/Edit Form, Role Guards & Audit Timeline | `Claude Opus 5.5` | **Medium** | Multi-constraint form interactions, role permissions, dynamic status rules, and audit timeline state flows. |
| **Slice 6** | CSV Import Studio, Rejection Report, Filtered Export & Reset | `Claude Sonnet 5.5` | **Medium** | Polished file/paste UX, clear mobile-friendly diagnostic tables for rejected/cleaned rows, and CSV download wiring. |
| **Slice 7** | End-to-End QA, Mobile/Build Verification & 1-Page `README.md` | `Gemini 4 Carbon` | **High** | Rigorous rubric audit across desktop/mobile viewports, production build check, and concise 1-page README synthesis. |

> **Optional Multi-Agent Acceleration (`Orchestrator` — `Gemini 4 Neon High`):**  
> If executing in parallel rather than slice-by-slice, use **`Orchestrator` (`High`)** right after **Slice 1** locks `src/domain/types.ts`: it can run **Slice 2** (`Gemini 4 Carbon High`, pure `src/domain/*`) and **Slice 3** (`Claude Sonnet 5.5 High`, `src/styles/*` + shell components) concurrently, and later run **Slice 5** and **Slice 6** in parallel once **Slice 4** lands.

---

## 5. Implementation Slices

### Slice 1: Project Scaffolding, Verbatim Sample CSV & Shared Domain Types
- **Agent / Model:** `Gemini 4 Neon`
- **Thinking Effort:** `Low`
- **Goal:** Stand up a clean, zero-bloat Vite + React + TypeScript + Vitest workspace ready for Cloudflare Pages deployment.
- **Tasks:**
  1. Initialize `package.json` (`dev`, `build`, `preview`, `test` scripts), `tsconfig.json` (`strict: true`), `vite.config.ts`, and `index.html` with DailyFiber title, mobile viewport meta, and clean humanist sans-serif font stack (`Plus Jakarta Sans` / `Segoe UI` / system-ui fallback).
  2. Create `public/sample-work-orders.csv` containing the exact 10 CSV rows from the assessment verbatim, and `public/_redirects` (`/* /index.html 200`) for Cloudflare Pages.
  3. Define shared TypeScript contracts in `src/domain/types.ts` (`WorkOrder`, `WorkOrderStatus`, `Priority`, `AuditEntry`, `ImportWarning`, `ImportRejection`, `ImportReport`, `RoleContext`, `FilterState`).
  4. Render a minimal placeholder shell verifying `npm run dev`, `npm run build`, and `npm test` all succeed cleanly.
- **Verification / Done Criteria:**
  - `npm install`, `npm run build`, and `npm test` complete with zero errors; `dist/sample-work-orders.csv` and `dist/_redirects` exist in build output.

---

### Slice 2: Core Domain Engine — Dirty CSV Importer, Status Workflow, Audit Log & Metrics
- **Agent / Model:** `Gemini 4 Carbon`
- **Thinking Effort:** `High`
- **Goal:** Implement and unit-test 100% of DailyFiber's data hygiene, business rules, audit logging, and summary calculations independent of React UI.
- **Tasks:**
  1. **RFC-4180 CSV module (`src/domain/csv.ts`):** Parse CSV strings into row objects with 1-based line numbers (handling quoted commas, escaped `""`, CRLF/LF, BOM, trailing blank lines) and serialize filtered `WorkOrder[]` back to valid CSV.
  2. **Dirty-data importer (`src/domain/importer.ts`):**
     - Normalize `priority` (`low|medium|high` -> `Low|Medium|High`; empty -> `Medium` with warning) and `status` (`new|scheduled|in progress|completed|cancelled` -> canonical casing).
     - Parse `YYYY-MM-DD` and `MM/DD/YYYY` dates strictly (verifying real month/day bounds so invalid dates like `02/30/2026` fail cleanly) and record a warning when reformatting `MM/DD/YYYY` to ISO `YYYY-MM-DD`.
     - Reject rows with missing required fields (`id`, `customer`, `town`, `issue`, `status`, `created`, `due`), duplicate `id` (within file or against existing IDs in `merge` mode), `status === 'Completed'` without `assignedTo`, or `due < created`.
     - Support both `merge` (add valid new IDs, reject colliding IDs) and `replace` (fresh dataset from uploaded CSV) import modes.
  3. **Workflow & audit engine (`src/domain/workflow.ts`):**
     - `getAllowedNextStatuses(currentStatus, hasAssignee)` returning legal transitions: forward step (`New -> Scheduled -> In Progress -> Completed`, gating `Completed` on `Boolean(assignedTo.trim())`) plus `Cancelled` from *any* non-`Cancelled` status (including `Completed -> Cancelled`).
     - `applyWorkOrderUpdate(prev, patch, actor, nowIso)` validating invariants and emitting one `AuditEntry` per changed field (`status`, `assignedTo`, `priority`, `due`, `customer`, `town`, `issue`) with `oldValue`, `newValue`, `changedAt`, and `actor`.
  4. **Metrics & query selectors (`src/domain/metrics.ts`):**
     - `isPastDue(order, todayIso)`: `order.due < todayIso && order.status !== 'Completed' && order.status !== 'Cancelled'`.
     - `computeSummary(orders, auditByOrderId, todayIso)`: count per status, past-due count, and average days open for orders currently in `Completed` status (`latest 'Completed' audit date - created`, else `due - created`).
     - `selectVisibleWorkOrders(orders, roleContext, filters)`: enforces Technician visibility (`order.assignedTo === roleContext.technicianName`), case-insensitive search, `status`/`town`/`priority`/past-due filters, and `due` date sorting.
  5. **Storage module (`src/domain/storage.ts`):** Load/save state + latest initial `ImportReport` in `localStorage`, seeding from `sample-work-orders.csv` on first boot and supporting full reset.
  6. **Vitest suite (`src/domain/__tests__/`):** Assert exact behavior on the 10-row sample CSV (7 accepted, 3 warnings on `WO-1002`/`WO-1005`/`WO-1006`, 3 rejections on `WO-1002` dup/`WO-1008`/`WO-1010`), forward-only transitions, `Completed -> Cancelled` behavior, technician guard on `Completed`, audit entry generation, and days-open calculation.
- **Verification / Done Criteria:**
  - `npm test` passes all unit tests covering sample CSV anomalies, status transitions, audit diffs, role scoping, and summary math.

---

### Slice 3: Frutiger Aero Design System, Nature-Tech Backdrop, Header Role Switcher & Summary Bento
- **Agent / Model:** `Claude Sonnet 5.5`
- **Thinking Effort:** `High`
- **Goal:** Establish the visual identity, tactile Frutiger Aero styling, responsive shell, Dispatcher/Technician switcher, and live summary cards.
- **Tasks:**
  1. Author `src/styles/aero-tokens.css` and `src/styles/app.css`: sky-aqua-emerald gradients, frosted glass panels with specular top highlights, skeuomorphic gel buttons, glowing status/priority pills, focus-visible rings, and mobile/tablet/desktop breakpoints.
  2. Build `AeroBackdrop.tsx`: lightweight decorative SVG nature-tech scenery (horizon hills, water-droplet bokeh, subtle fiber-optic light arcs, crisp leaf motif in brand mark).
  3. Build `TopBar.tsx`:
     - **DailyFiber** glossy emblem + subtitle.
     - **Role View Switcher:** Tactile segmented toggle (`Dispatcher` | `Technician`) plus technician picker dropdown (auto-populated from known technicians `T. Nguyen`, `D. Ortiz`, and any newly added technician) when in `Technician` mode.
     - Primary action triggers (`+ New Work Order`, `Import CSV`, `Export CSV`, `Reset Sample`). In `Technician` mode, hide/disable Dispatcher-only actions (`+ New Work Order`, `Import CSV`) with clear role context.
  4. Build `SummaryRibbon.tsx`: Glossy Aero glass bento strip showing counts for all 5 statuses (`New`, `Scheduled`, `In Progress`, `Completed`, `Cancelled`), highlighted **Past Due** beacon tile, and **Avg Days Open (Completed)** tile (scoped appropriately to the active view, with clickable status/past-due tiles acting as quick filter shortcuts).
- **Verification / Done Criteria:**
  - App renders seeded sample data metrics accurately on both `1440px` desktop and `390px` mobile viewports with unmistakable Frutiger Aero glass/gloss styling and legible contrast.

---

### Slice 4: Work Order Explorer — Search, Filters, Due-Date Sort, Desktop Glass Table & Mobile Cards
- **Agent / Model:** `Gemini 4 Hydrogen`
- **Thinking Effort:** `Medium`
- **Goal:** Deliver fast, intuitive browsing, searching, filtering, sorting, and quick status actions across desktop and mobile.
- **Tasks:**
  1. Build `FilterToolbar.tsx`:
     - Instant search input (`id`, `customer`, `town`, `issue`, `assigned_to`).
     - Dropdown/pill filters for `Status`, `Town` (dynamically derived from loaded orders), `Priority`, and a `"Past Due Only"` toggle, plus `Sort by Due Date` (`Soonest -> Latest` / `Latest -> Soonest` / `Unsorted`) and `"Clear Filters"` reset.
     - Responsive mobile collapse: keep search + quick status/past-due pills accessible at top, collapsing secondary filters into a frosted slide-down drawer with active-filter count badge.
  2. Build `WorkOrderList.tsx`:
     - **Desktop (`>= 768px`):** Frosted Aero glass table with sticky translucent header, past-due coral highlight badge + days-overdue callout on overdue open rows, status & priority gel pills, inline quick next-status button, `Edit` button, and `Audit Log (N)` trigger.
     - **Mobile (`< 768px`):** Tactile glass card list with clear hierarchy, zero horizontal scrolling, and full-width touch action bar per card.
     - Thoughtful empty states when filters match zero rows or when a selected technician has zero assigned orders.
- **Verification / Done Criteria:**
  - Searching, filtering by status/town/priority, sorting by due date, past-due flagging, and switching between `Dispatcher` and `Technician` (`T. Nguyen` vs. `D. Ortiz`) update the list and counts instantaneously on desktop and mobile.

---

### Slice 5: Validated Create/Edit Modal, Status Flow Enforcement & Per-Order Audit Log Timeline
- **Agent / Model:** `Claude Opus 5.5`
- **Thinking Effort:** `Medium`
- **Goal:** Complete the interactive CRUD lifecycle, enforce all workflow/assignment rules in forms and quick actions, and display rich per-order audit history.
- **Tasks:**
  1. Build `WorkOrderModal.tsx` (centered glass modal on desktop, slide-up bottom sheet on mobile):
     - **Create mode (Dispatcher):** Pre-fills next sequential ID (e.g., `WO-1011`, editable with duplicate check), defaults `created` to today and `status` to `New` (or allowed initial status), offers datalist/autocomplete of existing towns & technicians while allowing new names, and validates required fields + `due >= created`.
     - **Edit mode (Dispatcher & assigned Technician):**
       - Status selector renders *only* valid target statuses (`current`, next forward step, and `Cancelled` from any status including `Completed`).
       - Disables/blocks `Completed` with a clear inline helper (`"Assign a technician before marking Completed"`) until `assigned_to` is populated.
       - In `Technician` view, locks `assigned_to` reassignment while permitting status updates and field notes/issue updates on the technician's own orders.
  2. Build `AuditDrawer.tsx` (glass side-drawer on desktop, bottom sheet on mobile):
     - Displays work order summary header + chronological timeline of every recorded event (initial CSV import + any auto-clean notes, field edits showing `field: old -> new`, status transitions, actor name/role, and formatted timestamp).
- **Verification / Done Criteria:**
  - Every field edit and status change appends accurate `old -> new` audit entries; illegal status jumps, unassigned completions, and `due < created` edits are prevented both in UI controls and domain validation; cancelling a `Completed` order logs `'Completed' -> 'Cancelled'` and updates summary metrics immediately.

---

### Slice 6: CSV Import Studio (Rejected & Cleaned Row Report), Filtered CSV Export & Reset
- **Agent / Model:** `Claude Sonnet 5.5`
- **Thinking Effort:** `Medium`
- **Goal:** Surface transparent dirty-data diagnostics for both the initial sample load and new CSV uploads, plus one-click filtered CSV export.
- **Tasks:**
  1. Add a dismissible/reopenable **Initial Sample Import Summary Pill** above the workspace (`"Sample CSV loaded: 7 orders imported (3 auto-cleaned), 3 rows rejected — Inspect Report"`) opening the full diagnostic breakdown of `sample-work-orders.csv`.
  2. Build `ImportModal.tsx`:
     - File picker (`.csv`), drag-and-drop dropzone, and raw CSV textarea paste tab.
     - Mode toggle: **Merge into current list** (default; rejects colliding IDs) vs. **Replace entire list**.
     - Post-import **Diagnostic Report View** with three clear glass sections:
       - Summary counters (`Accepted`, `Auto-Cleaned Warnings`, `Rejected`).
       - **Rejected Rows** list/cards showing CSV row number, `id` (if present), offending values, and exact human-readable rejection reason.
       - **Auto-Cleaned Warnings** list showing row number, `id`, and exact normalization applied (e.g., `WO-1005: Blank priority defaulted to 'Medium'`, `WO-1006: Due date '11/08/2026' normalized to '2026-11-08'`).
  3. Wire **Export Filtered CSV** in `TopBar.tsx` / `FilterToolbar.tsx`: serializes the exact currently visible (role-scoped, searched, filtered, sorted) work orders via `csv.ts` and triggers browser download (`dailyfiber-export-YYYY-MM-DD.csv`).
  4. Wire **Reset to Sample CSV** with lightweight confirmation dialog restoring initial seeded state and initial import report.
- **Verification / Done Criteria:**
  - Uploading a messy CSV displays every rejected row and reason accurately; exporting after filtering downloads a valid CSV matching only the visible rows; resetting cleanly restores the initial 7-loaded / 3-rejected sample state.

---

### Slice 7: End-to-End QA, Mobile Polish, Cloudflare Pages Build Check & 1-Page `README.md`
- **Agent / Model:** `Gemini 4 Carbon`
- **Thinking Effort:** `High`
- **Goal:** Verify every Part 6 grading criterion end-to-end across desktop and mobile, validate Cloudflare Pages static artifacts, and author a crisp 1-page `README.md`.
- **Tasks:**
  1. Run full test and production build checks (`npm test`, `npm run build`, `npm run preview`).
  2. Perform visual and interactive QA at desktop (`1440x900`) and mobile (`390x844` / `360x800`) viewports:
     - Verify all 7 core + 2 promoted-optional features end-to-end.
     - Verify mobile cards, bottom sheets, filter drawer, touch target sizes (`>= 44px`), `>= 16px` mobile form font sizes, keyboard `Escape` / focus behavior, and WCAG contrast across Aero glass cards and badges.
  3. Write `README.md` (**strictly <= 1 page**, ~350–450 words) covering everything required by the assessment (the assumptions made; what worked and what did not; how you used AI, including what you asked for and anything you changed or rejected; and what you would check or fix before this ran on real customer data):
     - **Quick Start & Cloudflare Pages Deploy:** Exact 2-command local run (`npm install`, `npm run dev`) + build settings (`npm run build`, output directory `dist`).
     - **Assumptions & Dirty-CSV Rules:** Summary of auto-normalizations (`WO-1002`, `WO-1005` -> `Medium`, `WO-1006`) vs. hard rejections (`WO-1002` duplicate, `WO-1008` Completed without tech, `WO-1010` due < created), status flow (`Completed -> Cancelled` allowed), and days-open fallback (`audit completion date`, else `due`).
     - **What Works & Current Scope:** Full feature checklist + transparent note that state lives in browser `localStorage` without backend auth.
     - **How AI Was Used:** Models/efforts used per slice, what was asked, what was accepted, and what was changed or rejected during review.
     - **Production Readiness Checklist (Before Real Customer Data):** Server-side session auth + RBAC/IDOR enforcement (per Parts 1–2), durable transactional DB (Postgres/Cloudflare D1) with append-only server-stamped audit logs, PII protection/redaction & HTTPS-only cookies/CSRF, and idempotent CSV/API ingestion with rate limiting.
- **Verification / Done Criteria:**
  - Zero TypeScript, Vitest, or Vite build warnings/errors; responsive desktop & mobile flows verified; `README.md` fits cleanly on one page and addresses every prompt item in the assessment.
