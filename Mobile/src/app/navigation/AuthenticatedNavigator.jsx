import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NAVIGATORS } from './routes';
import { routeIdentity } from './integration';
import { FEATURE_ROUTES, featureOptions } from './featureRoutes';
import { BOUND_SCREENS } from './RouteScreen';
import MainTabsNavigator from './MainTabsNavigator';
const Stack = createNativeStackNavigator();
export default function AuthenticatedNavigator() {
  return (
    <Stack.Navigator
      initialRouteName={NAVIGATORS.MAIN_TABS}
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name={NAVIGATORS.MAIN_TABS} component={MainTabsNavigator} />
      {FEATURE_ROUTES.map(name => (
        <Stack.Screen
          key={name}
          name={name}
          component={BOUND_SCREENS[name]}
          getId={({ params }) => routeIdentity(name, params)}
          options={featureOptions(name)}
        />
      ))}
    </Stack.Navigator>
  );
}
