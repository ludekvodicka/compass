import { expect } from 'chai';
import {
  buildFilter,
  coerceValue,
  escapeRegExp,
  isSameSearch,
  isValidRow,
  type SearchRow,
  type StructuredSearch,
} from './search-builder';

const row = (columnName: string, value: string, exact = false): SearchRow => ({
  columnName,
  value,
  exact,
});

describe('search-builder', function () {
  describe('coerceValue', function () {
    it('coerces booleans', function () {
      expect(coerceValue('true')).to.equal(true);
      expect(coerceValue('false')).to.equal(false);
    });
    it('coerces round-tripping numbers', function () {
      expect(coerceValue('128')).to.equal(128);
      expect(coerceValue('-3')).to.equal(-3);
      expect(coerceValue('1.5')).to.equal(1.5);
    });
    it('keeps non-round-tripping numeric-looking strings as strings', function () {
      expect(coerceValue('0123')).to.equal('0123');
      expect(coerceValue('1.50')).to.equal('1.50');
    });
    it('keeps plain strings', function () {
      expect(coerceValue('Moonveil')).to.equal('Moonveil');
    });
  });

  describe('escapeRegExp', function () {
    it('escapes regex special characters', function () {
      expect(escapeRegExp('a.b*c')).to.equal('a\\.b\\*c');
      expect(escapeRegExp('TaskStorage/Global')).to.equal('TaskStorage/Global');
    });
  });

  describe('isValidRow', function () {
    it('requires non-blank column and value', function () {
      expect(isValidRow(row('_key', 'x'))).to.equal(true);
      expect(isValidRow(row('', 'x'))).to.equal(false);
      expect(isValidRow(row('_key', '  '))).to.equal(false);
    });
  });

  describe('buildFilter', function () {
    it('returns {} when there are no valid rows', function () {
      expect(buildFilter([], 'AND')).to.deep.equal({});
      expect(buildFilter([row('', '')], 'AND')).to.deep.equal({});
    });

    it('builds a case-insensitive regex for a non-exact row', function () {
      expect(buildFilter([row('_key', 'Moonveil')], 'AND')).to.deep.equal({
        _key: { $regex: 'Moonveil', $options: 'i' },
      });
    });

    it('escapes regex specials in non-exact values', function () {
      expect(buildFilter([row('path', 'a.b')], 'AND')).to.deep.equal({
        path: { $regex: 'a\\.b', $options: 'i' },
      });
    });

    it('builds an equality (with coercion) for an exact row', function () {
      expect(buildFilter([row('_key', 'Moonveil', true)], 'AND')).to.deep.equal(
        { _key: 'Moonveil' }
      );
      expect(buildFilter([row('value', '128', true)], 'AND')).to.deep.equal({
        value: 128,
      });
    });

    it('combines multiple rows with $and', function () {
      expect(
        buildFilter([row('_key', 'a'), row('name', 'b', true)], 'AND')
      ).to.deep.equal({
        $and: [{ _key: { $regex: 'a', $options: 'i' } }, { name: 'b' }],
      });
    });

    it('combines multiple rows with $or', function () {
      expect(
        buildFilter([row('a', '1', true), row('b', '2', true)], 'OR')
      ).to.deep.equal({ $or: [{ a: 1 }, { b: 2 }] });
    });

    it('skips empty rows when combining', function () {
      expect(
        buildFilter([row('_key', 'a'), row('', ''), row('n', 'b', true)], 'AND')
      ).to.deep.equal({
        $and: [{ _key: { $regex: 'a', $options: 'i' } }, { n: 'b' }],
      });
    });

    it('returns a bare condition for a single valid row even with empties', function () {
      expect(
        buildFilter([row('', ''), row('_key', 'a', true)], 'OR')
      ).to.deep.equal({ _key: 'a' });
    });
  });

  describe('isSameSearch', function () {
    const base: StructuredSearch = {
      mode: 'AND',
      rows: [row('_key', 'a', true)],
      _ns: 'db.coll',
      _ts: 1,
    };
    it('is true for structurally identical searches (ignoring _ts)', function () {
      expect(isSameSearch(base, { ...base, _ts: 2 })).to.equal(true);
    });
    it('is false when mode/rows differ', function () {
      expect(isSameSearch(base, { ...base, mode: 'OR' })).to.equal(false);
      expect(
        isSameSearch(base, { ...base, rows: [row('_key', 'b', true)] })
      ).to.equal(false);
    });
  });
});
