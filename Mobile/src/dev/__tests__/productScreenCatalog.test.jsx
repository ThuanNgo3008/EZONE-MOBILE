/* eslint-env jest */
import fs from 'node:fs';
import path from 'node:path';
import { ROUTES } from '../../app/navigation/routes';
import { ROUTE_CONTRACTS } from '../../app/navigation/routeContracts';
import { ADDITIONAL_PREVIEWS } from '../additionalPreviewRoutes';

test('the review catalog has exactly one existing implementation for each of the 26 contracts', () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../productScreenCatalog.js'),
    'utf8',
  );
  const imports = [
    ...source.matchAll(
      /import (\w+) from '(\.\.\/features\/[^']+\/screens\/[^']+)';/g,
    ),
  ];
  const entries = [...source.matchAll(/\[ROUTES\.(\w+)\]:\s*(\w+)/g)];
  expect(entries).toHaveLength(26);
  expect(imports).toHaveLength(26);
  expect(new Set(entries.map(e => e[2])).size).toBe(26);
  expect(entries.map(e => ROUTES[e[1]]).sort()).toEqual(
    Object.values(ROUTES).sort(),
  );
  expect(
    Object.values(ROUTE_CONTRACTS)
      .map(c => c.screenNumber)
      .sort((a, b) => a - b),
  ).toEqual(Array.from({ length: 26 }, (_, i) => i + 1));
  for (const [, symbol, file] of imports) {
    expect(entries.some(e => e[2] === symbol)).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, '..', file + '.jsx'))).toBe(
      true,
    );
  }
});
test('the ten additional preview labels are contracts, not additional product routes', () => {
  expect(Object.keys(ADDITIONAL_PREVIEWS)).toHaveLength(10);
  expect(
    Object.keys(ADDITIONAL_PREVIEWS)
      .map(r => ROUTE_CONTRACTS[r].screenNumber)
      .sort((a, b) => a - b),
  ).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
});
