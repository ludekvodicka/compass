import React, { useState } from 'react';
import { expect } from 'chai';
import Sinon from 'sinon';
import {
  render,
  screen,
  cleanup,
  userEvent,
} from '@mongodb-js/testing-library-compass';

import { BuilderTab } from './builder-tab';
import type { SearchMode, SearchRow } from '../../utils/search-builder';

const emptyRow = (): SearchRow => ({ columnName: '', value: '', exact: false });
const validRow: SearchRow = {
  columnName: '_key',
  value: 'Moonveil',
  exact: false,
};

function Harness({
  initialRows = [emptyRow()],
  onSearch = Sinon.spy(),
  onClear = Sinon.spy(),
}: {
  initialRows?: SearchRow[];
  onSearch?: () => void;
  onClear?: () => void;
}) {
  const [rows, setRows] = useState<SearchRow[]>(initialRows);
  const [mode, setMode] = useState<SearchMode>('AND');
  return (
    <BuilderTab
      rows={rows}
      setRows={setRows}
      mode={mode}
      setMode={setMode}
      onSearch={onSearch}
      onClear={onClear}
    />
  );
}

describe('BuilderTab [Component]', function () {
  afterEach(cleanup);

  it('calls onSearch when at least one row is valid', function () {
    const onSearch = Sinon.spy();
    render(<Harness initialRows={[validRow]} onSearch={onSearch} />);
    userEvent.click(screen.getByTestId('search-builder-search'));
    expect(onSearch.callCount).to.equal(1);
  });

  it('applies search when Enter is pressed in the value field', function () {
    const onSearch = Sinon.spy();
    render(<Harness initialRows={[validRow]} onSearch={onSearch} />);
    userEvent.type(screen.getByPlaceholderText('required value'), '{enter}');
    expect(onSearch.callCount).to.equal(1);
  });

  it('does not apply search on Enter when no row is valid', function () {
    const onSearch = Sinon.spy();
    render(<Harness initialRows={[emptyRow()]} onSearch={onSearch} />);
    userEvent.type(screen.getByPlaceholderText('required value'), '{enter}');
    expect(onSearch.callCount).to.equal(0);
  });

  it('adds and removes rows', function () {
    render(<Harness />);
    expect(screen.getAllByTestId('search-builder-row')).to.have.lengthOf(1);
    userEvent.click(screen.getByTestId('search-builder-add'));
    expect(screen.getAllByTestId('search-builder-row')).to.have.lengthOf(2);
    userEvent.click(screen.getAllByLabelText('Remove row')[0]);
    expect(screen.getAllByTestId('search-builder-row')).to.have.lengthOf(1);
  });

  it('calls onClear', function () {
    const onClear = Sinon.spy();
    render(<Harness initialRows={[validRow]} onClear={onClear} />);
    userEvent.click(screen.getByText('Clear'));
    expect(onClear.callCount).to.equal(1);
  });
});
