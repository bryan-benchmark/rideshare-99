import { splitFare } from "./fare.js";

export const RATES = Object.freeze({
  baseCents: 250,
  perMileCents: 125,
  perMinuteCents: 25,
  minimumCents: 500,
});

const METERS_PER_MILE = 1609.344;
export const MAX_FARE_CENTS = 100_000;

export class FareEstimateError extends Error {}

/**
 * Turn a driving distance and time into a fare and its split.
 * The split always comes from splitFare, so the driver keeps the fare.
 */
export function estimateFare(distanceMeters, durationSeconds) {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new FareEstimateError("Distance must be zero or more.");
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
    throw new FareEstimateError("Duration must be zero or more.");
  }

  const miles = distanceMeters / METERS_PER_MILE;
  const minutes = durationSeconds / 60;
  const meteredCents =
    RATES.baseCents +
    Math.round(miles * RATES.perMileCents + minutes * RATES.perMinuteCents);
  const fareCents = Math.max(RATES.minimumCents, meteredCents);

  if (fareCents > MAX_FARE_CENTS) {
    throw new FareEstimateError("This ride is too long for an online estimate.");
  }

  const split = splitFare(fareCents);
  return {
    fareCents: split.fare,
    driverCents: split.driver,
    infrastructureCents: split.infrastructure,
    outsideCents: split.outside,
    distanceMiles: Math.round(miles * 10) / 10,
    durationMinutes: Math.max(1, Math.round(minutes)),
  };
}
