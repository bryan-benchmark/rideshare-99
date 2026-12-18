import assert from "node:assert/strict";
import test from "node:test";
import { estimateFare, FareEstimateError } from "./estimate.js";

test("a very short ride pays the minimum fare and keeps the rule", () => {
  assert.deepEqual(estimateFare(0, 0), {
    fareCents: 500,
    driverCents: 495,
    infrastructureCents: 5,
    outsideCents: 0,
    distanceMiles: 0,
    durationMinutes: 1,
  });
});

test("a route uses distance and time to set the fare", () => {
  assert.deepEqual(estimateFare(5347.6, 745.8), {
    fareCents: 976,
    driverCents: 967,
    infrastructureCents: 9,
    outsideCents: 0,
    distanceMiles: 3.3,
    durationMinutes: 12,
  });
});

test("every estimate keeps the outside owner at zero", () => {
  for (const [distanceMeters, durationSeconds] of [
    [100, 60],
    [1609.344, 300],
    [16093.44, 2400],
    [70000, 5000],
  ]) {
    const fare = estimateFare(distanceMeters, durationSeconds);
    assert.equal(fare.outsideCents, 0);
    assert.equal(fare.infrastructureCents, Math.floor(fare.fareCents / 100));
    assert.equal(
      fare.driverCents + fare.infrastructureCents + fare.outsideCents,
      fare.fareCents,
    );
  }
});

test("bad distances and times are rejected", () => {
  assert.throws(() => estimateFare(-1, 0), /Distance must be zero or more/);
  assert.throws(() => estimateFare(0, -1), /Duration must be zero or more/);
  assert.throws(() => estimateFare(Number.NaN, 0), FareEstimateError);
  assert.throws(() => estimateFare(0, Number.POSITIVE_INFINITY), FareEstimateError);
});

test("a ride over the fare limit is rejected", () => {
  assert.throws(() => estimateFare(2_000_000, 100_000), /too long/);
});
