import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  // Les gabarits de planche du plugin de croissance : du HTML de canvas Claude
  // Design et une bibliothèque tierce minifiée, rangés là pour être recopiés,
  // pas exécutés. Rien d'applicatif à linter.
  { ignores: ["plugins/**/gabarits/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "prefer-const": "off"
    }
  }
];

export default eslintConfig;
