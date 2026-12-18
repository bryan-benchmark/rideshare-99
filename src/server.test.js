import assert from "node:assert/strict";
import test from "node:test";
import { LocationServiceError } from "./location.js";
import { createApp } from "./server.js";

const PICKUP_PLACE = {
  label: "123 Main St, Springfield",
  lat: 40.0,
  lon: -74.0,
};
const DESTINATION_PLACE = {
  label: "City Hall, Springfield",
  lat: 40.03,
  lon: -74.02,
};
const DRIVING = { distanceMeters: 5347.6, durationSeconds: 745.8 };

async function withApp(options, run) {
  const server = createApp(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function post(base, path, body) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { response, data: await response.json() };
}

const fakeMap = {
  geocode: async (query) => (query === "123 Main St" ? PICKUP_PLACE : DESTINATION_PLACE),
  route: async () => DRIVING,
};

test("serves the rider page and its assets", async () => {
  await withApp({}, async (base) => {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    const html = await page.text();
    assert.match(html, /id="pickup"/);
    assert.match(html, /id="destination"/);
    assert.match(html, /Request ride/);

    const styles = await fetch(`${base}/styles.css`);
    assert.equal(styles.status, 200);
    assert.match(styles.headers.get("content-type"), /text\/css/);

    const script = await fetch(`${base}/app.js`);
    assert.equal(script.status, 200);
    assert.match(script.headers.get("content-type"), /javascript/);
  });
});

test("estimate returns a driving fare with the driver keeping the fare", async () => {
  const queries = [];
  await withApp(
    {
      geocode: async (query) => {
        queries.push(query);
        return query === "123 Main St" ? PICKUP_PLACE : DESTINATION_PLACE;
      },
      route: async () => DRIVING,
    },
    async (base) => {
      const { response, data } = await post(base, "/api/estimate", {
        pickup: "  123   Main St ",
        destination: "City Hall",
      });

      assert.equal(response.status, 200);
      assert.deepEqual(queries, ["123 Main St", "City Hall"]);
      assert.ok(data.quote.id);
      assert.equal(data.quote.pickup, "123 Main St");
      assert.equal(data.quote.destination, "City Hall");
      assert.equal(data.quote.fareCents, 976);
      assert.equal(data.quote.driverCents, 967);
      assert.equal(data.quote.infrastructureCents, 9);
      assert.equal(data.quote.outsideCents, 0);
      assert.equal(
        data.quote.driverCents + data.quote.infrastructureCents + data.quote.outsideCents,
        data.quote.fareCents,
      );
      assert.equal(data.quote.distanceMiles, 3.3);
      assert.equal(data.quote.durationMinutes, 12);
    },
  );
});

test("estimate rejects missing or equal places before calling the map", async () => {
  let mapCalls = 0;
  await withApp(
    {
      geocode: async () => {
        mapCalls += 1;
        return PICKUP_PLACE;
      },
      route: async () => DRIVING,
    },
    async (base) => {
      const missing = await post(base, "/api/estimate", { pickup: "123 Main St" });
      assert.equal(missing.response.status, 422);
      assert.match(missing.data.error, /destination/i);

      const equal = await post(base, "/api/estimate", {
        pickup: "Main St",
        destination: "  main st ",
      });
      assert.equal(equal.response.status, 422);
      assert.match(equal.data.error, /different/i);

      assert.equal(mapCalls, 0);
    },
  );
});

test("estimate explains unknown places and a map outage", async () => {
  await withApp(
    { geocode: async () => null, route: async () => DRIVING },
    async (base) => {
      const { response, data } = await post(base, "/api/estimate", {
        pickup: "Nowhere",
        destination: "Somewhere",
      });
      assert.equal(response.status, 422);
      assert.match(data.error, /could not find that pickup/i);
    },
  );

  await withApp(
    {
      geocode: async () => {
        throw new LocationServiceError("down");
      },
      route: async () => DRIVING,
    },
    async (base) => {
      const { response, data } = await post(base, "/api/estimate", {
        pickup: "123 Main St",
        destination: "City Hall",
      });
      assert.equal(response.status, 502);
      assert.match(data.error, /unavailable/i);
    },
  );
});

test("request ride saves one request for a fare", async () => {
  await withApp(fakeMap, async (base) => {
    const estimate = await post(base, "/api/estimate", {
      pickup: "123 Main St",
      destination: "City Hall",
    });
    assert.equal(estimate.response.status, 200);
    const quoteId = estimate.data.quote.id;

    const badName = await post(base, "/api/rides", { quoteId, username: "x" });
    assert.equal(badName.response.status, 422);

    const { response, data } = await post(base, "/api/rides", {
      quoteId,
      username: "rider99",
    });
    assert.equal(response.status, 201);
    assert.equal(data.ride.status, "requested");
    assert.equal(data.ride.username, "rider99");
    assert.equal(data.ride.reference.length, 8);
    assert.equal(data.ride.pickup, "123 Main St");
    assert.equal(data.ride.destination, "City Hall");
    assert.equal(data.ride.fareCents, 976);
    assert.equal(data.ride.driverCents, 967);
    assert.equal(data.ride.infrastructureCents, 9);
    assert.equal(data.ride.outsideCents, 0);
    assert.equal(data.ride.pickupLabel, undefined);

    const again = await post(base, "/api/rides", { quoteId, username: "rider99" });
    assert.equal(again.response.status, 409);
    assert.match(again.data.error, /already requested/i);

    const missing = await post(base, "/api/rides", {
      quoteId: "missing-quote",
      username: "rider99",
    });
    assert.equal(missing.response.status, 404);
    assert.match(missing.data.error, /expired/i);
  });
});

test("unknown pages and wrong methods get clear replies", async () => {
  await withApp({}, async (base) => {
    const missing = await fetch(`${base}/missing`);
    assert.equal(missing.status, 404);

    const wrongMethod = await fetch(`${base}/api/estimate`);
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get("allow"), "POST");
  });
});
