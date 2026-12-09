export const APP_NAME = "Tobacodex";
export const APP_SUBTITLE = "Your Personal Tobacco Compendium";
export const MODULES = [
  "dashboard",
  "pipes",
  "tobaccos",
  "cigars",
  "diary",
] as const;
export type Module = (typeof MODULES)[number];
