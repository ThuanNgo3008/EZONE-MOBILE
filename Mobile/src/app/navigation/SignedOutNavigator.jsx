import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROUTES } from './routes';
import { BOUND_SCREENS } from './RouteScreen';
const Stack = createNativeStackNavigator();
export default function SignedOutNavigator({
  entryRoute = ROUTES.WELCOME,
  ineligible = false,
}) {
  const initial =
    ineligible || entryRoute === ROUTES.LOGIN ? ROUTES.LOGIN : ROUTES.WELCOME;
  return (
    <Stack.Navigator
      initialRouteName={initial}
      screenOptions={{ headerShown: false }}
    >
      {!ineligible ? (
        <Stack.Screen
          name={ROUTES.WELCOME}
          component={BOUND_SCREENS[ROUTES.WELCOME]}
        />
      ) : null}
      <Stack.Screen
        name={ROUTES.LOGIN}
        component={BOUND_SCREENS[ROUTES.LOGIN]}
      />
      {!ineligible ? (
        <Stack.Screen
          name={ROUTES.REGISTER}
          component={BOUND_SCREENS[ROUTES.REGISTER]}
        />
      ) : null}
    </Stack.Navigator>
  );
}
