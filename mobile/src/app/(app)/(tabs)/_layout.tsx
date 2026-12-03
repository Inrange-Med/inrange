import { Tabs } from "expo-router";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { color, font } from "@m/kit";

function TabIcon({ name, tint }: { name: "home" | "records" | "profile"; tint: string }) {
  return (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {name === "home" ? <Path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" /> : null}
    {name === "records" ? (
      <>
        <Rect x={5} y={3.5} width={14} height={17} rx={2.5} />
        <Path d="M9 8.5h6M9 12h6M9 15.5h4" />
      </>
    ) : null}
    {name === "profile" ? (
      <>
        <Circle cx={12} cy={8.5} r={3.8} />
        <Path d="M4.5 20.5c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4" />
      </>
    ) : null}
  </Svg>
  );
}
const icon = (name: "home" | "records" | "profile") =>
  function Icon({ color: tint }: { color: string }) {
    return <TabIcon name={name} tint={tint} />;
  };

/** Three places, as on the web: Home (the next step), Records (prescriptions, lab reports, payments) and Profile. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.ink3,
        tabBarStyle: { backgroundColor: color.paper, borderTopColor: color.hairCard },
        tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 11 },
        sceneStyle: { backgroundColor: color.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("home") }} />
      <Tabs.Screen name="records" options={{ title: "Records", tabBarIcon: icon("records") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("profile") }} />
    </Tabs>
  );
}
