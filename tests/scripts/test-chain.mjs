import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const revision = "b3901a5cd4bfd611b9e4716bad7010c1942e700f";
const sourceRoot = resolve(root, process.argv[2] ?? `.tools/gno-${revision}`);
const localGo = resolve(root, ".tools/go/bin", process.platform === "win32" ? "go.exe" : "go");
const go = process.env.GO_BINARY ?? (existsSync(localGo) ? localGo : "go");
const destination = resolve(sourceRoot, "gno.land/pkg/integration/exitmarket_project_test.go");
const source = resolve(root, "tests/chain/exitmarket_chain_test.go");

if (!existsSync(resolve(sourceRoot, "go.mod"))) {
  throw new Error(`Pinned Gno source not found at ${sourceRoot}. See README for setup.`);
}

// Run under the upstream module so its exact dependency graph and official node
// helpers are used. Preserve any prior local fixture, and never edit upstream APIs.
const previous = existsSync(destination) ? readFileSync(destination) : undefined;
try {
  writeFileSync(destination, readFileSync(source));
  const result = spawnSync(go, ["test", "-run", "^TestExitMarketChain$", "-count=1", "-v", "-timeout", "3m", "./gno.land/pkg/integration"], {
    cwd: sourceRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      CGO_ENABLED: "0",
      GOCACHE: resolve(root, ".tools/go-cache"),
      GOMODCACHE: resolve(root, ".tools/go-mod"),
      GNOROOT: sourceRoot,
      EXITMARKET_REALM_DIR: resolve(root, "contract"),
    },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if (previous) writeFileSync(destination, previous);
  else unlinkSync(destination);
}
