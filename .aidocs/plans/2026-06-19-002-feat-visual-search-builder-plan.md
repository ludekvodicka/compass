---
title: Visual search builder in the query bar (Compass fork)
type: feat
status: active
date: 2026-06-19
depth: deep
deepened: 2026-06-19
origin: User request via /pp:plan (Czech) — add a magnifying-glass search-builder popup next to the query-bar history icon, with column/value/exact rows, AND/OR, Search→Find, Clear, and a persisted history tab
---

# Visual search builder in the query bar

## Overview

Add a second icon (magnifying glass) to the Documents query-bar toolbar, next to the existing history (clock) icon. Clicking it opens an `InteractivePopover` with two tabs:

- **Builder** — rows of `[column name] + [required value] + [exact match]` (exact off by default), an **AND/OR** toggle (top-right), an **Add** button to append rows, a **Search** button that builds a MongoDB filter, injects it into the query bar and runs **Find**, and a **Clear** button (bottom-left). Re-opening shows the last-entered form.
- **History** — a per-collection list of previously executed structured searches; clicking one re-fills the Builder form.

Self-contained in our fork; built on existing query-bar actions and the preferences system (no new packages).

## Problem Frame

Compass's only search entry is the raw query editor (`{ field: 'value' }`) — users must hand-write MongoDB/EJSON. For quick field/value lookups (e.g. `_key` contains "Moonveil") that's slow and error-prone. We want a guided builder that produces the filter, runs it, and remembers past searches per collection.

## Requirements Trace

- **R1.** A magnifying-glass icon button in the query-bar toolbar, immediately next to the history (clock) icon.
- **R2.** Clicking opens a popover (mirroring the recents popover) with two tabs: **Builder** and **History**.
- **R3.** Builder rows: `column name`, `required value`, `exact match` checkbox (default **off**). **Add** appends an identical empty row; rows are individually removable.
- **R4.** An **AND/OR** toggle (top-right, default **AND**) controlling whether all or any row must match.
- **R5.** **Search** builds a MongoDB filter from the rows + mode, sets it in the query bar and runs **Find**.
- **R6.** Re-opening the popover shows the last-entered form pre-filled; **Clear** (bottom-left) resets it.
- **R7.** Each executed search is saved to a per-collection **History**; clicking a history entry re-fills the Builder form and switches to the Builder tab.
- **R8.** History persists across sessions and is capped (e.g. 30 most-recent per namespace).
- **R9.** Unit tests for the filter-building logic; component tests for the popup behavior.

## Scope Boundaries

- **Filter only** — no project/sort/collation/limit in the builder v1.
- **Two value modes only** — exact equality vs case-insensitive substring. No `$gt`/`$lt`/range/`$in` operators in v1.
- **Flat field names** — dot-notation is allowed as a plain string (`a.b.c`), but no nested/array builder UI.
- **Does not modify** Compass's own Recents/Favorites; this is a separate feature.
- **No new storage package** — history persists via an internal preference.
- **No Atlas/web-mode** specialization beyond what the preference system already provides.

## Context & Research

See `.aidocs/research.md` (2026-06-19, "Visual search builder").

### Relevant Code and Patterns

- Toolbar button site: `packages/compass-query-bar/src/components/query-bar.tsx:291` (`<QueryHistoryButtonPopover />`).
- Button+popover to mirror: `packages/compass-query-bar/src/components/query-history-button-popover.tsx` (`InteractivePopover`, trigger render-prop, `open`/`setOpen`).
- Apply actions: `packages/compass-query-bar/src/stores/query-bar-reducer.ts` — `changeField('filter', string)` + `applyQuery(source)`.
- Stringify filter: `toJSString` from `mongodb-query-parser`; util `src/utils/format-query.ts`.
- Filter shape: `FormField<Document>` in `src/constants/query-properties.ts`.
- Dispatch: `useDispatch` from `src/stores/context`; namespace: `queryBar.namespace`.
- 2-tab pattern: `src/components/query-history/index.tsx` + `query-history/toolbar/toolbar.tsx` (`SegmentedControl`).
- Persistence pattern: `InternalUserPreferences` + `ui:false` entries in `packages/compass-preferences-model/src/preferences-schema.tsx` (L119, L334+). query-bar depends on `compass-preferences-model ^3.0.0`.

### Institutional Learnings

- From the Tuning-toggle work (this fork): preferences are added in two places in `preferences-schema.tsx` (type + definition), validated by zod, and need no IPC/migration changes. The same applies to the internal history preference here.

