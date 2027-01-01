# Authentication and authorization

## How a request is checked

```text
Origin allowed?  → 403 UNTRUSTED_ORIGIN      (POST, PUT, PATCH, DELETE only)
Valid JWT?       → 401 UNAUTHENTICATED       signature, HS256, issuer, audience, subject, expiry
User in database → 401 UNAUTHENTICATED       exists, active, same tokenVersion
New password due → 403 PASSWORD_CHANGE_REQUIRED
Role allowed?    → 403 FORBIDDEN
```

The JWT holds only the user id and `tokenVersion`. Role, warehouse and active status are read from the database on every request, so changes apply immediately. If the database cannot be reached the answer is 503, not 401.

Unexpected errors are logged with their type, code and stack, but without their message: Prisma and PostgreSQL messages repeat query data, such as a password hash. The same applies to errors that nobody handled (`utils/crashHandlers.js`); the server then exits with code 1, and the hosting platform has to restart it.

## Endpoints

| Endpoint | Who |
|---|---|
| `POST /api/auth/register` | Anyone; always creates a customer |
| `POST /api/auth/login`, `POST /api/auth/logout` | Anyone |
| `POST /api/auth/logout-all`, `GET /api/auth/me` | Logged in * |
| `PATCH /api/users/me` | Logged in |
| `PATCH /api/users/me/password` | Logged in * |
| `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id` | Admin |
| `POST /api/users/:id/reset-password` | Admin, staff accounts only |

\* Also works while a password change is required.

Requests that change data need an `Origin` header equal to `CLIENT_URL`. Browsers add it; in Postman, add it yourself.

## Login cookie

| | Development | Production |
|---|---|---|
| Name | `stockflow_token` | `__Host-stockflow_token` |
| HttpOnly, SameSite=Strict, Path=/ | Yes | Yes |
| Secure | No (plain http on localhost) | Yes |
| Lifetime | 24 hours | 24 hours |

There are no CORS headers, because the browser reaches the API through the frontend's own origin.

## Logging out and revoking tokens

| Action | This browser | Copied tokens and other devices |
|---|---|---|
| **Log out** | Cookie removed | **Keep working until they expire (up to 24 hours)** |
| Log out from all devices | Revoked | Revoked |
| Change password | Gets a new token | Revoked |
| Admin deactivates or resets password | Revoked | Revoked |

Ordinary logout only clears the cookie. The server keeps no list of tokens, so it cannot cancel a single one. The last three actions increase `users.token_version`, which makes every older token of that user invalid. Activating an account again does not bring old tokens back.

## Roles and warehouses

`requireRole(...)` checks the role. For warehouse data, `warehouseScope(req.user)` returns a Prisma filter based on the warehouse stored in the database. Always combine it with `AND`; never take the warehouse of a staff member from the URL or body:

```js
where: { AND: [clientFilters, warehouseScope(req.user)] }
```

For a single record, answer 404 when it belongs to another warehouse.

## Frontend

The browser keeps no token and stores nothing: the cookie is HttpOnly, so the app asks `GET /api/auth/me` when it starts. Passwords never enter Redux, the address or browser storage.

| Page | Guest | Customer | Warehouse Staff, Inventory Manager, Admin |
|---|---|---|---|
| `/` | Yes | Yes | Yes |
| `/login`, `/register` | Yes | Sent to `/` | Sent to `/admin` |
| `/account`, `/change-password` | Sent to login | Yes | Yes |
| `/admin` | Sent to login | Access denied | Yes, but each page has its own roles |

- **Admin pages:** `client/src/routes/adminSections.jsx` lists every page with the roles that may use it. The list builds the menu and guards the routes. A page without roles is closed for everyone.
- **These guards are only for convenience.** The API checks every request itself.
- **Users page** (`/admin/users`, admin only): lists everybody, because the API has one list for staff and customers. Admins can add staff, change role and warehouse, reset a staff password, and deactivate any account. Customers can only be activated and deactivated. The page offers no changes to your own account, so nobody locks themselves out by mistake; the API only insists that one active admin remains.
- **Temporary password:** the user can only change it or log out.
- **Ended session:** recognised by the code `UNAUTHENTICATED`, not by status 401, because a wrong password on the login page is also a 401 (`INVALID_CREDENTIALS`).
- **Server unavailable:** the app says it could not check the login and offers a retry. It does not treat the user as logged out. A failed logout also says so, because only the server can remove the cookie.

Known limit: after logging out in one tab, another tab shows the old name until its next request.

## Password guessing

| Situation | Response |
|---|---|
| 5 failures from one IP for one account | Blocked for 5s, 10s, 20s ... up to 5 minutes |
| More than 10 failures for one account, from any IPs | Answers slow down, up to 3 seconds. Never blocked |
| 100 login or register requests from one IP in 15 minutes | Blocked until the 15 minutes are over |

So an attacker elsewhere cannot lock someone out. Someone on the *same* IP can delay a login by up to 5 minutes at a time. Counters are in memory: they reset on restart and are not shared between instances, so run one instance. Failures are forgotten after 15 minutes. An IPv6 network (/56) counts as one IP. Attempts that could not be checked because the database was down are not counted as failures, but they do count towards the 100 requests.

## Registered emails can be discovered

Login gives the same answer, in about the same time, for an unknown email and a wrong password. Registration cannot hide this: it answers `409 EMAIL_TAKEN` when the email is in use, so anyone can test whether an address has an account. The limit of 100 requests per IP only slows this down.

The usual solution is to always answer "check your inbox", which needs email verification. V1 accepts this limitation, because a customer must learn why registration failed.

## First admin and staff passwords

- `npm run admin:create` works only in a terminal and only while no admin exists. It never changes an existing account. Before connecting, it shows the database name and host and asks for confirmation; check the host if you have several Neon branches.
- New staff, and staff whose password was reset, must choose a new password after logging in.
- Create a second admin soon, on the Users page. If the only admin forgets the password, recovery needs direct database access.

## Production deployment

Vercel must forward `/api` to Render, so that the browser sees one origin. In `client/vercel.json`:

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://YOUR-API.onrender.com/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

| Variable on Render | Value |
|---|---|
| `NODE_ENV` | `production` |
| `CLIENT_URL` | The exact public frontend address, with `https` |
| `JWT_SECRET` | A new secret, different from development |
| `TRUST_PROXY_HOPS` | Number of proxies in front of Express; measure it, see below |
| `DATABASE_URL`, `DIRECT_URL` | Neon connection strings |

The server refuses to start in production without `https` in `CLIENT_URL`, a 32-character `JWT_SECRET` and `TRUST_PROXY_HOPS`.

**`TRUST_PROXY_HOPS` matters.** Too low, and all visitors share one IP, so one attacker can block everybody's login. Too high, and an attacker can fake their IP.

Check after deploying (none of this can be tested locally):

- [ ] Login works through the Vercel address, and the cookie is `__Host-`, Secure, HttpOnly and Strict
- [ ] The `Origin` header reaches Express unchanged
- [ ] `req.ip` is the visitor's real IP, and a forged `X-Forwarded-For` does not change it
- [ ] The API is not cached by Vercel

Vercel preview addresses cannot log in, because only `CLIENT_URL` is allowed.

## Not in V1

- Email verification.
- Password reset for customers. Both need an email service. A customer who forgets the password cannot recover the account.
- Refresh tokens and logging out one other device.
- Shared rate limits for several server instances.
