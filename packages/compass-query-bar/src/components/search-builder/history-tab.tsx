import React, { useMemo } from 'react';
import { Body, css, spacing } from '@mongodb-js/compass-components';
import { toJSString } from 'mongodb-query-parser';

import { buildFilter, type StructuredSearch } from '../../utils/search-builder';

const emptyStyles = css({
  padding: spacing[400],
  textAlign: 'center',
});

const listStyles = css({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  maxHeight: '300px',
  overflowY: 'auto',
});

const itemButtonStyles = css({
  display: 'block',
  width: '100%',
  textAlign: 'left',
  border: 'none',
  background: 'transparent',
  padding: spacing[200],
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: '12px',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  '&:hover': { background: 'rgba(0,0,0,0.06)' },
});

type HistoryTabProps = {
  history: StructuredSearch[];
  namespace: string;
  onPick: (entry: StructuredSearch) => void;
};

export function HistoryTab({
  history,
  namespace,
  onPick,
}: HistoryTabProps): React.ReactElement {
  const items = useMemo(
    () =>
      history
        .filter((entry) => entry._ns === namespace)
        .slice()
        .sort((a, b) => b._ts - a._ts),
    [history, namespace]
  );

  if (items.length === 0) {
    return (
      <div className={emptyStyles} data-testid="search-builder-history-empty">
        <Body>Your search history will appear here.</Body>
      </div>
    );
  }

  return (
    <ul className={listStyles} data-testid="search-builder-history">
      {items.map((entry, index) => (
        <li key={index}>
          <button
            type="button"
            className={itemButtonStyles}
            data-testid="search-builder-history-item"
            title={toJSString(buildFilter(entry.rows, entry.mode), 0) || '{}'}
            onClick={() => onPick(entry)}
          >
            {toJSString(buildFilter(entry.rows, entry.mode), 0) || '{}'}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default HistoryTab;
