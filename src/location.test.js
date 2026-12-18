import assert from "node:assert/strict";
import test from "node:test";
import { drivingRoute, geocodeAddress } from "./location.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("place search reads the first Nominatim match", async () => {
  let requestedUrl = "";
  const place = await geocodeAddress("City Hall, New York", {
    now: () => 100_000,
    sleep: async () => {},
    fetchImpl: async (url) => {
      requestedUrl = String(url);
      return jsonResponse([
        {
          display_name: "City Hall, New York, United States",
          lat: "40.7132820",
          lon: "-74.0069780",
        },
      ]);
    },
  });

  assert.match(requestedUrl, /nominatim\.openstreetmap\.org\/search/);
  assert.match(requestedUrl, /q=City\+Hall%2C\+New\+York/);
  assert.deepEqual(place, {
    label: "City Hall, New York, United States",
    lat: 40.713282,
    lon: -74.006978,
  });
});

test("place search returns null when nothing matches", async () => {
  const place = await geocodeAddress("a place that does not exist anywhere", {
    now: () => 200_000,
    sleep: async () => {},
    fetchImpl: async () => jsonResponse([]),
  });

  assert.equal(place, null);
});

test("driving route asks OSRM and returns distance and time", async () => {
  let requestedUrl = "";
  const route = await drivingRoute(
    { lon: -74.006978, lat: 40.713282 },
    { lon: -73.985428, lat: 40.748817 },
    {
      fetchImpl: async (url) => {
        requestedUrl = String(url);
        return jsonResponse({
          code: "Ok",
          routes: [{ distance: 5347.6, duration: 745.8 }],
        });
      },
    },
  );

  assert.match(
    requestedUrl,
    /router\.project-osrm\.org\/route\/v1\/driving\/-74\.006978,40\.713282;-73\.985428,40\.748817/,
  );
  assert.deepEqual(route, {
    distanceMeters: 5347.6,
    durationSeconds: 745.8,
  });
});

test("driving route reports a failed lookup", async () => {
  await assert.rejects(
    drivingRoute(
      { lon: 0, lat: 0 },
      { lon: 1, lat: 1 },
      { fetchImpl: async () => jsonResponse({ code: "NoRoute", routes: [] }) },
    ),
    /No driving route/,
  );
  await assert.rejects(
    drivingRoute(
      { lon: 0, lat: 0 },
      { lon: 1, lat: 1 },
      { fetchImpl: async () => jsonResponse({}, 503) },
    ),
    /unavailable/,
  );
});
