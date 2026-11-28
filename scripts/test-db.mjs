// Runs the database security tests (supabase/tests/*.sql) against the linked Supabase project.
// Each test file rolls itself back, so the database is left unchanged.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

const files = readdirSync("supabase/tests").filter((f) => f.endsWith(".sql"));
let failed = false;
for (const file of files) {
  let out = "";
  try {
    out = execFileSync("npx", ["supabase", "db", "query", "--remote", "--yes", "-f", `supabase/tests/${file}`], {
      encoding: "utf8",
      shell: process.platform === "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    // The test always ends by raising an exception, so a non-zero exit is expected.
    out = `${e.stdout ?? ""}${e.stderr ?? ""}`;
  }
  const pass = out.match(/ALL_\w+_PASSED \(\d+ checks\)/);
  const fail = out.match(/FAIL: [^"\\]*/);
  if (pass && !fail) console.log(`✓ ${file}: ${pass[0]}`);
  else {
    failed = true;
    console.error(`✗ ${file}: ${fail ? fail[0] : "unexpected output"}\n${fail ? "" : out.slice(0, 2000)}`);
  }
}
process.exit(failed ? 1 : 0);
