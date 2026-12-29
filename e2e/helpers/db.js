import { execFileSync } from "node:child_process";
import { cfg } from "./env.js";

// Assertions/mutations against ppp-db over ssh (the spec's "ssh ... docker exec ppp-db psql").
// SQL is piped via stdin to psql -i, so there's no nested shell-quoting to get wrong.
function psql(flags, sql) {
  return execFileSync(
    "ssh",
    ["-o", "BatchMode=yes", cfg.ssh, `docker exec -i ppp-db psql -U ${cfg.dbUser} -d ${cfg.dbName} ${flags}`],
    { encoding: "utf8", input: sql }
  ).trim();
}
// Single scalar (tuples-only, unaligned).
export const dbScalar = (sql) => psql("-tA", sql);
// Run statements (INSERT/UPDATE/DELETE).
export const dbExec = (sql) => psql("-v ON_ERROR_STOP=1", sql);
