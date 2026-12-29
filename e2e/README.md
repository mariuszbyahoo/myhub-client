# E2E

| Suite | Command | Target |
|---|---|---|
| Auth smoke (`auth-smoke/`) | `npm run test:auth` | Any instance with the SPA account screens, production included, see below |
| Unit tests of the mail and environment helpers (`unit/`) | `npm run test:unit` | None: no browser, no network beyond a local stub |
| Consumer, creator and security journeys (`tests/`) | `npm test` | The ppp demo tenant. Needs SSH to its box, and its teardown deletes test rows there and archives Stripe test prices. Env: "Journeys and dashboard" below |
| Dashboard (`full-e2e-dashboard.mjs`) | `node full-e2e-dashboard.mjs` | The live main instance: signs in, uploads a film, plays it |
| Purple test (`purple.mjs`) | `node purple.mjs [outDir]` | Any instance with at least one film. Repaints every colour token in the browser and fails on colours a tenant palette cannot reach. Env is documented in the file |

The two Playwright suites have separate Playwright configs, so the auth smoke never triggers the ppp teardown.

# Journeys and dashboard: environment

Accounts, passwords, the SSH target and the database login have no default. A script fails with the name of the variable
when it reads one that is missing or blank. Keep the values in a secret store, never in the repo.

| Variable | Value |
|---|---|
| `ADMIN_EMAIL`, `CREATOR_PASS` | The creator/admin account (`ADMIN_PASSWORD` of the API) |
| `CONSUMER_EMAIL`, `CONSUMER_PASS` | The seeded consumer |
| `REGISTER_EMAIL_BASE` | Part before `+` of the Gmail addresses the suite registers. The teardown deletes every user matching `<base>+…@gmail.com` |
| `REGISTER_PASS` | Password for those registrations; needs an uppercase character |
| `PPP_BUYER_EMAIL`, `PPP_BUYER_PASS` | One-time-purchase account, created by the suite with the consumer's password hash: the password must equal `CONSUMER_PASS` |
| `PPP_SUB_EMAIL`, `PPP_SUB_PASS` | Subscribe-journey account, same rule |
| `PPP_SSH` | SSH target of the box, `<user>@<host>` |
| `PPP_DB_USER`, `PPP_DB_NAME` | Database user and name |
| `DASHBOARD_EMAIL`, `DASHBOARD_PASS` | `full-e2e-dashboard.mjs` only: an account that may upload. It also needs `CLIENT_ID` |
| `STRIPE_TEST_KEY` | Payment journeys only; without it they fail and the teardown skips Stripe |
| `PPP_JWT_SECRET` | Optional; without it the expired-token test is skipped |
| `PPP_BASE_URL`, `PPP_API_ADDRESS`, `PPP_CLIENT_ID`, `PPP_STRIPE_PRODUCT`, `PPP_SUB_PRICE` | Optional; public hosts and ids, default to ppp |

# Auth smoke

Five scenarios in a real browser against a deployed instance:

1. login without 2FA → `/library`, `/auth/isAuthenticated` says `true`
2. login + TOTP code → `/library`
3. login + recovery code → `/library`
4. logout → a protected route goes to `/login`
5. forgot password → link from the reset mail → reset → login with the new password (and TOTP)

CI does not run it. Against production it uses real accounts and real mail: read "Run against production" first.

It is a port of the `e2e/` folder of a sibling client (KAN-247) and uses the same variables.

## What MyHub dev needs

- A client with the SPA account screens (every MyHub build has them).
- The API with `AUTH_UI_MODE=Spa`, `AUTH_ACCOUNT_API_ENABLED=true` and `AUTH_REGISTRABLE_DOMAIN` set in `deploy/.env` on
  the box.
- The SMTP sink and the seeded 2FA account, both described in `e2e/README.md` of the backend repo
  (`MyHub.VideoHosting`, "Staging/dev smoke"). While the sink is on, no mail from dev reaches a real inbox.
- A second account **without** 2FA and with a confirmed email. Register it once by hand; with the sink on, the
  confirmation mail is in the sink. Do not use an admin account: signing in as one can redirect to Stripe onboarding.

## Mail modes

Scenario 5 reads the reset mail in one of two ways, selected by `E2E_MAIL_MODE`:

| Mode | Reads from | Use for |
|---|---|---|
| `sink` (when unset) | The smtp4dev sink of the target stack | dev, staging |
| `imap` | The inbox of a real test mailbox | Production, which has no sink |

Both take the newest mail sent to `E2E_2FA_EMAIL` since just before the request. The mail server's clock is compared with
the clock of the machine running the smoke, so keep the latter in sync. `imap` waits up to 60 s, looks only in `INBOX`
(not in spam), and deletes the reset mail once it has the link. Use a mailbox that exists only for this test. The
connection is always encrypted: TLS on port 993, required STARTTLS on any other port.

