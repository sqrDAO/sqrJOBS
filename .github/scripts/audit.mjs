// Fails when `npm audit` in the current folder reports a high or critical advisory,
// except the advisory IDs passed as arguments (each must have a reason next to it in ci.yml).
//
//   node ../.github/scripts/audit.mjs [GHSA-xxxx-xxxx-xxxx ...]
import { execFileSync } from "node:child_process";

const allowed = new Set(process.argv.slice(2));
let report;
try {
  report = execFileSync("npm", ["audit", "--json"], { encoding: "utf8" });
} catch (error) {
  // npm audit exits non-zero when it finds anything; the JSON is still on stdout.
  report = error.stdout;
}
const { vulnerabilities = {} } = JSON.parse(report);

const found = new Map();
for (const vuln of Object.values(vulnerabilities)) {
  for (const via of vuln.via) {
    if (typeof via !== "object") continue;
    if (via.severity !== "high" && via.severity !== "critical") continue;
    const id = via.url.split("/").pop();
    found.set(id, `${via.severity} ${via.name}: ${via.title} (${via.url})`);
  }
}

const blocking = [...found].filter(([id]) => !allowed.has(id));
for (const [id, line] of found) {
  console.log(`${allowed.has(id) ? "allowed " : "BLOCKING"} ${line}`);
}
for (const id of allowed) {
  if (!found.has(id)) console.log(`note: allowed ${id} no longer reported; remove it from ci.yml`);
}
if (blocking.length > 0) {
  console.error(`${blocking.length} high or critical advisory(ies). Upgrade, add an override, or allow it with a reason.`);
  process.exit(1);
}
console.log("No blocking high or critical advisories.");
