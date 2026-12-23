# Login rate limiting

SHATTAAN records failed credential-login attempts in the existing PostgreSQL
database. This uses the same Prisma runtime connection as the application and
does not add a hosted service or a process-local enforcement store.

- A normalized email identifier is limited to 5 failed attempts per 15-minute
  window.
- A client IP is limited to 30 failed attempts per 15-minute window when the
  request includes a valid `x-forwarded-for` client address. Vercel overwrites
  this header at its edge; deployments behind other proxies must confirm that
  the proxy overwrites it too.
- The database stores only HMAC-SHA-256 key hashes, counts, and window times.
  Raw email addresses and IP addresses are not stored in the limiter table.
- Login failures, rate-limited attempts, and unavailable limiter storage return
  the same generic credentials failure. No limiter errors or identifiers are
  logged.
- A successful login clears that email's failure count. IP failure counts stay
  active until their window expires.

The additive migration `20261223190000_add_auth_rate_limit` must be applied to
each intended non-production environment before this version can accept
logins. Until the table is available, the code fails closed. This migration has
not been applied or tested against a database as part of this change.

The current application exposes credential login as its only authentication
endpoint. Registration, password recovery, and email-verification endpoints
are not present; when added, they must use the shared durable limiter before
performing sensitive work and must keep account-enumeration-safe responses.

Unit tests cover the policy helpers without a database. This does not replace
an isolated PostgreSQL concurrency test or an end-to-end test through the
deployed Vercel proxy.
