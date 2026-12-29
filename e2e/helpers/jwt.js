import crypto from "node:crypto";

// Mint a JWT for the OAuth-security tests. Used to forge the "stac" cookie an attacker controls:
//  - alg "none"  → unsigned token (must be rejected by the API's JwtBearer validation)
//  - alg "HS256" → signed; pass a WRONG secret to simulate a forgery, or the REAL secret
//    (PPP_JWT_SECRET) with a past exp to exercise the lifetime check.
// Claim names mirror the real token: nameid / email / role (ASP.NET maps these inbound to
// ClaimTypes.NameIdentifier / Email / Role). aud must be the client id (UPPERCASED, as JwtGenerator
// emits it) and iss the API url, so a forged token is well-formed and only fails on signature/lifetime.
const b64url = (input) => Buffer.from(input).toString("base64url");

export function mintJwt({
  nameid,
  email = "attacker@evil.test",
  role = "subscriber",
  aud,
  iss,
  expSecondsFromNow = 3600,
  alg = "none",
  secret = "",
  nowSeconds, // pass a fixed clock in tests (Date.now is fine here — this is a test process)
}) {
  const now = nowSeconds ?? Math.floor(Date.now() / 1000);
  const header = { alg: alg === "none" ? "none" : "HS256", typ: "JWT" };
  const payload = {
    nameid,
    email,
    role,
    aud,
    iss,
    iat: now - 60,
    nbf: now - 60,
    exp: now + expSecondsFromNow,
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  if (alg === "none") return `${signingInput}.`;
  const sig = crypto.createHmac("sha256", secret).update(signingInput).digest("base64url");
  return `${signingInput}.${sig}`;
}
