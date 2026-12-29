import { dbExec } from "./db.js";
import { cfg } from "./env.js";

// SQL LIKE pattern (inside a quoted literal) for the addresses uniqueEmail() makes. The base comes from the
// environment, so its wildcards and quotes are escaped: this pattern decides which users get DELETED.
export const registeredPattern = (base) => `${base.replace(/[\\%_]/g, "\\$&").replace(/'/g, "''")}+%@gmail.com`;

// Remove the ppp-db rows the suite creates, so re-runs don't accumulate junk (registered users, e2e
// video fixtures, their prices/entitlements/jobs). Idempotent and scoped: it touches ONLY test-owned
// rows — never the seeded consumer (its address has no "+"), the admin, or real content.
export function cleanupDatabase() {
  // The one-time-purchase (T5-T7) + C4 fixture video ids, and the uploaded C1/C5 videos (by title).
  const VIDX = "a1050000-0000-0000-0000-000000000001";
  const VIDY = "a1050000-0000-0000-0000-000000000002";
  const VIDC4 = "a1050000-0000-0000-0000-0000000000c4";
  const REGISTERED = registeredPattern(cfg.registerBase); // T1/T4 ephemeral registrations (Gmail +addressing)

  dbExec(`
    -- e2e fixture videos: their ContentPrices + Entitlements (TargetType 0 = video)
    DELETE FROM "ContentPrices" WHERE "TargetType"=0 AND "TargetId" IN ('${VIDX}','${VIDY}','${VIDC4}');
    DELETE FROM "Entitlements"  WHERE "TargetType"=0 AND "TargetId" IN ('${VIDX}','${VIDY}','${VIDC4}');
    -- uploaded C1/C5 videos: ProcessingJobs (child) before VideosMetadata (parent) to respect the FK.
    DELETE FROM "ProcessingJobs" WHERE "Title" IN ('E2E creator upload','E2E full cycle');
    DELETE FROM "VideosMetadata" WHERE "Id" IN ('${VIDX}','${VIDY}','${VIDC4}')
        OR "Name" IN ('E2E creator upload','E2E full cycle','PPP premium X (e2e)','PPP premium Y (e2e)','PPP C4 video (e2e)');

    -- Ephemeral registered users (T1/T4): delete FK children first, then the users themselves. The
    -- "+" pattern never matches the seeded consumer, so this is safe.
    DELETE FROM "Addresses"        WHERE "UserId" IN (SELECT "Id" FROM "AspNetUsers" WHERE "Email" LIKE '${REGISTERED}');
    DELETE FROM "AspNetUserClaims" WHERE "UserId" IN (SELECT "Id" FROM "AspNetUsers" WHERE "Email" LIKE '${REGISTERED}');
    DELETE FROM "AspNetUserLogins" WHERE "UserId" IN (SELECT "Id" FROM "AspNetUsers" WHERE "Email" LIKE '${REGISTERED}');
    DELETE FROM "AspNetUserRoles"  WHERE "UserId" IN (SELECT "Id" FROM "AspNetUsers" WHERE "Email" LIKE '${REGISTERED}');
    DELETE FROM "AspNetUserTokens" WHERE "UserId" IN (SELECT "Id" FROM "AspNetUsers" WHERE "Email" LIKE '${REGISTERED}');
    DELETE FROM "Entitlements"     WHERE "UserId" IN (SELECT "Id" FROM "AspNetUsers" WHERE "Email" LIKE '${REGISTERED}');
    DELETE FROM "AspNetUsers"      WHERE "Email" LIKE '${REGISTERED}';
  `);
}
