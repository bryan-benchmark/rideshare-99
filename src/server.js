import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { estimateFare, FareEstimateError } from "./estimate.js";
import {
  drivingRoute,
  geocodeAddress,
  LocationServiceError,
} from "./location.js";

const MAX_BODY_BYTES = 20_000;
const MAX_PLACE_LENGTH = 200;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'",
};

const STATIC_FILES = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/styles.css", { file: "styles.css", type: "text/css; charset=utf-8" }],
  ["/app.js", { file: "app.js", type: "text/javascript; charset=utf-8" }],
]);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  response.end(body);
}

async function readJson(request) {
  let size = 0;
  const chunks = [];

  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new RequestError(413, "That request is too large.");
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    throw new RequestError(400, "Send a JSON body.");
  }

  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Not an object");
    }
    return parsed;
  } catch {
    throw new RequestError(400, "The request body is not valid JSON.");
  }
}

function readPlace(value, label) {
  if (typeof value !== "string") {
    throw new RequestError(422, `Enter ${label}.`);
  }
  const text = value.trim().replace(/\s+/g, " ");
  if (!text) {
    throw new RequestError(422, `Enter ${label}.`);
  }
  if (text.length > MAX_PLACE_LENGTH) {
    throw new RequestError(
      422,
      `Keep the ${label.replace("a ", "")} under ${MAX_PLACE_LENGTH} characters.`,
    );
  }
  return text;
}

function readUsername(value) {
  const username = typeof value === "string" ? value.trim() : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(username)) {
    throw new RequestError(
      422,
      "Use 2 to 30 letters, numbers, underscores, or hyphens for your username.",
    );
  }
  return username;
}

function quoteView(quote) {
  return {
    id: quote.id,
    pickup: quote.pickup,
    destination: quote.destination,
    pickupLabel: quote.pickupLabel,
    destinationLabel: quote.destinationLabel,
    distanceMiles: quote.distanceMiles,
    durationMinutes: quote.durationMinutes,
    fareCents: quote.fareCents,
    driverCents: quote.driverCents,
    infrastructureCents: quote.infrastructureCents,
    outsideCents: quote.outsideCents,
  };
}

function rideView(ride) {
  return {
    id: ride.id,
    reference: ride.id.slice(0, 8).toUpperCase(),
    status: ride.status,
    username: ride.username,
    pickup: ride.pickup,
    destination: ride.destination,
    distanceMiles: ride.distanceMiles,
    durationMinutes: ride.durationMinutes,
    fareCents: ride.fareCents,
    driverCents: ride.driverCents,
    infrastructureCents: ride.infrastructureCents,
    outsideCents: ride.outsideCents,
    createdAt: ride.createdAt,
  };
}

function trimOldEntries(map, limit = 1000) {
  while (map.size > limit) {
    map.delete(map.keys().next().value);
  }
}

