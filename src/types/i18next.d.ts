import "i18next"

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation"
    keySeparator: false
    nsSeparator: false
    resources: {
      translation: typeof import("../locales/en.json")
    }
  }
}
