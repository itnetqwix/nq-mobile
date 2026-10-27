import { createDrawerNavigator } from "@react-navigation/drawer";
import React from "react";
import { layout, radii, useThemeColors } from "../theme";
import { DashboardDrawerContent } from "./DashboardDrawerContent";
import { MainTabs } from "./MainTabs";
import type { DashboardDrawerParamList } from "./types";

const Drawer = createDrawerNavigator<DashboardDrawerParamList>();

export function DashboardDrawerShell() {
  const c = useThemeColors();
  return (
    <Drawer.Navigator
      drawerContent={(props) => <DashboardDrawerContent {...props} />}
      screenOptions={{
        headerShown: false,
        drawerType: "front",
        // Backdrop fades with drawer progress; panel slides from the edge (default).
        overlayColor: c.scrim,
        drawerStyle: {
          width: layout.drawerWidth,
          backgroundColor: c.surface,
          borderTopRightRadius: radii.xl,
          borderBottomRightRadius: radii.xl,
          overflow: "hidden",
        },
        swipeEdgeWidth: 28,
      }}
    >
      <Drawer.Screen
        name="Tabs"
        component={MainTabs}
        options={{ title: "", headerShown: false, header: () => null }}
      />
    </Drawer.Navigator>
  );
}
