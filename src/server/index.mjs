import { existsSync } from "node:fs";
import { createApp } from "./app.mjs";
import { loadConfig } from "./config.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");

const config = loadConfig();
if (!existsSync(config.converterPath)) throw new Error("X2T_PATH does not point to an existing file.");
if (!existsSync(config.engineDir)) throw new Error("The engine has not been built. Run: npm run engine");

const app = await createApp(config);
console.log(`Ready at ${await app.listen(config.port)} with ${app.fontFamilies.length} font families`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
