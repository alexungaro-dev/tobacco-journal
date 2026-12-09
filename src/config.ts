export const APP_NAME = "Tobacodex";
export const MODULES = [
  "dashboard",
  "pipes",
  "tobaccos",
  "cigars",
  "diary",
] as const;
export type Module = (typeof MODULES)[number];
