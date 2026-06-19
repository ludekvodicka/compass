import React from 'react';
import { expect } from 'chai';
import Sinon from 'sinon';
import {
  render,
  screen,
  cleanup,
  userEvent,
} from '@mongodb-js/testing-library-compass';

import { HistoryTab } from './history-tab';
import type { StructuredSearch } from '../../utils/search-builder';

const entry = (ns: string, ts: number, value: string): StructuredSearch => ({
  mode: 'AND',
  rows: [{ columnName: '_key', value, exact: false }],
  _ns: ns,
  _ts: ts,
});

describe('HistoryTab [Component]', function () {
  afterEach(cleanup);

  it('shows the empty state when there is no history for the namespace', function () {
    render(
      <HistoryTab
        history={[entry('other.coll', 1, 'x')]}
        namespace="db.coll"
        onPick={Sinon.spy()}
      />
    );
    expect(screen.getByTestId('search-builder-history-empty')).to.exist;
  });

  it('lists only current-namespace entries, newest first', function () {
    const history = [
      entry('db.coll', 1, 'older'),
      entry('db.coll', 2, 'newer'),
      entry('other.coll', 3, 'elsewhere'),
    ];
    render(
      <HistoryTab history={history} namespace="db.coll" onPick={Sinon.spy()} />
    );
    const items = screen.getAllByTestId('search-builder-history-item');
    expect(items).to.have.lengthOf(2);
    expect(items[0].textContent).to.contain('newer');
  });

  it('calls onPick with the clicked entry', function () {
    const onPick = Sinon.spy();
    render(
      <HistoryTab
        history={[entry('db.coll', 1, 'Moonveil')]}
        namespace="db.coll"
        onPick={onPick}
      />
    );
    userEvent.click(screen.getByTestId('search-builder-history-item'));
    expect(onPick.callCount).to.equal(1);
    expect(onPick.firstCall.args[0]._ns).to.equal('db.coll');
  });
});
