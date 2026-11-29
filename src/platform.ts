export const isChromeApp = import.meta.env.MODE === "chrome";
export const publicPath = (path: string) =>
  new URL(
    path.replace(/^\//, ""),
    new URL(import.meta.env.BASE_URL, location.origin),
  ).href;
