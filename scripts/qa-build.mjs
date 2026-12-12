import { spawnSync } from "node:child_process";
import { qaEnv } from "./qa-env.mjs";
const result = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
  env: qaEnv,
  stdio: "inherit",
  windowsHide: true,
});
process.exitCode = result.status ?? 1;