export function createApp({
  geocode = geocodeAddress,
  route = drivingRoute,
} = {}) {
  const quotes = new Map();
  const rides = new Map();

  async function handleEstimate(request, response) {
    const body = await readJson(request);
    const pickup = readPlace(body.pickup, "a pickup address");
    const destination = readPlace(body.destination, "a destination");

    if (pickup.toLowerCase() === destination.toLowerCase()) {
      throw new RequestError(422, "Pickup and destination must be different.");
    }

    let pickupPlace;
    let destinationPlace;
    try {
      pickupPlace = await geocode(pickup);
    } catch (error) {
      if (error instanceof LocationServiceError) {
        throw new RequestError(
          502,
          "The place search service is unavailable. Try again in a moment.",
        );
      }
      throw error;
    }

    if (!pickupPlace) {
      throw new RequestError(
        422,
        "We could not find that pickup address. Try a street address or landmark.",
      );
    }

    try {
      destinationPlace = await geocode(destination);
    } catch (error) {
      if (error instanceof LocationServiceError) {
        throw new RequestError(
          502,
          "The place search service is unavailable. Try again in a moment.",
        );
      }
      throw error;
    }

    if (!destinationPlace) {
      throw new RequestError(
        422,
        "We could not find that destination. Try a street address or landmark.",
      );
    }

    let driving;
    try {
      driving = await route(pickupPlace, destinationPlace);
    } catch (error) {
      if (error instanceof LocationServiceError) {
        throw new RequestError(
          502,
          "The route service is unavailable. Try again in a moment.",
        );
      }
      throw error;
    }

    let fare;
    try {
      fare = estimateFare(driving.distanceMeters, driving.durationSeconds);
    } catch (error) {
      if (error instanceof FareEstimateError) {
        throw new RequestError(422, error.message);
      }
      throw error;
    }

    const quote = {
      id: randomUUID(),
      pickup,
      destination,
      pickupLabel: pickupPlace.label,
      destinationLabel: destinationPlace.label,
      ...fare,
      createdAt: new Date().toISOString(),
    };
    quotes.set(quote.id, quote);
    trimOldEntries(quotes);

    sendJson(response, 200, { quote: quoteView(quote) });
  }

  async function handleRide(request, response) {
    const body = await readJson(request);
    const quoteId = typeof body.quoteId === "string" ? body.quoteId.trim() : "";
    const username = readUsername(body.username);
    const quote = quotes.get(quoteId);

    if (!quote) {
      throw new RequestError(
        404,
        "That fare has expired. Get a new fare and try again.",
      );
    }
    if (quote.rideId) {
      throw new RequestError(409, "This ride was already requested.");
    }

    const ride = {
      id: randomUUID(),
      status: "requested",
      username,
      pickup: quote.pickup,
      destination: quote.destination,
      distanceMiles: quote.distanceMiles,
      durationMinutes: quote.durationMinutes,
      fareCents: quote.fareCents,
      driverCents: quote.driverCents,
      infrastructureCents: quote.infrastructureCents,
      outsideCents: quote.outsideCents,
      createdAt: new Date().toISOString(),
    };

    quote.rideId = ride.id;
    rides.set(ride.id, ride);
    trimOldEntries(rides);

    sendJson(response, 201, { ride: rideView(ride) });
  }

  async function handleStatic(request, response, pathname) {
    const asset = STATIC_FILES.get(pathname);
    if (!asset) {
      return false;
    }

    let content;
    try {
      content = await readFile(new URL(asset.file, new URL("../public/", import.meta.url)));
    } catch {
      sendJson(response, 500, { error: "The page file is missing." });
      return true;
    }

    response.writeHead(200, {
      ...SECURITY_HEADERS,
      "Content-Type": asset.type,
      "Content-Length": content.length,
      "Cache-Control": "no-cache",
    });
    response.end(request.method === "HEAD" ? undefined : content);
    return true;
  }

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      const { pathname } = url;

      if (pathname === "/api/estimate") {
        if (request.method !== "POST") {
          sendJson(
            response,
            405,
            { error: "Use POST for this address." },
            { Allow: "POST" },
          );
          return;
        }
        await handleEstimate(request, response);
        return;
      }

      if (pathname === "/api/rides") {
        if (request.method !== "POST") {
          sendJson(
            response,
            405,
            { error: "Use POST for this address." },
            { Allow: "POST" },
          );
          return;
        }
        await handleRide(request, response);
        return;
      }

      if (pathname.startsWith("/api/")) {
        sendJson(response, 404, { error: "That address does not exist." });
        return;
      }

      if (request.method === "GET" || request.method === "HEAD") {
        const served = await handleStatic(request, response, pathname);
        if (served) {
          return;
        }
      }

      sendJson(response, 404, { error: "That page does not exist." });
    } catch (error) {
      if (response.headersSent) {
        response.end();
        return;
      }
      if (error instanceof RequestError) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error(error);
      sendJson(response, 500, { error: "Something went wrong on our side." });
    }
  });
}

const isMain =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be a whole number from 1 to 65535.");
    process.exit(1);
  }
  createApp().listen(port, "0.0.0.0", () => {
    console.log(`Rideshare 99 rider page: http://localhost:${port}`);
  });
}
