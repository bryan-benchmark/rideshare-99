# First rider page

This turns the first-screen sketch into a working page. A rider can enter a pickup and destination, see the fare split, and request a ride with only a username.

## What works

- Pickup and destination fields. "See fare" stays disabled until both are filled.
- Place search with Nominatim and a driving route with OSRM. No map key is needed.
- Fare estimate: $2.50 base, $1.25 per mile, $0.25 per minute, $5.00 minimum, $1,000 maximum.
- Fare split from `src/fare.js`: the driver keeps the fare, one cent of each dollar goes to shared infrastructure, and an outside owner gets $0.
- A username is required to request a ride. No real name or email is asked for.
- "Request ride" saves the request in server memory and shows a reference. The page says that driver matching is not live yet.
- "Change trip", "Plan another ride", and a Help link on the page.
- Phone and desktop layouts.

## Run it

```sh
npm start
```

Open `http://localhost:3000`. Set `PORT` to use another port, for example `PORT=4000 npm start`.

Run the checks with `node --test`.

## Limits

- Place search and routes need internet access and use public OpenStreetMap demo services. The page shows the required attribution.
- Fare quotes and ride requests live in memory and are lost when the server stops.
- There are no accounts, payments, driver matching, or live support yet.
- The fare rule stays in `src/fare.js`. Do not pay an outside owner.

## Files

- `src/server.js`: serves the page and the `/api/estimate` and `/api/rides` endpoints.
- `src/estimate.js`: turns distance and time into a fare with `splitFare`.
- `src/location.js`: place search and driving route calls.
- `public/index.html`, `public/styles.css`, `public/app.js`: the rider page.
