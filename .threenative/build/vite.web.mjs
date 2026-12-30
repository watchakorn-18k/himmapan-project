import { defineConfig, loadConfigFromFile, mergeConfig } from "vite";
import { createWebBrandPlugin } from "/Volumes/Extreme SSD/demo_game/node_modules/.pnpm/create-threenative@0.2.48_@threenative+assets@0.3.45_@threenative+core@0.3.43_@threenat_7410467a94a3f1d02fdd7411a2578eae/node_modules/create-threenative/dist/index.js";

const root = "/Volumes/Extreme SSD/demo_game";
const assets = "/Volumes/Extreme SSD/demo_game/public";
export default defineConfig(async ({ command, mode }) => {
  const own = (await loadConfigFromFile({ command, mode }, undefined, root))?.config ?? {};
  if (!(own.plugins ?? []).flat(Infinity).some((plugin) => plugin?.name === "threenative-web-brand"))
    own.plugins = [...(own.plugins ?? []), createWebBrandPlugin()];
  own.build = { target: "es2022", ...own.build };
  return mergeConfig(own, own.publicDir === undefined ? { publicDir: assets } : {});
});

