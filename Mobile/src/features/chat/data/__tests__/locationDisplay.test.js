import { formatLocationCountdown, remainingLocationSeconds } from '../locationCountdown';
import { projectLocationMap } from '../locationMap';
import geography from '../../assets/naturalEarth50m.json';

test.each([1, 5, 15])('a %i minute location uses the same deadline after reopening', minutes => {
  const now = Date.parse('2026-12-04T00:00:00Z');
  const end = now + minutes * 60000;
  const expiry = new Date(end).toISOString();
  expect(formatLocationCountdown(remainingLocationSeconds(expiry, now))).toBe(`${minutes}:00`);
  expect(remainingLocationSeconds(expiry, end - 3999)).toBe(4);
  expect(remainingLocationSeconds(expiry, end)).toBe(0);
  expect(remainingLocationSeconds(expiry, end + 20000)).toBe(0);
  expect(remainingLocationSeconds(undefined, now)).toBeNull();
});

test('the offline renderer projects actual coastlines and populated places near a shared coordinate', () => {
  const vietnam = projectLocationMap(11.29, 106.68, geography);
  const california = projectLocationMap(37.42, -122.08, geography);
  expect(vietnam.paths.length).toBeGreaterThan(0);
  expect(california.paths.length).toBeGreaterThan(0);
  expect(vietnam.paths).not.toEqual(california.paths);
  expect(vietnam.labels.some(place => place.name.includes('Ho Chi Minh'))).toBe(true);
});
