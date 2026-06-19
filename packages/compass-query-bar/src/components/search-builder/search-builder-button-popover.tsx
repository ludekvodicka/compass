import React, { useCallback, useState } from 'react';
import {
  Icon,
  InteractivePopover,
  Label,
  SegmentedControl,
  SegmentedControlOption,
  css,
  focusRing,
  spacing,
  useId,
} from '@mongodb-js/compass-components';
import {
  usePreference,
  usePreferencesContext,
} from 'compass-preferences-model/provider';
import { toJSString } from 'mongodb-query-parser';

import { useDispatch, useSelector } from '../../stores/context';
import { changeField } from '../../stores/query-bar-reducer';
import {
  buildFilter,
  isSameSearch,
  type SearchMode,
  type SearchRow,
  type StructuredSearch,
} from '../../utils/search-builder';
import { BuilderTab } from './builder-tab';
import { HistoryTab } from './history-tab';

const HISTORY_LIMIT_PER_NS = 30;

const emptyRow = (): SearchRow => ({ columnName: '', value: '', exact: false });

const buttonStyles = css(
  {
    border: 'none',
    backgroundColor: 'transparent',
    display: 'inline-flex',
    alignItems: 'center',
    padding: spacing[200] - 2, // -2px for border.
    '&:hover': { cursor: 'pointer' },
  },
  focusRing
);

const popoverStyles = css({
  maxHeight: 'calc(100vh - 270px)',
  marginTop: spacing[100],
  display: 'flex',
});

const containerStyles = css({
  display: 'flex',
  flexDirection: 'column',
  width: '520px',
  padding: spacing[400],
  paddingRight: spacing[800], // room for the popover close button
});

const labelStyles = css({ marginBottom: spacing[200] });
const tabsStyles = css({ marginBottom: spacing[300] });

type Tab = 'builder' | 'history';

export function SearchBuilderButtonPopover({
  onApply,
}: {
  onApply: () => void;
}): React.ReactElement {
  const dispatch = useDispatch();
  const namespace = useSelector((state) => state.queryBar.namespace);
  const history = usePreference('structuredSearchHistory');
  const preferences = usePreferencesContext();

  const [isOpen, setIsOpen] = useState(false);
  const [rows, setRows] = useState<SearchRow[]>([emptyRow()]);
  const [mode, setMode] = useState<SearchMode>('AND');
  const [tab, setTab] = useState<Tab>('builder');

  const labelId = useId();
  const controlId = useId();

  const onClear = useCallback(() => {
    setRows([emptyRow()]);
    setMode('AND');
  }, []);

  const saveToHistory = useCallback(
    async (entry: StructuredSearch) => {
      const sameNs = history.filter(
        (h) => h._ns === namespace && !isSameSearch(h, entry)
      );
      const otherNs = history.filter((h) => h._ns !== namespace);
      const next = [
        ...otherNs,
        entry,
        ...sameNs.slice(0, HISTORY_LIMIT_PER_NS - 1),
      ];
      try {
        await preferences.savePreferences({ structuredSearchHistory: next });
      } catch {
        // Best-effort: a failed history write must not block the search.
      }
    },
    [history, namespace, preferences]
  );

  const onSearch = useCallback(() => {
    const filter = buildFilter(rows, mode);
    // changeField dispatches synchronously, so the filter is in store state
    // before onApply() reads it to run Find. Pass indent 0 so the generated
    // query lands as a single line, not a multi-line pretty-printed block.
    dispatch(changeField('filter', toJSString(filter, 0) || '{}'));
    onApply();
    void saveToHistory({ mode, rows, _ns: namespace, _ts: Date.now() });
    setIsOpen(false);
  }, [rows, mode, dispatch, onApply, saveToHistory, namespace]);

  const onPick = useCallback((entry: StructuredSearch) => {
    setRows(
      entry.rows.length ? entry.rows.map((row) => ({ ...row })) : [emptyRow()]
    );
    setMode(entry.mode);
    setTab('builder');
  }, []);

  return (
    <InteractivePopover<HTMLButtonElement>
      className={popoverStyles}
      trigger={({ onClick, ref, children }) => (
        <>
          <button
            data-testid="search-builder-button"
            onClick={onClick}
            className={buttonStyles}
            aria-label="Open search builder"
            aria-haspopup="true"
            title="Search Builder"
            type="button"
            tabIndex={0}
            aria-expanded={isOpen ? true : undefined}
            ref={ref}
          >
            <Icon glyph="MagnifyingGlass" />
            <Icon glyph="CaretDown" />
          </button>
          {children}
        </>
      )}
      open={isOpen}
      setOpen={setIsOpen}
    >
      <div className={containerStyles} data-testid="search-builder">
        <Label className={labelStyles} id={labelId} htmlFor={controlId}>
          Search in {namespace}
        </Label>
        <SegmentedControl
          className={tabsStyles}
          id={controlId}
          aria-labelledby={labelId}
          value={tab}
          onChange={(value: string) => setTab(value as Tab)}
        >
          <SegmentedControlOption
            value="builder"
            glyph={<Icon glyph="MagnifyingGlass" />}
          >
            Search
          </SegmentedControlOption>
          <SegmentedControlOption
            value="history"
            glyph={<Icon glyph="Clock" />}
          >
            History
          </SegmentedControlOption>
        </SegmentedControl>
        {tab === 'builder' ? (
          <BuilderTab
            rows={rows}
            setRows={setRows}
            mode={mode}
            setMode={setMode}
            onSearch={onSearch}
            onClear={onClear}
          />
        ) : (
          <HistoryTab history={history} namespace={namespace} onPick={onPick} />
        )}
      </div>
    </InteractivePopover>
  );
}

export default SearchBuilderButtonPopover;
