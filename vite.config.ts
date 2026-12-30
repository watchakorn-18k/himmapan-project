import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { threenative } from "create-threenative";
import { defineConfig, loadEnv } from "vite";

// `threenative()` is every plugin the kits share; add the game's own after it.
export default defineConfig({
  // GitHub Pages sets "./" to serve from /<repo>/. `threenative build` fails on an absolute sub-path.
  base: loadEnv("", ".", "BASE_PATH").BASE_PATH ?? "/",
  plugins: [threenative(), react(), tailwindcss()],
});
