const views = {
  trip: document.getElementById("trip-view"),
  fare: document.getElementById("fare-view"),
  requested: document.getElementById("requested-view"),
};

const stepTrip = document.getElementById("step-trip");
const stepFare = document.getElementById("step-fare");

const tripForm = document.getElementById("trip-form");
const pickupInput = document.getElementById("pickup");
const destinationInput = document.getElementById("destination");
const seeFareButton = document.getElementById("see-fare");
const seeFareLabel = document.getElementById("see-fare-label");
const estimateError = document.getElementById("estimate-error");

const fareHeading = document.getElementById("fare-heading");
const backButton = document.getElementById("back-button");
const routePickup = document.getElementById("route-pickup");
const routeDestination = document.getElementById("route-destination");
const routeDistance = document.getElementById("route-distance");
const routeDuration = document.getElementById("route-duration");
const fareTotal = document.getElementById("fare-total");
const driverKeeps = document.getElementById("driver-keeps");
const infrastructureCut = document.getElementById("infrastructure-cut");
const outsideCut = document.getElementById("outside-cut");

const requestForm = document.getElementById("request-form");
const usernameInput = document.getElementById("username");
const requestButton = document.getElementById("request-ride");
const requestButtonLabel = document.getElementById("request-ride-label");
const requestError = document.getElementById("request-error");

const requestedHeading = document.getElementById("requested-heading");
const requestedCopy = document.getElementById("requested-copy");
const rideReference = document.getElementById("ride-reference");
const confirmPickup = document.getElementById("confirm-pickup");
const confirmDestination = document.getElementById("confirm-destination");
const confirmFareTotal = document.getElementById("confirm-fare-total");
const confirmDriverShare = document.getElementById("confirm-driver-share");
const planAnotherButton = document.getElementById("plan-another");

const state = {
  pickup: "",
  destination: "",
  quote: null,
  ride: null,
  estimateLoading: false,
  requestLoading: false,
};

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function formatMoney(cents) {
  return money.format(cents / 100);
}

function formatMiles(miles) {
  if (miles < 0.1) {
    return "Under 0.1 mi";
  }
  return `${miles.toFixed(1)} mi`;
}

function formatDuration(minutes) {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
}

function cleanText(value) {
  return value.trim().replace(/\s+/g, " ");
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function hideError(element) {
  element.textContent = "";
  element.hidden = true;
}

function setView(name) {
  for (const [key, view] of Object.entries(views)) {
    view.hidden = key !== name;
  }

  stepTrip.classList.toggle("is-active", name === "trip");
  stepTrip.classList.toggle("is-done", name !== "trip");
  stepFare.classList.toggle("is-active", name === "fare");
  stepFare.classList.toggle("is-done", name === "requested");

  if (name === "trip") {
    stepTrip.setAttribute("aria-current", "step");
  } else {
    stepTrip.removeAttribute("aria-current");
  }
  if (name === "fare") {
    stepFare.setAttribute("aria-current", "step");
  } else {
    stepFare.removeAttribute("aria-current");
  }
}

function syncFareButton() {
  const hasBothPlaces =
    pickupInput.value.trim().length > 0 && destinationInput.value.trim().length > 0;
  seeFareButton.disabled = state.estimateLoading || !hasBothPlaces;
}

function syncRequestButton() {
  requestButton.disabled = state.requestLoading || usernameInput.value.trim().length === 0;
}

async function postJson(url, body) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("We could not reach the server. Check your connection and try again.");
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Keep the fallback message below.
  }

  if (!response.ok) {
    throw new Error(
      typeof data.error === "string" ? data.error : "Something went wrong. Try again.",
    );
  }
  return data;
}

function rememberUsername(username) {
  try {
    sessionStorage.setItem("rideshare99.username", username);
  } catch {
    // The page still works when browser storage is blocked.
  }
}

function rememberedUsername() {
  try {
    return sessionStorage.getItem("rideshare99.username") || "";
  } catch {
    return "";
  }
}

