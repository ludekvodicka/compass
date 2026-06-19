# Research — Compass Fork Tweaks

Running research summary for our `mongodb-js/compass` fork. Newest entries on top.

---

## 2026-06-19 — "Tuning" settings group + "Long values in data display" toggle

Goal: add a new **Tuning** settings tab holding on/off toggles for custom fork tweaks; first toggle **"Long values in data display"** (boolean, default off) that, when on, stops truncating long document field values (List + Table views) and shows them in full, wrapping to row width.

### Preferences system (`packages/compass-preferences-model`)

- Preferences are declared in **`src/preferences-schema.tsx`**: a field on the `UserConfigurablePreferences` type (~L59–114) **plus** an entry in `storedUserPreferencesProps` (~L327+). Shape of a boolean pref (mirror `enableDbAndCollStats`, ~L602):
  ```ts
  enableDbAndCollStats: {
    ui: true, cli: true, global: true,
    description: { short: '…', long: '…' },
    validator: z.boolean().default(true),
    type: 'boolean',
  }
  ```
  Zod validators enforce type+default at load/save. `PreferenceDefinition<K>` ties metadata to the typed key.
- Read in React: **`usePreference('<key>')`** (`src/react.ts` L40–50). Written via the settings store action `changeFieldValue` (`compass-settings/src/stores/settings.ts` L208–242) → `PreferencesSandbox` → IPC `compass:save-preferences`.
- **No category metadata** on preferences — a settings _tab_ simply curates a `fields` array passed to `<SettingsList>`. Adding a pref needs **no IPC/telemetry/migration changes** (generic system); telemetry auto-tracks `Setting Changed`.

### Settings modal UI (`packages/compass-settings`)

- Tabs are a hardcoded array in **`src/components/modal.tsx`** (~L80–113): `{ tabId, name, component }`, some conditionally added. `SettingsTabId` union lives in **`src/stores/settings.ts`** (L8–15).
- Each tab component (e.g. `components/settings/general.tsx`, `privacy.tsx`) lists preference names and renders `<SettingsList fields={[…]} />`. `BooleanSetting`/`ConnectedSettingsInput` render a `Checkbox` whose label comes from the preference's `description.short`.
- To add **Tuning**: (1) `'tuning'` into `SettingsTabId`; (2) new `components/settings/tuning.tsx` listing `['longValuesInDataDisplay']`; (3) register `{ tabId:'tuning', name:'Tuning', component: TuningSettings }` in `modal.tsx`.

### Value truncation (`packages/compass-components/src/components/bson-value.tsx`)

- **JS truncation** — `truncate(str, length = 70)` (L25–28): slices + appends `…`. `StringValue` calls `truncate(value, 70)` (L422) — this is the main cause of the screenshot's cut-off `_key` strings. Binary/UUID subtypes use `truncate(value, 100)` (~L174, 324–356).
- **CSS truncation** — `bsonValue` class (L61–65): `whiteSpace: nowrap; overflow: hidden; textOverflow: ellipsis`, applied by `BSONValueContainer` (L71–106). (String also gets `bsonValuePrewrap` `whiteSpace: pre-wrap`.) So full fix needs **both** layers off.
- `BSONValue` (L533+) is a `switch(type)` dispatching to per-type renderers. Used by **List** (via `document-list/element.tsx`) and **Table** (via `compass-crud/table-view/cell-renderer.tsx`). **JSON view = Monaco editor, no truncation** → toggle won't affect it.

### Dependency direction (critical) + the chosen mechanism

- `compass-preferences-model` **depends on** `@mongodb-js/compass-components`; `compass-components` does **NOT** depend on preferences. So importing `usePreference` into `compass-components` would be a **circular dependency** — rejected.
- **Mechanism = React context (existing precedent).** `bson-value.tsx:17` already consumes `useLegacyUUIDDisplayContext` from `document-list/legacy-uuid-format-context.tsx`:
  ```tsx
  export const LegacyUUIDDisplayContext = createContext<LegacyUUIDDisplay>('');
  export function useLegacyUUIDDisplayContext() {
    return useContext(LegacyUUIDDisplayContext);
  }
  ```
  Provided from compass-crud at the BSONValue wrap sites, e.g. `table-view/cell-renderer.tsx:355` `<DocumentList.LegacyUUIDDisplayContext.Provider value={…}>`.
- → Mirror it: a new `boolean` context in compass-components (default `false` = truncate), consumed by `bson-value.tsx`; **compass-crud reads `usePreference('longValuesInDataDisplay')`** and provides it at the same wrap sites as the legacy-UUID context. compass-crud already depends on both packages (`compass-preferences-model ^3.0.0` + `@mongodb-js/compass-components`).

### Minimal files to touch

