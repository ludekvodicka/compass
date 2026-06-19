/**
 * Pure helpers for the visual search builder (a custom fork feature).
 *
 * Turns a list of `{ columnName, value, exact }` rows plus an AND/OR mode into a
 * MongoDB filter object. No React, no store — kept pure so it is fully testable.
 */

export type SearchRow = { columnName: string; value: string; exact: boolean };
export type SearchMode = 'AND' | 'OR';

export type StructuredSearch = {
  mode: SearchMode;
  rows: SearchRow[];
  /** Namespace (db.collection) the search was run against. */
  _ns: string;
  /** Epoch millis when the search was last run. */
  _ts: number;
};

const NUMERIC_RE = /^-?\d+(\.\d+)?$/;

/**
 * Best-effort coercion of a user-typed string for an *exact* match, so that
 * exact searches also work against numeric/boolean fields. Strings that do not
 * round-trip exactly (e.g. `"0123"`, `"1.50"`) are kept as strings.
 */
export function coerceValue(value: string): string | number | boolean {
  const trimmed = value.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (NUMERIC_RE.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n) && String(n) === trimmed) return n;
  }
  return value;
}

/** Escape a string for safe use inside a `$regex`. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A row contributes a condition only when both column and value are non-blank. */
export function isValidRow(row: SearchRow): boolean {
  return row.columnName.trim().length > 0 && row.value.trim().length > 0;
}

function rowToCondition(row: SearchRow): Record<string, unknown> {
  const field = row.columnName.trim();
  if (row.exact) {
    return { [field]: coerceValue(row.value) };
  }
  // Default (exact off): case-insensitive "contains".
  return { [field]: { $regex: escapeRegExp(row.value), $options: 'i' } };
}

/**
 * Build a MongoDB filter from the builder rows. Empty rows are skipped; a single
 * condition is returned bare; multiple conditions are combined with `$and`/`$or`.
 */
export function buildFilter(
  rows: SearchRow[],
  mode: SearchMode
): Record<string, unknown> {
  const conditions = rows.filter(isValidRow).map(rowToCondition);
  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return mode === 'OR' ? { $or: conditions } : { $and: conditions };
}

/** Structural equality used to avoid storing duplicate consecutive searches. */
export function isSameSearch(
  a: StructuredSearch,
  b: StructuredSearch
): boolean {
  if (a.mode !== b.mode || a.rows.length !== b.rows.length) return false;
  return a.rows.every((row, i) => {
    const other = b.rows[i];
    return (
      row.columnName === other.columnName &&
      row.value === other.value &&
      row.exact === other.exact
    );
  });
}
