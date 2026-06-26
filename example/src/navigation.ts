import { createNavigationContainerRef } from "@react-navigation/native";

// A module-level navigation ref so tap's `navigate` action can drive routing
// from outside React. Attach it to your <NavigationContainer ref={navigationRef}>.
export const navigationRef = createNavigationContainerRef();
