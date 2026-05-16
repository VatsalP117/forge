import { rm } from "node:fs/promises"

import solidPlugin from "@opentui/solid/bun-plugin"

await rm("./dist", { recursive: true, force: true })

const result = await Bun.build({
  entrypoints: ["./src/index.ts"],
  outdir: "./dist",
  target: "bun",
  plugins: [solidPlugin],
  minify: true,
  sourcemap: "external",
})

if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exitCode = 1
}