1. `compass-preferences-model/src/preferences-schema.tsx` — add pref (type + definition).
2. `compass-components/src/components/document-list/value-truncation-context.tsx` — **new** context (mirror legacy-uuid).
3. `compass-components/src/components/bson-value.tsx` — `truncate()` gains `shouldTruncate`; `StringValue`/Binary + `BSONValueContainer` consume the context; new expanded CSS class.
4. `compass-components` document-list index — export the new context in the `DocumentList` namespace.
5. `compass-crud` — provide the context from the preference at every legacy-UUID provider site (list-view-item + table cell-renderer).
6. `compass-settings` — `SettingsTabId` (+`'tuning'`), new `settings/tuning.tsx`, register in `modal.tsx`.

### Build/runtime notes

- Compass builds & runs from the fork (Node 24.15.0 / npm 11.17.0; `npm run bootstrap` green; dev server on :4242). `scripts/start.mts` has a Windows `spawn('npm')` ENOENT bug — bypassed by running `npm run start --workspace=mongodb-compass` with `npm_config_script_shell=bash`. (Separate fork-fix candidate.)

---

## 2026-06-19 — Visual search builder in the query bar

Goal: add a magnifying-glass button next to the query-bar history (clock) icon that opens a popup with a structured search builder (rows of column/value/exact-match, AND/OR toggle, Add, Search, Clear) which builds a MongoDB filter, injects it into the query bar and runs Find; plus a second tab with persisted, per-collection history of executed searches.

### Query bar integration (`packages/compass-query-bar`)

- Toolbar button site: `src/components/query-bar.tsx:291` renders `<QueryHistoryButtonPopover />` inside the first toolbar row. Add our button next to it.
- Mirror `src/components/query-history-button-popover.tsx` — uses `InteractivePopover` from `@mongodb-js/compass-components` (trigger render-prop + `open`/`setOpen`).
- Apply a query (set filter + run Find), both in `src/stores/query-bar-reducer.ts`:
  - `changeField('filter', stringValue)` — sets + validates the filter text.
  - `applyQuery(source: string)` — validates all fields, maps to query, runs Find, auto-saves to Compass recents.
  - Recommended flow: `dispatch(changeField('filter', toJSString(filterObj)))` → `dispatch(applyQuery('search-builder'))`.
- Stringify a filter object → editor text: `toJSString` from `mongodb-query-parser` (or `src/utils/format-query.ts` `formatQuery`).
- Filter is held as `FormField<Document>` = `{ value: object, string: string, valid: boolean }` (`src/constants/query-properties.ts`).
- Dispatch hook: `useDispatch` from `src/stores/context`.
- 2-tab pattern to mirror: `src/components/query-history/index.tsx` (`useState<'recent'|'favorite'>`), `query-history/toolbar/toolbar.tsx` (`SegmentedControl`).
- Active namespace: redux `queryBar.namespace` (`query-bar-reducer.ts:47`); popover title shows db.collection. Use for per-collection history scoping.

### History persistence — options

- Compass recents/favorites use `@mongodb-js/my-queries-storage` (FileUserData → per-query JSON files, `_ns`-scoped, capped 30) via `FavoriteQueryStorageProvider`/`RecentQueryStorageProvider` wired in `compass/src/app/components/entrypoint.tsx`. Powerful but heavy to clone for a fork tweak (new package + provider + entrypoint wiring).
- **Chosen: internal preference.** `compass-preferences-model` has `InternalUserPreferences` (`preferences-schema.tsx:119`) with `ui:false` entries (e.g. lines 334+) for persisted internal state. query-bar already depends on `compass-preferences-model ^3.0.0`. Store the history as a capped, `_ns`-tagged array in one internal preference: cross-session, typed/zod-validated, no new package/provider/IPC. Read via `usePreference`; write via the preferences `savePreferences` API (confirm exact write hook in pp:work).
- Form state (current rows + AND/OR mode) lives in the always-mounted button-popover component (survives popover open/close; resets when the query bar re-mounts on collection change) → "re-open shows last query" for free; "Clear" resets it. No redux changes needed.

### Query generation semantics (decisions)

- Each row → a condition. exact ON → equality `{ field: coerce(value) }` (coerce tries number/boolean else string, so exact works on numeric fields). exact OFF (default) → case-insensitive substring `{ field: { $regex: escapeRegExp(value), $options: 'i' } }`.
- Mode AND (default) → `{ $and: [...] }`; OR → `{ $or: [...] }`; single row → bare condition. Empty rows (no field or no value) skipped.

### Note

- Working tree at planning time: the prior Tuning toggle was reverted/altered (Tuning tab removed; `virtualized-document-list-view.tsx` hardcodes `ExpandedValueDisplayContext value={true}`). The preferences _system_ is intact and still the persistence mechanism for this feature.
