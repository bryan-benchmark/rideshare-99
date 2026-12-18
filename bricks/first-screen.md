# First screen: where the rider starts

This is the first screen a customer sees. It gets a rider from "where I am" to "where I am going" and shows the cost before they ask for a ride.

A rider can see a fare before making an account. A username is enough when they ask for a ride. Do not ask for a real name or an email.

## Start flow

1. The rider opens Rideshare 99.
2. The app asks "Where are you?" and fills in the pickup from the phone's location. The rider can change it.
3. The rider enters the destination.
4. The rider taps "See fare".
5. The screen shows a map with pickup A and drop-off B, the trip estimate, and the full cost.
6. The rider taps "Request ride".

## Screen 1: pickup and destination

```
+--------------------------------------+
| Rideshare 99                   Help  |
+--------------------------------------+
| Where are you?                       |
| (o) 123 Main St, Your city      Edit |
|                                      |
| Where are you going?                 |
| [ Enter a place or address         ] |
|                                      |
| [          See fare          ]       |
|                                      |
| No account needed to see a fare.     |
| A username is enough to book.        |
+--------------------------------------+
```

"See fare" stays disabled until the rider enters a destination.

## Screen 2: fare before booking

```
+--------------------------------------+
| < Change trip                    Help |
+--------------------------------------+
| [ map: pickup A  ->  drop-off B    ] |
|                                      |
| 123 Main St, Your city               |
| to City Hall                         |
| 3.2 mi | about 10 min                |
+--------------------------------------+
| Fare                       $12.40    |
| Driver keeps               $12.28    |
| Shared infrastructure       $0.12    |
| Outside owner               $0.00    |
+--------------------------------------+
| The driver keeps the fare in your    |
| city. An outside owner gets nothing. |
|                                      |
| [         Request ride        ]      |
+--------------------------------------+
```

The map, distance, time, and fare in this sketch are example data. The screen must show real values before it is built.

## What every rider sees here

- Where they are, with a pickup they can edit.
- Where they are going, with a map that shows both points.
- What the ride costs, before they request it.
- Who keeps the money: the driver keeps the fare, minus one cent of each dollar for shared infrastructure, and an outside owner gets $0.00.
- A "Help" link on every screen.

## Next build step

Turn this sketch into the first web page with pickup and destination fields, the fare calculation, and a "Request ride" button that is not yet connected to a live service.
