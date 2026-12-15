import { defineConfig } from "i18next-cli"

export default defineConfig({
  locales: ["en", "de"],
  extract: {
    input: ["src/**/*.{js,jsx,ts,tsx}"],
    output: "src/locales/{{language}}.json",
    defaultNS: "translation",
    keySeparator: false,
    nsSeparator: false,
    contextSeparator: "_",
    pluralSeparator: "_",
    indentation: 2,
    sort: true,
    functions: ["t", "*.t"],
    transComponents: ["Trans"],
  },
})