`auth-smoke/helpers/mail.js` has one function per kind of mail, with the same options, modes and timeouts:

| Function | Returns |
|---|---|
| `waitForResetLink` | The password-reset link (`/account/reset-password?…`). Scenario 5 uses it |
| `waitForConfirmLink` | The sign-up confirmation link (`/account/confirm-email?…`). For scripts that register a test account; no scenario uses it yet |

```js
const settings = mailSettings(); // E2E_MAIL_MODE and the variables of that mode
const since = new Date(); // just before the registration
// ... register `email` ...
const link = await waitForConfirmLink({ settings, to: email, since, clientUrl });
```

Open the link in a browser: the screen behind it confirms the account. `clientUrl` is the client's origin without a
trailing slash. Both functions fail when no mail arrives in time, and when the newest mail has no such link to
`clientUrl`. In `imap` mode the mail is deleted once its link was read.

## Environment

Every value comes from the environment and nothing belongs in the repo. Only `E2E_MAIL_MODE` has a default.

| Variable | Value |
|---|---|
| `E2E_CLIENT_URL` | Client origin, https |
| `E2E_API_URL` | Origin of the API that client was built for, https |
| `E2E_EMAIL`, `E2E_PASSWORD` | The account without 2FA |
| `E2E_2FA_EMAIL`, `E2E_2FA_PASSWORD`, `E2E_2FA_TOTP_SECRET`, `E2E_2FA_RECOVERY_CODES` | The seeded account, same values as given to the seed script (the TOTP secret must have at least 26 characters) |
| `E2E_MAIL_MODE` | `sink` (default) or `imap` |
| `SMTP_SINK_URL` | `sink` mode only. The sink's API, normally an SSH tunnel: `http://127.0.0.1:5080` |
| `E2E_IMAP_HOST`, `E2E_IMAP_PORT` | `imap` mode only. The IMAP server of the test mailbox |
| `E2E_IMAP_USER`, `E2E_IMAP_PASSWORD` | `imap` mode only. Its login. Mail to `E2E_2FA_EMAIL` must arrive in this mailbox |

## Run against dev or staging

```sh
cd e2e
npm ci
npx playwright install chromium

# From a clone of the backend repo, with the E2E_2FA_* variables exported. Before EVERY run:
node <backend-clone>/e2e/seed-2fa-user.mjs | ssh <box> docker exec -i <db-container> psql -v ON_ERROR_STOP=1 -U <db-user> -d <db-name>

npm run test:auth
```

Seed before every run because the run uses up the first recovery code and leaves the 2FA account with a random password.

The API limits sign-ins, so frequent runs fail with "Too many attempts": at most 5 second-factor attempts per account in
5 minutes (a run makes 3) and 3 reset mails per address in an hour (a run makes 1).

Traces are off because they would record passwords and codes. A failed scenario leaves a screenshot and a page snapshot in
`test-results/auth-smoke/` (git-ignored). Look at them before sharing: they can show a typed code.

## Run against production

Production has no sink and the seed script of the backend repo is for staging and dev only, so the accounts are real ones,
created by hand in the app:

- `E2E_EMAIL`: an account without 2FA, with a confirmed email.
- `E2E_2FA_EMAIL`: a second account used by nothing else, whose address delivers to the test mailbox. Turn on 2FA and keep
  the authenticator key (`E2E_2FA_TOTP_SECRET`) and the recovery codes (`E2E_2FA_RECOVERY_CODES`).

Neither may be an admin account. The client and the API must be in SPA mode, as described for dev above. Export the
variables from a secret store, with `E2E_MAIL_MODE=imap` and the four `E2E_IMAP_*` variables, then:

```sh
cd e2e
npm ci
npx playwright install chromium
npm run test:auth
```

Without seeding, the 2FA account has to be restored by hand before the next run: the run leaves it with a random password
and uses up the first recovery code. Set the password back to `E2E_2FA_PASSWORD` through "forgot password", and remove the
used code from `E2E_2FA_RECOVERY_CODES`. That reset counts towards the limit of 3 reset mails per hour.

## Local stack

Run the API in Development with `ApiUrl=https://localhost:<port>`, `ClientUrl=https://localhost:<port>`,
`Auth__UiMode=Spa`, `Auth__AccountApi__Enabled=true` and `Auth__RegistrableDomain=localhost`, and serve a client build over
https on `localhost`. The smoke accepts self-signed certificates only when `E2E_CLIENT_URL` is on `localhost`.

A client served from `localhost` cannot be used with a remote API: the session cookies need both on the same site.
