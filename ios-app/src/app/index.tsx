import { liveActivity } from "@nextshell/live-activity";
import { Shell } from "@nextshell/native";
import { signIn } from "@nextshell/sign-in";
import { appleSignIn } from "@nextshell/sign-in/apple";
import { speech } from "@nextshell/speech";
import shell, { hasAppleSheet } from "../../shell.config";
import { siteUrl } from "../site";
import { TabBar } from "../tab-bar";

const config = { ...shell, url: siteUrl };
const PLUGINS = [speech, liveActivity, signIn, ...(hasAppleSheet ? [appleSignIn] : [])];

export default function App() {
  return <Shell config={config} plugins={PLUGINS} renderTabBar={(props) => <TabBar {...props} />} />;
}
