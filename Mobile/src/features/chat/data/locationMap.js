const width = 240;
const height = 116;

export function projectLocationMap(latitude, longitude, { land, cities }) {
  const xSpan = 4 / Math.max(0.3, Math.cos(latitude * Math.PI / 180));
  const ySpan = 4 * height / width;
  const xmin = longitude - xSpan / 2;
  const xmax = longitude + xSpan / 2;
  const ymin = latitude - ySpan / 2;
  const ymax = latitude + ySpan / 2;
  const point = (x, y) => [width * (x - xmin) / xSpan, height * (ymax - y) / ySpan];
  const paths = [];
  for (const offset of [-360, 0, 360]) {
    for (const [[left, bottom, right, top], rings] of land) {
      if (right + offset < xmin || left + offset > xmax || top < ymin || bottom > ymax) continue;
      paths.push(rings.map(ring => `M${ring.map(([x, y]) => point(x + offset, y)
        .map(coordinate => coordinate.toFixed(1)).join(' ')).join('L')}Z`).join(''));
    }
  }
  const labels = [];
  for (const [longitudeValue, lat, name] of cities) {
    const offset = Math.round((longitude - longitudeValue) / 360) * 360;
    if (lat < ymin || lat > ymax || longitudeValue + offset < xmin || longitudeValue + offset > xmax)
      continue;
    const [x, y] = point(longitudeValue + offset, lat);
    if (x < 25 || x > width - 25 || y < 16 || y > height - 12 ||
        (Math.abs(x - width / 2) < 45 && Math.abs(y - height / 2) < 24) ||
        labels.some(label => Math.abs(label.x - x) < 62 && Math.abs(label.y - y) < 16)) continue;
    labels.push({ name, x, y });
    if (labels.length === 3) break;
  }
  return { paths, labels };
}
