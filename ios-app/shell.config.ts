import { defineShell } from "@nextshell/native/config";

/** A second site the app can switch to (src/site.ts). Leave it unset for a release. */
export const devUrl = process.env.EXPO_PUBLIC_DEV_URL || undefined;

/** Apple's own sign-in sheet, which only a paid developer account can sign. Without it the app opens Apple's page. */
export const hasAppleSheet = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "1";

export default defineShell({
  name: "Crab.ai",
  url: "https://crabai-bay.vercel.app",
  // Each icon must also exist as a ".fill" symbol, for the selected tab.
  tabs: [
    { title: "Home", path: "/", icon: "house" },
    { title: "Planner", path: "/planner", icon: "list.bullet.clipboard" },
    { title: "Chat", path: "/chat", icon: "message" },
    { title: "Settings", path: "/settings", icon: "gearshape" },
  ],
  // The site has its own titles and back buttons. Only a sheet needs a header, to close it.
  header: false,
  rules: [
    { path: "/terms", open: "sheet", header: true },
    { path: "/privacy", open: "sheet", header: true },
  ],
  // The page colours of the Crab theme, from the site's globals.css.
  background: { light: "#f0f2f6", dark: "#101215" },
});
