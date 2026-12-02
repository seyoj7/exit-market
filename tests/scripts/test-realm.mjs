import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const toolsDir = resolve(root, ".tools");
const binary = process.env.GNO_BINARY ?? resolve(toolsDir, process.platform === "win32" ? "gno.exe" : "gno");
const gnoRoot = process.env.GNOROOT ?? resolve(toolsDir, "gno-b3901a5cd4bfd611b9e4716bad7010c1942e700f");
if (!existsSync(binary)) throw new Error(`Gno runner not found: ${binary}`);
if (!existsSync(resolve(gnoRoot, "gnovm/stdlibs"))) throw new Error(`Gno source not found: ${gnoRoot}`);

mkdirSync(toolsDir, { recursive: true });
const stage = mkdtempSync(resolve(toolsDir, "exitmarket-tests-"));
try {
  const contractDir = resolve(root, "contract");
  copyFileSync(resolve(contractDir, "gnomod.toml"), resolve(stage, "gnomod.toml"));
  copyFileSync(resolve(contractDir, "exitmarket.gno"), resolve(stage, "exitmarket.gno"));
  const unitDir = resolve(root, "tests/unit");
  for (const name of readdirSync(unitDir)) {
    if (name.endsWith("_test.gno")) copyFileSync(resolve(unitDir, name), resolve(stage, name));
  }
  const result = spawnSync(binary, ["test", "-v", "."], {
    cwd: stage,
    stdio: "inherit",
    env: { ...process.env, GNOROOT: gnoRoot },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  // Remove only this runner's newly created staging directory, never sources.
  if (dirname(stage) !== toolsDir || !basename(stage).startsWith("exitmarket-tests-")) {
    throw new Error(`Refusing to remove an unexpected test directory: ${stage}`);
  }
  rmSync(stage, { recursive: true, force: true });
}