## Key Technical Decisions

- **KTD1 — New toolbar button + `InteractivePopover`, mirroring `QueryHistoryButtonPopover`.** Placed next to it in `query-bar.tsx`. Keeps the look consistent and reuses the popover primitive. (sketch: S4)
- **KTD2 — Pure filter builder `buildFilter(rows, mode)`.** exact ON → equality with light value coercion (number/boolean/string); exact OFF → `{ $regex, $options: 'i' }` (escaped); AND → `$and`, OR → `$or`, single row → bare condition; empty rows skipped. Pure + unit-tested. (sketch: S1, S2)
- **KTD3 — Apply via the query bar's own `onApply` callback, not a bare `applyQuery` dispatch.** Set the filter with `dispatch(changeField('filter', toJSString(filter)))`, then call the query bar's `onApply()` (threaded into our popup). Confirmed at `query-bar.tsx:419-424`: the connected `onApply` dispatches `applyQuery(source)` **and then** calls the consumer's `ownProps.onApply(applied)` — and it's that consumer callback (the crud store) that actually **refreshes the documents**. A bare `dispatch(applyQuery())` would update the query state but not reload results. `changeField` is a thunk that dispatches synchronously, so the new filter is in `getState().queryBar.fields` before `onApply` → `applyQuery` reads it. The history popover (`QueryHistoryButtonPopover`) sits inside `QueryBar` at L291 where `onApply` is in scope, so our button can receive it the same way. (sketch: S3, S4)
- **KTD4 — Builder form state lives in the always-mounted button-popover component.** Survives popover open/close (re-open shows last query, R6); resets on collection change (per-collection form); **Clear** resets it. No redux changes. (sketch: S4)
- **KTD5 — History persisted via one internal (`ui:false`) preference.** A capped, `_ns`-tagged array of `{ mode, rows, _ns, _ts }`; read with `usePreference`, written with the preferences `savePreferences` API on each Search. Cross-session, typed, no new package. (sketch: S5, S6)
- **KTD6 — 2-tab popup via `SegmentedControl`**, mirroring `query-history/toolbar`. Tab 1 Builder, tab 2 History. (sketch: S4)

## Code Sketches

> Illustrative fragments — shape + call-sites, not final code. `pp:work` may diverge.

### Contracts & signatures

**[S1] Types + builder signature**

```ts
// packages/compass-query-bar/src/utils/search-builder.ts
export type SearchRow = { columnName: string; value: string; exact: boolean };
export type SearchMode = 'AND' | 'OR';
export type StructuredSearch = {
  mode: SearchMode;
  rows: SearchRow[];
  _ns: string;
  _ts: number;
};

export function buildFilter(
  rows: SearchRow[],
  mode: SearchMode
): Record<string, unknown>;
export function coerceValue(value: string): string | number | boolean;
```

**[S5] Internal history preference (preferences-schema.tsx)**

```ts
// packages/compass-preferences-model/src/preferences-schema.tsx
// 1) in InternalUserPreferences (~L119):
structuredSearchHistory: StructuredSearch[];   // imported/structural type or z.infer

// 2) definition (ui:false, like other internal prefs ~L334):
structuredSearchHistory: {
  ui: false, cli: false, global: false,
  description: { short: '', long: '' },
  validator: z.array(z.any()).default([]),   // refined to the StructuredSearch shape
  type: 'array',
},
```

### Core shape

**[S2] buildFilter**

```ts
// packages/compass-query-bar/src/utils/search-builder.ts
export function buildFilter(rows, mode) {
  const conds = rows
    .filter((r) => r.columnName.trim() && r.value.trim())
    .map((r) =>
      r.exact
        ? { [r.columnName]: coerceValue(r.value) }
        : { [r.columnName]: { $regex: escapeRegExp(r.value), $options: 'i' } }
    );
  if (conds.length === 0) return {};
  if (conds.length === 1) return conds[0];
  return mode === 'OR' ? { $or: conds } : { $and: conds };
}
```

**[S6] Save to history (capped, per-ns) via the preferences write API**

```ts
// component top:  const prefs = usePreferencesContext();  // from compass-preferences-model/provider
//                 const all = usePreference('structuredSearchHistory');
// inside the Search handler (namespace from queryBar.namespace):
const entry = { mode, rows, _ns: namespace, _ts: Date.now() };
const sameNs = all.filter(
  (h) => h._ns === namespace && !isSameSearch(h, entry)
);
const otherNs = all.filter((h) => h._ns !== namespace);
const next = [...otherNs, entry, ...sameNs.slice(0, 29)]; // cap 30 per namespace
await prefs.savePreferences({ structuredSearchHistory: next });
// PreferencesAccess.savePreferences(attributes: Partial<UserPreferences>) — preferences.ts:20.
// Internal (ui:false) prefs are part of UserPreferences, so they are savable this way.
```

