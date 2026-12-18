/**
 * Place search and driving routes through the public OpenStreetMap services.
 * Nominatim asks for at most one request per second, so calls are queued and spaced.
 */

const USER_AGENT =
  "Rideshare99/0.1 (open-source demo; https://github.com/bryan-benchmark/rideshare-99)";
const MIN_GEOCODE_GAP_MS = 1100;
const REQUEST_TIMEOUT_MS = 10_000;

let lastGeocodeAt = 0;
let geocodeQueue = Promise.resolve();

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class LocationServiceError extends Error {}

export function geocodeAddress(
  query,
  { fetchImpl = fetch, now = Date.now, sleep = wait } = {},
) {
  const run = async () => {
    const gap = MIN_GEOCODE_GAP_MS - (now() - lastGeocodeAt);
    if (gap > 0) {
      await sleep(gap);
    }
    lastGeocodeAt = now();

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("q", query);

    let response;
    try {
      response = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new LocationServiceError("The place search service is unavailable.");
    }

    if (!response.ok) {
      throw new LocationServiceError("The place search service is unavailable.");
    }

    let matches;
    try {
      matches = await response.json();
    } catch {
      throw new LocationServiceError("The place search service sent an invalid reply.");
    }

    const match = Array.isArray(matches) ? matches[0] : null;
    if (!match) {
      return null;
    }

    const lat = Number(match.lat);
    const lon = Number(match.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null;
    }

    return {
      label: typeof match.display_name === "string" ? match.display_name : query,
      lat,
      lon,
    };
  };

  const result = geocodeQueue.then(run, run);
  geocodeQueue = result.catch(() => {});
  return result;
}

export async function drivingRoute(from, to, { fetchImpl = fetch } = {}) {
  const coordinates = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  const url = new URL(
    `https://router.project-osrm.org/route/v1/driving/${coordinates}`,
  );
  url.searchParams.set("overview", "false");
  url.searchParams.set("steps", "false");
  url.searchParams.set("alternatives", "false");

  let response;
  try {
    response = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new LocationServiceError("The route service is unavailable.");
  }

  if (!response.ok) {
    throw new LocationServiceError("The route service is unavailable.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new LocationServiceError("The route service sent an invalid reply.");
  }

  const route = data?.routes?.[0];
  if (
    data?.code !== "Ok" ||
    !route ||
    !Number.isFinite(route.distance) ||
    !Number.isFinite(route.duration)
  ) {
    throw new LocationServiceError("No driving route was found.");
  }

  return {
    distanceMeters: route.distance,
    durationSeconds: route.duration,
  };
}
