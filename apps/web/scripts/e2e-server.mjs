import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const suite = process.env.NEXT_DIST_DIR;
const mode = process.argv[2];
if (!/^\.next-e2e-[a-z]+$/.test(suite ?? "") || !["start", "dev"].includes(mode)) {
  throw new Error("Servidor E2E exige uma suíte e um modo válidos.");
}

const declarations = join(web, "next-env.d.ts");
const original = existsSync(declarations) ? readFileSync(declarations, "utf8") : null;
const temporary = mkdtempSync(join(web, suite + "-")).slice(web.length);
const distDir = temporary + "/build";
const tsconfig = temporary + "/tsconfig.json";
const env = { ...process.env, NEXT_DIST_DIR: distDir, NEXT_TSCONFIG_PATH: tsconfig };
let child;
let interrupted;

function stop(signal) {
  interrupted ??= signal;
  child?.kill(signal);
}

function next(...args) {
  return new Promise((resolve, reject) => {
    child = spawn(process.execPath, ["node_modules/next/dist/bin/next", ...args], {
      cwd: web, env, stdio: "inherit",
    });
    child.once("error", reject);
    child.once("close", (code) => resolve(code ?? 1));
  });
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
try {
  writeFileSync(join(web, tsconfig), JSON.stringify({
    extends: "../tsconfig.e2e.json",
    include: ["../next-env.d.ts", "../**/*.ts", "../**/*.tsx", "build/types/**/*.ts", "build/dev/types/**/*.ts"],
    exclude: ["../node_modules", "../.next", "../.next-*"],
  }));
  const flags = ["--hostname", "127.0.0.1", "--port", "3100"];
  const buildCode = mode === "start" ? await next("build") : 0;
  process.exitCode = buildCode || (interrupted ? 1 : await next(mode, ...flags));
} finally {
  try {
    // O Next gera este arquivo na raiz, inclusive com um tsconfig separado.
    if (existsSync(declarations) && readFileSync(declarations, "utf8").includes(`"./${distDir}/`)) {
      if (original === null) rmSync(declarations);
      else writeFileSync(declarations, original);
    }
  } finally {
    rmSync(join(web, temporary), { recursive: true, force: true });
  }
}