### Usage

**[S3] Search handler: build → set filter → run Find via onApply**

```tsx
// packages/compass-query-bar/src/components/search-builder/builder-tab.tsx
import { toJSString } from 'mongodb-query-parser';
import { useDispatch } from '../../stores/context';
import { changeField } from '../../stores/query-bar-reducer';

// `onApply` is the query bar's own apply callback (the one Find uses),
// threaded down from query-bar.tsx. It runs applyQuery + the crud refresh.
const onSearch = () => {
  const filter = buildFilter(rows, mode);
  dispatch(changeField('filter', toJSString(filter) || '{}')); // sync → fields updated now
  onApply(); // query-bar.tsx:419 → applyQuery + document refresh
  void saveToHistory({ mode, rows });
  setOpen(false);
};
```

**[S4] Toolbar button + popover wiring (mirror QueryHistoryButtonPopover) + tabs**

```tsx
// packages/compass-query-bar/src/components/search-builder/search-builder-button-popover.tsx
const [open, setOpen] = useState(false);
const [rows, setRows] = useState<SearchRow[]>([{ columnName: '', value: '', exact: false }]);
const [mode, setMode] = useState<SearchMode>('AND');
const [tab, setTab] = useState<'builder' | 'history'>('builder');
return (
  <InteractivePopover open={open} setOpen={setOpen}
    trigger={({ onClick, ref }) => (
      <button ref={ref} onClick={onClick} aria-label="Open search builder">
        <Icon glyph="MagnifyingGlass" />
      </button>
    )}>
    <SegmentedControl value={tab} onChange={setTab}>{/* Builder | History */}</SegmentedControl>
    {tab === 'builder'
      ? <BuilderTab rows={rows} setRows={setRows} mode={mode} setMode={setMode} onClear={...} />
      : <HistoryTab onPick={(h) => { setRows(h.rows); setMode(h.mode); setTab('builder'); }} />}
  </InteractivePopover>
);

// packages/compass-query-bar/src/components/query-bar.tsx (~L291) — onApply is in scope here
{enableSavedAggregationsQueries && <QueryHistoryButtonPopover />}
<SearchBuilderButtonPopover onApply={onApply} />   // <-- added next to it; pass the apply callback
```

## Open Questions

### Resolved During Planning

- **How to set filter + run Find?** `dispatch(changeField('filter', toJSString(filter)))` then the query bar's `onApply()` (threaded in). `applyQuery` alone does NOT refresh documents — the crud refresh runs through `ownProps.onApply` (query-bar.tsx:419-424).
- **Preferences write API?** `usePreferencesContext().savePreferences({ structuredSearchHistory })` — `PreferencesAccess.savePreferences(Partial<UserPreferences>)` (preferences.ts:20). Internal (`ui:false`) prefs are part of `UserPreferences`, so savable this way (deepened).
- **Where does form state live (for re-open)?** Always-mounted button-popover component state (KTD4).
- **Persistence?** Internal `ui:false` preference, capped + `_ns`-tagged (KTD5).
- **exact off semantics?** Case-insensitive substring regex (escaped). exact on → equality + light coercion.
- **AND/OR default?** AND.

### Deferred to Implementation

- **Internal-pref definition shape** — verify the `structuredSearchHistory` entry in `InternalUserPreferences` + `storedUserPreferencesProps` compiles: a zod `z.array(...)` validator with `ui:false, cli:false, global:false`. (The _write_ path itself is resolved above.)
- **History dedupe key** — define `isSameSearch` (mode + ordered rows) to avoid duplicate consecutive entries; finalize cap (30) and per-ns storage layout (single global array filtered by `_ns`).
- **Icon glyph** — confirm the LeafyGreen glyph name (`MagnifyingGlass` vs `Magnify`).
- **`applyQuery` auto-saving to Compass recents** — running Find via `applyQuery` also writes a Compass recent; decide whether that double-record is acceptable (likely yes) or use a quieter apply path.
- **Value coercion edge cases** — quoted strings, ObjectId-looking values, booleans; keep v1 minimal (number/bool/string) and document.
- **Empty/whitespace handling + validation messaging** in the form (disable Search when no valid rows).

## Implementation Units

