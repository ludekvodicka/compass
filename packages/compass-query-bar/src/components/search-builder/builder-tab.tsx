import React, { useCallback } from 'react';
import {
  Button,
  Checkbox,
  Icon,
  IconButton,
  SegmentedControl,
  SegmentedControlOption,
  TextInput,
  Tooltip,
  css,
  spacing,
} from '@mongodb-js/compass-components';

import type { SearchMode, SearchRow } from '../../utils/search-builder';
import { isValidRow } from '../../utils/search-builder';

const emptyRow = (): SearchRow => ({ columnName: '', value: '', exact: false });

const headerStyles = css({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: spacing[200],
});

const rowStyles = css({
  display: 'flex',
  gap: spacing[200],
  alignItems: 'center',
  marginBottom: spacing[200],
});

const inputStyles = css({ flex: 1, minWidth: 0 });

const checkboxStyles = css({ display: 'inline-flex', alignItems: 'center' });

const footerStyles = css({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginTop: spacing[300],
});

type BuilderTabProps = {
  rows: SearchRow[];
  setRows: React.Dispatch<React.SetStateAction<SearchRow[]>>;
  mode: SearchMode;
  setMode: (mode: SearchMode) => void;
  onSearch: () => void;
  onClear: () => void;
};

export function BuilderTab({
  rows,
  setRows,
  mode,
  setMode,
  onSearch,
  onClear,
}: BuilderTabProps): React.ReactElement {
  const updateRow = useCallback(
    (index: number, patch: Partial<SearchRow>) => {
      setRows((current) =>
        current.map((row, i) => (i === index ? { ...row, ...patch } : row))
      );
    },
    [setRows]
  );

  const addRow = useCallback(() => {
    setRows((current) => [...current, emptyRow()]);
  }, [setRows]);

  const removeRow = useCallback(
    (index: number) => {
      setRows((current) =>
        current.length > 1 ? current.filter((_, i) => i !== index) : current
      );
    },
    [setRows]
  );

  const hasValidRow = rows.some(isValidRow);

  return (
    <div data-testid="search-builder-form">
      <div className={headerStyles}>
        <Button
          size="xsmall"
          leftGlyph={<Icon glyph="Plus" />}
          onClick={addRow}
          data-testid="search-builder-add"
        >
          Add
        </Button>
        <SegmentedControl
          size="xsmall"
          value={mode}
          aria-label="Match mode"
          onChange={(value: string) => setMode(value as SearchMode)}
        >
          <SegmentedControlOption value="AND">AND</SegmentedControlOption>
          <SegmentedControlOption value="OR">OR</SegmentedControlOption>
        </SegmentedControl>
      </div>

      {rows.map((row, index) => (
        <div className={rowStyles} key={index} data-testid="search-builder-row">
          <TextInput
            className={inputStyles}
            aria-label="Column name"
            placeholder="column name"
            sizeVariant="small"
            value={row.columnName}
            onChange={(e) => updateRow(index, { columnName: e.target.value })}
          />
          <TextInput
            className={inputStyles}
            aria-label="Required value"
            placeholder="required value"
            sizeVariant="small"
            value={row.value}
            onChange={(e) => updateRow(index, { value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (hasValidRow) onSearch();
              }
            }}
          />
          <Tooltip
            trigger={({
              children,
              ...triggerProps
            }: React.HTMLProps<HTMLSpanElement>) => (
              <span className={checkboxStyles} {...triggerProps}>
                <Checkbox
                  aria-label="Exact match"
                  checked={row.exact}
                  onChange={(e) =>
                    updateRow(index, { exact: e.target.checked })
                  }
                />
                {children}
              </span>
            )}
          >
            Exact match: value must equal exactly. When off, partial match
            (contains, case-insensitive).
          </Tooltip>
          <IconButton
            aria-label="Remove row"
            onClick={() => removeRow(index)}
            disabled={rows.length <= 1}
          >
            <Icon glyph="X" />
          </IconButton>
        </div>
      ))}

      <div className={footerStyles}>
        <Button size="small" variant="default" onClick={onClear}>
          Clear
        </Button>
        <Button
          size="small"
          variant="primary"
          disabled={!hasValidRow}
          onClick={onSearch}
          data-testid="search-builder-search"
        >
          Search
        </Button>
      </div>
    </div>
  );
}

export default BuilderTab;