function renderQuote(quote) {
  routePickup.textContent = quote.pickup;
  routePickup.title = quote.pickupLabel || quote.pickup;
  routeDestination.textContent = quote.destination;
  routeDestination.title = quote.destinationLabel || quote.destination;
  routeDistance.textContent = formatMiles(quote.distanceMiles);
  routeDuration.textContent = formatDuration(quote.durationMinutes);
  fareTotal.textContent = formatMoney(quote.fareCents);
  driverKeeps.textContent = formatMoney(quote.driverCents);
  infrastructureCut.textContent = formatMoney(quote.infrastructureCents);
  outsideCut.textContent = formatMoney(quote.outsideCents);
}

function renderRide(ride) {
  rideReference.textContent = `#${ride.reference}`;
  requestedCopy.textContent = `Thanks, @${ride.username}. Your ride request was saved with this reference.`;
  confirmPickup.textContent = ride.pickup;
  confirmDestination.textContent = ride.destination;
  confirmFareTotal.textContent = formatMoney(ride.fareCents);
  confirmDriverShare.textContent = `Driver keeps ${formatMoney(ride.driverCents)}`;
}

function focusWithoutScroll(element) {
  requestAnimationFrame(() => {
    element.focus({ preventScroll: true });
  });
}

pickupInput.addEventListener("input", () => {
  hideError(estimateError);
  syncFareButton();
});

destinationInput.addEventListener("input", () => {
  hideError(estimateError);
  syncFareButton();
});

tripForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.estimateLoading) {
    return;
  }

  const pickup = cleanText(pickupInput.value);
  const destination = cleanText(destinationInput.value);
  hideError(estimateError);

  if (!pickup || !destination) {
    showError(estimateError, "Enter a pickup and a destination.");
    return;
  }
  if (pickup.toLowerCase() === destination.toLowerCase()) {
    showError(estimateError, "Pickup and destination must be different.");
    return;
  }

  state.estimateLoading = true;
  seeFareLabel.textContent = "Finding your fare…";
  seeFareButton.classList.add("is-loading");
  seeFareButton.setAttribute("aria-busy", "true");
  syncFareButton();

  try {
    const data = await postJson("/api/estimate", { pickup, destination });
    state.pickup = pickup;
    state.destination = destination;
    state.quote = data.quote;
    renderQuote(data.quote);
    usernameInput.value = rememberedUsername();
    hideError(requestError);
    setView("fare");
    syncRequestButton();
    focusWithoutScroll(fareHeading);
  } catch (error) {
    showError(estimateError, error.message);
  } finally {
    state.estimateLoading = false;
    seeFareLabel.textContent = "See fare";
    seeFareButton.classList.remove("is-loading");
    seeFareButton.removeAttribute("aria-busy");
    syncFareButton();
  }
});

backButton.addEventListener("click", () => {
  hideError(requestError);
  setView("trip");
  focusWithoutScroll(pickupInput);
});

usernameInput.addEventListener("input", () => {
  hideError(requestError);
  syncRequestButton();
});

requestForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.requestLoading || !state.quote) {
    return;
  }

  const username = usernameInput.value.trim();
  hideError(requestError);

  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(username)) {
    showError(
      requestError,
      "Use 2 to 30 letters, numbers, underscores, or hyphens for your username.",
    );
    usernameInput.focus();
    return;
  }

  state.requestLoading = true;
  requestButtonLabel.textContent = "Requesting ride…";
  requestButton.classList.add("is-loading");
  requestButton.setAttribute("aria-busy", "true");
  syncRequestButton();

  try {
    const data = await postJson("/api/rides", {
      quoteId: state.quote.id,
      username,
    });
    rememberUsername(username);
    state.ride = data.ride;
    renderRide(data.ride);
    setView("requested");
    focusWithoutScroll(requestedHeading);
  } catch (error) {
    showError(requestError, error.message);
  } finally {
    state.requestLoading = false;
    requestButtonLabel.textContent = "Request ride";
    requestButton.classList.remove("is-loading");
    requestButton.removeAttribute("aria-busy");
    syncRequestButton();
  }
});

planAnotherButton.addEventListener("click", () => {
  state.pickup = "";
  state.destination = "";
  state.quote = null;
  state.ride = null;
  tripForm.reset();
  usernameInput.value = "";
  hideError(estimateError);
  hideError(requestError);
  setView("trip");
  syncFareButton();
  syncRequestButton();
  focusWithoutScroll(pickupInput);
});

setView("trip");
syncFareButton();
syncRequestButton();