- [ ] **Unit 1: Filter builder logic + types**
      **Goal:** Pure `buildFilter`, `coerceValue`, `escapeRegExp`, and the shared types.
      **Requirements:** R5 (logic), R4
      **Dependencies:** None
      **Files:** Create `packages/compass-query-bar/src/utils/search-builder.ts`, `…/search-builder.spec.ts`
      **Approach:** Per KTD2/S1/S2. No React, no store — pure, fully unit-tested.
      **Sketch:** S1, S2
      **Patterns to follow:** `src/utils/format-query.ts` (small pure util).
      **Test scenarios:** single exact row → equality; single non-exact → `$regex`/`i`; AND vs OR with 2+ rows; empty rows skipped; coercion of "128"/"true"/text; regex special chars escaped.
      **Verification:** `mocha src/utils/search-builder.spec.ts` green.

- [ ] **Unit 2: History persistence preference**
      **Goal:** Internal preference storing the capped, `_ns`-tagged search history.
      **Requirements:** R8
      **Dependencies:** Unit 1 (types)
      **Files:** Modify `packages/compass-preferences-model/src/preferences-schema.tsx`; Test the schema spec if present
      **Approach:** Add to `InternalUserPreferences` + definition (`ui:false`), zod array validator default `[]` (KTD5/S5). Confirm read (`usePreference`) and write (`savePreferences`) paths.
      **Sketch:** S5
      **Patterns to follow:** existing `ui:false` internal prefs (~L334+).
      **Test scenarios:** default `[]`; persists/reads an array; rejects non-array.
      **Verification:** `tsc` clean for compass-preferences-model; value round-trips.

