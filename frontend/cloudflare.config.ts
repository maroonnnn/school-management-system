import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "school-management-system",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-11-27",
    observability: {
      enabled: true,
    },
    env: {
      NODE_ENV: bindings.text("production"),
      TRUST_PROXY: bindings.text("1"),
      CORS_ORIGIN: bindings.text("https://school-management-system.moe-sy.workers.dev"),
      DATABASE_URL: bindings.secret(),
      JWT_SECRET: bindings.secret(),
      FACE_KEY: bindings.secret(),
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
  },
});
