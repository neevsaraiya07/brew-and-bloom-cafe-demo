# Brew & Bloom Café presentation

This deployment uses PostgreSQL and the full application. The Render blueprint
creates a free web service and a free database for the presentation.

The presentation seeds sample data and these demonstration accounts.

| Role | Email | Password |
| --- | --- | --- |
| Owner | owner@demo.test | Owner@12345 |
| Kitchen | chef@demo.test | Chef@12345 |
| Customer | riya@demo.test | Riya@12345 |

Open /staff for the team sign-in page and /account for customer sign-in.
The presentation accounts are public and must not be used for real customer data.
Online payments and email delivery require separately configured provider credentials.
Without them, checkout uses payment at the counter and booking confirmation appears
on screen. Free Render databases expire and free services may sleep.