- [ ] **Unit 3: Builder tab UI + Search/Clear wiring**
      **Goal:** The form (rows, exact checkbox, AND/OR, Add, remove-row, Search, Clear) that builds and applies the filter.
      **Requirements:** R3, R4, R5, R6
      **Dependencies:** Unit 1
      **Files:** Create `packages/compass-query-bar/src/components/search-builder/builder-tab.tsx`; Test `…/builder-tab.spec.tsx`
      **Approach:** Controlled rows/mode from parent (KTD4); receives `onApply` (the query bar's apply callback). Search → `buildFilter` → `dispatch(changeField('filter', toJSString))` → `onApply()` (runs Find + refresh) → save to history → close (S3). Clear resets parent state. Disable Search when no valid rows (so `changeField` never sets an invalid filter).
      **Sketch:** S3
      **Patterns to follow:** query-bar form components; LeafyGreen `TextInput`/`Checkbox`/`SegmentedControl`/`Button`.
      **Test scenarios:** building `_key`+"Moonveil" non-exact dispatches `changeField` with a `$regex` filter + `applyQuery`; AND/OR switches operator; Add adds a row; Clear empties; Search disabled when empty.
      **Verification:** component test asserts dispatched actions; manual run.

- [ ] **Unit 4: History tab**
      **Goal:** Per-collection list of saved searches; click re-fills the Builder form and switches tab.
      **Requirements:** R7, R8
      **Dependencies:** Unit 2
      **Files:** Create `packages/compass-query-bar/src/components/search-builder/history-tab.tsx`; Test `…/history-tab.spec.tsx`
      **Approach:** Read `structuredSearchHistory` via `usePreference`, filter by `queryBar.namespace`, render newest-first; `onPick(h)` lifts rows/mode to parent + `setTab('builder')`. Empty state mirrors the recents popover.
      **Sketch:** S6
      **Patterns to follow:** `query-history/recent-list.tsx` (list + click-to-apply, empty state).
      **Test scenarios:** only current-namespace entries shown; click fills the form; empty state when none.
      **Verification:** component test; manual.

- [ ] **Unit 5: Button + popover + tabs (integration)**
      **Goal:** The magnifying-glass button, `InteractivePopover`, `SegmentedControl` tabs, and placement in the query bar.
      **Requirements:** R1, R2, R6
      **Dependencies:** Units 3, 4
      **Files:** Create `packages/compass-query-bar/src/components/search-builder/search-builder-button-popover.tsx`, `…/index.ts`; Modify `packages/compass-query-bar/src/components/query-bar.tsx` (add `<SearchBuilderButtonPopover onApply={onApply} />` next to L291 — `onApply` is already in scope); Test `…/search-builder-button-popover.spec.tsx`
      **Approach:** Mirror `query-history-button-popover.tsx` (KTD1/KTD6/S4); own `open`, `rows`, `mode`, `tab` state (KTD4); receive `onApply` from query-bar.tsx and thread it to BuilderTab's Search handler; pass history-pick handler to HistoryTab.
      **Sketch:** S4
      **Patterns to follow:** `query-history-button-popover.tsx`, `query-history/index.tsx`.
      **Test scenarios:** button renders next to history icon; opens popover; tab switch works; re-open preserves last form; picking history fills + switches.
      **Verification:** component test + manual in running app.

- [ ] **Unit 6: Polish + tests + verification**
      **Goal:** Edge cases, a11y labels, and green checks.
      **Requirements:** R9
      **Dependencies:** Units 1–5
      **Files:** the spec files above; minor fixes
      **Approach:** Validate disabled states, whitespace, dedupe, cap; `tsc` + targeted specs; manual run against the screenshot collection (`_key` contains "Moonveil").
      **Test scenarios:** dedupe consecutive identical searches; cap at 30; namespace isolation; Find actually runs.
      **Verification:** `mocha` specs green; `tsc` clean for compass-query-bar + compass-preferences-model; live Find returns expected docs.

## Requirements Coverage Matrix

| Requirement               | Unit(s) | Test Coverage                                 |
| ------------------------- | ------- | --------------------------------------------- |
| R1 button                 | U5      | popover spec (button next to history)         |
| R2 popover + tabs         | U5      | popover/tabs spec                             |
| R3 rows + exact + add     | U3      | builder-tab spec                              |
| R4 AND/OR                 | U1, U3  | search-builder spec + builder-tab spec        |
| R5 Search→Find            | U1, U3  | search-builder spec + dispatched-actions spec |
| R6 re-open + Clear        | U3, U5  | builder-tab + popover specs                   |
| R7 history click→fill     | U4      | history-tab spec                              |
| R8 persist + cap + per-ns | U2, U4  | preference round-trip + history-tab spec      |
| R9 tests                  | U1–U6   | all specs + tsc                               |

## System-Wide Impact

- **Packages touched:** `compass-query-bar` (new components + util) and `compass-preferences-model` (one internal preference). No dependency-graph change (query-bar already depends on preferences).
- **Reuses existing actions** (`changeField`, `applyQuery`) — running Find also records a Compass recent (acceptable; see Deferred).
- **Error propagation:** invalid/empty rows are filtered out before building; Search disabled when nothing valid → no malformed filter reaches `applyQuery` (which itself validates).
- **Parity:** the query-bar is shared across Documents/Aggregations contexts; the button should appear only where the standard query bar shows the history icon (verify the same `enable*` gating / placement as `QueryHistoryButtonPopover`).

## Risks & Dependencies

- **Preferences write frequency/shape** — storing a growing array in an internal preference is slightly unconventional; mitigate with a hard cap (30) and confirming the `savePreferences` write path early (U2). If it proves awkward, fall back to in-memory (session-only) history. _Medium._
- **`applyQuery` double-recording to Compass recents** — may clutter the native recents; decide quieter apply if undesired. _Low._
- **Value typing** — non-exact regex won't match numeric fields; exact relies on coercion. Documented v1 limitation. _Medium._
- **Popover content mounting** — confirm `InteractivePopover` keeps the button (and thus form state) mounted while closed (it does in `QueryHistoryButtonPopover`). _Low._
- **Query-bar placement gating** — ensure the button shows in the Documents tab toolbar; mirror the existing history-button conditions. Note: `QueryHistoryButtonPopover` is gated behind `enableSavedAggregationsQueries` (query-bar.tsx:291); our button should NOT be gated by that (it doesn't need query storage), so place it as a sibling, not inside that conditional. _Low._
- **Invalid generated filter → silent no-op** — `onApply`→`applyQuery` runs `isQueryFieldsValid` and returns `false` (no refresh) if the filter is invalid. `buildFilter` must always emit a valid filter object; disable Search when there are no valid rows so `changeField` never marks the filter invalid. _Low, mitigated._
- **Dependency:** running Compass dev build (available) for live verification.

## Sources & References

- **Origin:** User request via `/pp:plan` (Czech) + screenshots of the query bar + recents popover.
- Research: `.aidocs/research.md` (2026-06-19, "Visual search builder").
- Code: `compass-query-bar/src/components/{query-bar,query-history-button-popover}.tsx`, `query-history/{index,toolbar/toolbar,recent-list}.tsx`, `stores/query-bar-reducer.ts`, `utils/format-query.ts`, `constants/query-properties.ts`; `compass-preferences-model/src/preferences-schema.tsx`.
