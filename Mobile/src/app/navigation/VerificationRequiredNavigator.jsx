import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROUTES } from './routes';
import { BOUND_SCREENS } from './RouteScreen';
const Stack = createNativeStackNavigator();
export default function VerificationRequiredNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name={ROUTES.EMAIL_VERIFICATION}
        component={BOUND_SCREENS[ROUTES.EMAIL_VERIFICATION]}
      />
    </Stack.Navigator>
  );
}
