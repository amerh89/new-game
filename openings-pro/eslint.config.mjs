import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated service worker:
    "public/sw.js",
    "public/swe-worker*.js",
    // Vendored Stockfish worker (GPL). Do not lint the generated build.
    "public/engine/**",
  ]),
]);

export default eslintConfig;
