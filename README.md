# ServiceHub

A marketplace for finding and booking local service businesses (plumbers, electricians, roofers, cleaners…), in the style of Uber Eats.

## Run it

```bash
docker compose -p servicehub up -d --build
```

Open http://localhost:3000. Stop with `docker compose -p servicehub down` (add `-v` to wipe the database).

Use a different port: `APP_PORT=8080 docker compose -p servicehub up -d`.

## Demo accounts

All use the password `password123`:

| Role     | Email                |
|----------|----------------------|
| Customer | `customer@demo.test` |
| Business | `business@demo.test` (Rivera Plumbing Co.) |
| Business | `owner2@demo.test` … `owner15@demo.test` |

The demo businesses are spread across the Phoenix metro (Phoenix, Scottsdale, Tempe, Mesa, Chandler, Gilbert, Glendale), with prices set to rough 2026 Phoenix-area ranges from public cost guides. They are sample data only — real businesses set their own prices.

Turn demo data off with `SEED_DEMO=false` (on a fresh database).

## Features

**Customers:** sign up / log in, browse 13 business types, search by keyword (matches business, type, or service names), filter by city, sort by rating / price / reviews, view a business's services, prices and reviews, request a booking (date, time, address, notes), track and cancel bookings, review completed jobs.

**Businesses:** sign up with a business type, city, rate and description; manage services and prices; accept / decline / complete / cancel booking requests; see stats (requests, upcoming jobs, earnings, rating); edit their profile.

## Stack

- `app/` — Node.js + Express API with a vanilla-JS single-page front end in `app/public/`
- PostgreSQL 16 (schema in `app/src/schema.sql`, created automatically on start)
- Auth: bcrypt-hashed passwords + JWT

Booking lifecycle: `pending → accepted | declined`, `accepted → completed | cancelled`; customers can cancel while pending or accepted.

## Production notes

Set a strong `JWT_SECRET` and change the Postgres password in `docker-compose.yml` before deploying anywhere public. Payments are not implemented — bookings are requests that the business confirms.
