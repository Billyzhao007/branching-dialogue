import {
  runDiagnoseEval,
  writeDiagnoseClaim,
} from "./diagnose_harness.js";

async function main() {
  const payload = await runDiagnoseEval();
  const path = writeDiagnoseClaim(payload);
  console.log(JSON.stringify(payload.summary, null, 2));
  console.log(`wrote ${path}`);
  if (!(payload.summary.exact_match_rate as number >= 0.95)) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
