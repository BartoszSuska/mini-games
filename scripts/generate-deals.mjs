// Loads the TypeScript generator through Vite so the "@/..." imports resolve as they do in the app.
import { fileURLToPath } from "node:url"
import { runnerImport } from "vite"

const src = fileURLToPath(new URL("../src", import.meta.url))

const { module } = await runnerImport("/scripts/generateDeals.ts", {
    configFile: false,
    logLevel: "error",
    resolve: { alias: { "@": src } },
})
module.main(process.argv.slice(2))
