import React, {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
} from 'react';
import { AppState } from 'react-native';

const Context = createContext(null);
/** Unmounted composition only. Owns UI listeners/connection lifetime, NOT session
 * credentials. The trusted root retains ownership of integration.dispose().
 */
export function ChatUIProvider({
  integration,
  children,
  sendingEnabled = false,
  productEnabled = false,
  mutationsEnabled = false,
}) {
  const parent = useContext(Context);
  const initial = useRef(integration);
  const [revision, update] = useReducer(value => value + 1, 0);
  if (parent) throw new Error('Use one ChatUIProvider');
  if (initial.current !== integration)
    throw new Error('Remount ChatUIProvider to replace its integration');
  useEffect(() => {
    const isForeground = value => !value || value === 'active';
    integration.connection.setForeground?.(
      isForeground(AppState?.currentState),
    );
    const appState = AppState?.addEventListener?.('change', next => {
      integration.connection.setForeground?.(next === 'active');
    });
    const removers = [
      integration.session,
      integration.store,
      integration.connection,
    ].map(port => port.subscribe(update));
    update(); // Close the render/subscription gap without initiating network I/O.
    return () => {
      appState?.remove?.();
      integration.connection.setForeground?.(false);
      removers.forEach(remove => remove());
      integration.connection.stop().catch(() => {}); // error is retained by the manager
    };
  }, [integration]);
  return (
    <Context.Provider
      value={{
        integration,
        revision,
        sendingEnabled:
          (productEnabled || (typeof __DEV__ !== 'undefined' && __DEV__)) && sendingEnabled === true,
        mutationsEnabled:
          (productEnabled || (typeof __DEV__ !== 'undefined' && __DEV__)) && mutationsEnabled === true,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useChatUI() {
  const value = useContext(Context);
  if (!value) throw new Error('Chat containers require ChatUIProvider');
  const { integration } = value;
  const session = integration.session.getSnapshot();
  const eligible =
    session.status === 'authenticated' &&
    !!session.accountKey &&
    !session.cleanupRequired;
  const scope = eligible ? session.accountKey : null;
  return {
    sendingEnabled: value.sendingEnabled,
    mutationsEnabled: value.mutationsEnabled,
    integration,
    scope,
    data: integration.store.getSnapshot(),
    transport: integration.connection.getSnapshot(),
    isCurrent: () => {
      const current = integration.session.getSnapshot();
      return (
        !!scope &&
        current.status === 'authenticated' &&
        !current.cleanupRequired &&
        current.accountKey === scope
      );
    },
  };
}

