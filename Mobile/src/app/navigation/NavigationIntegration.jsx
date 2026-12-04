import React, { createContext, useContext } from 'react';
export const NavigationIntegrationContext = createContext(null);
export function useNavigationIntegration() {
  const value = useContext(NavigationIntegrationContext);
  if (!value)
    throw new Error('RootNavigator must own navigation integration inputs');
  return value;
}
/** Context carries caller-owned inputs only. It is not a session provider. */
export function NavigationIntegration({ value, children }) {
  return (
    <NavigationIntegrationContext.Provider value={value}>
      {children}
    </NavigationIntegrationContext.Provider>
  );
}
