const FIX_MAX_AGE = 60000;

export function coordinatePayload(value) {
  const { latitude, longitude, accuracy } = value ?? {};
  if (![latitude, longitude, accuracy].every(Number.isFinite) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0 || accuracy > 10000)
    return null;
  return { latitude, longitude, accuracy };
}

export function freshLocation(value, now = Date.now()) {
  const point = coordinatePayload(value);
  const age = now - value?.capturedAt;
  return point && point.accuracy > 0 && Number.isFinite(value?.capturedAt) && Number.isFinite(age) && age >= -2000 && age <= FIX_MAX_AGE
    ? point : null;
}

export function locationCoordinates(value) {
  const point = coordinatePayload(value);
  return point ? `${point.latitude},${point.longitude}` : null;
}

export function locationMapUrl(value) {
  const coordinates = locationCoordinates(value);
  return coordinates ? `geo:${coordinates}?q=${coordinates}` : null;
}
