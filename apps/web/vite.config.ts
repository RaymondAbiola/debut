import { defineConfig } from "vite";

// GitHub Pages serves the app from /<repo>/, so the base path comes from the build
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
});
