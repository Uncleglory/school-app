import { defineConfig, globalIgnores } from "eslint/config";
import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const compat = new FlatCompat({
  baseDirectory: dirname(fileURLToPath(import.meta.url)),
});

const eslintConfig = defineConfig([
  ...compat.config({ extends: ["next/core-web-vitals", "next/typescript"] }),
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  {
    // Legacy catch-clause and form-handler `any` types are reported as warnings
    // until they are replaced one module at a time. All other rules stay errors.
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
  },
]);

export default eslintConfig;
