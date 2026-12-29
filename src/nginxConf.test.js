import fs from "fs";
import path from "path";

// nginx drops inherited add_header lines in any block that has its own, so the HTML shell's location must repeat them.
const conf = fs.readFileSync(path.join(__dirname, "..", "nginx.conf"), "utf8");
const FRAMING = [`add_header Content-Security-Policy "frame-ancestors 'none'" always;`, `add_header X-Frame-Options "DENY" always;`];

test("the HTML shell refuses to be framed", () => {
  const shell = conf.match(/location = \/index\.html \{([\s\S]*?)\n {4}\}/)[1];
  for (const line of FRAMING) expect(shell).toContain(line);
});

test("so does everything else the server answers", () => {
  const beforeLocations = conf.slice(conf.indexOf("server {"), conf.indexOf("location / {"));
  for (const line of FRAMING) expect(beforeLocations).toContain(line);
});
