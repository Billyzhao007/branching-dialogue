import { runMergeEval, writeMergeClaim } from "./merge_harness.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

async function main() {
  const oracle = await runMergeEval({ mode: "oracle" });
  const biased = await runMergeEval({ mode: "biased" });
  const path = writeMergeClaim(oracle);

  const contrastRel = "results/claims/merge_oracle_vs_biased.json";
  const contrastPath = join(ROOT, contrastRel);
  mkdirSync(dirname(contrastPath), { recursive: true });
  writeFileSync(
    contrastPath,
    JSON.stringify(
      {
        claim_id: "eval.merge.oracle_vs_biased",
        claim:
          "Oracle merge retains both-side facts; biased A-only merge drops B coverage.",
        command: "npm run eval:merge",
        result_path: contrastRel,
        oracle: oracle.summary,
        biased: biased.summary,
        ok:
          (oracle.summary.avg_coverage_both as number) >= 0.99 &&
          (biased.summary.avg_coverage_b as number) < 0.5,
        generated_at: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  console.log(JSON.stringify({ oracle: oracle.summary, biased: biased.summary }, null, 2));
  console.log(`wrote ${path}`);
  console.log(`wrote ${contrastPath}`);
  if (!(oracle.summary.avg_coverage_both as number >= 0.99)) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
