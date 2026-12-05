// Test-only native stack/tab substitute. Executes the real app navigators and
// simulates remove guards/replace/reset; does not claim Android router coverage.
export function createMatchingNavigationMock() {
  const R = require('react');
  const Parent = R.createContext(null);
  let serial = 0;
  function create(tab) {
    function Screen() {
      return null;
    }
    function Navigator({ children, initialRouteName, screenOptions }) {
      const parent = R.useContext(Parent);
      const screens = R.Children.toArray(children)
        .filter(R.isValidElement)
        .map(child => child.props);
      const [entries, setEntries] = R.useState(() => [
        {
          name:
            parent?.routeParams?.screen || initialRouteName || screens[0].name,
          key: `entry-${++serial}`,
        },
      ]);
      const current = R.useRef(entries);
      current.current = entries;
      const gates = R.useRef(new Map());
      const apply = action => {
        if (action.type === 'GO_BACK') {
          if (current.current.length > 1)
            setEntries(values => values.slice(0, -1));
          else parent?.goBack();
          return;
        }
        if (action.type === 'RESET') {
          setEntries(
            action.payload.routes.map(route => ({
              ...route,
              key: `entry-${++serial}`,
            })),
          );
          return;
        }
        const { name, params } = action.payload;
        if (action.type === 'REPLACE') {
          setEntries(values => [
            ...values.slice(0, -1),
            { name, params, key: `entry-${++serial}` },
          ]);
          return;
        }
        const target = screens.find(value => value.name === name);
        if (!target) return parent?.navigate(name, params);
        setEntries(values => {
          const existing = values.find(
            value =>
              value.name === name &&
              (tab ||
                target.getId?.({ params: value.params }) ===
                  target.getId?.({ params })),
          );
          return [
            ...values.filter(value => value !== existing),
            { ...(existing || { name, key: `entry-${++serial}` }), params },
          ];
        });
      };
      const request = action => {
        const key = current.current[current.current.length - 1].key;
        const guard = [...(gates.current.get(key)?.values() || [])].find(
          value => value.enabled,
        );
        if (guard) {
          Promise.resolve(guard.callback({ data: { action } })).catch(() => {});
          return;
        }
        apply(action);
      };
      const nav = {
        isFocused: () => !parent || parent.isFocused(),
        canGoBack: () => current.current.length > 1 || !!parent?.canGoBack(),
        goBack: () => request({ type: 'GO_BACK' }),
        navigate: (name, params) =>
          apply({ type: 'NAVIGATE', payload: { name, params } }),
        replace: (name, params) =>
          request({ type: 'REPLACE', payload: { name, params } }),
        reset: payload => request({ type: 'RESET', payload }),
        // Dispatch of the approved original action emulates visited-route guard
        // behavior in usePreventRemove's documented confirm/remove flow.
        dispatch: apply,
      };
      const selected = entries[entries.length - 1];
      return R.createElement(
        'MockNavigator',
        { tab },
        tab
          ? screens.map(value =>
              R.createElement('MockTab', {
                key: value.name,
                name: value.name,
                label: screenOptions({ route: value }).tabBarLabel,
                onPress: () => nav.navigate(value.name),
              }),
            )
          : null,
        entries.map(entry => {
          const descriptor = screens.find(value => value.name === entry.name);
          if (!descriptor) return null;
          if (!gates.current.has(entry.key))
            gates.current.set(entry.key, new Map());
          const childNav = {
            ...nav,
            routeParams: entry.params,
            guards: gates.current.get(entry.key),
            isFocused: () =>
              nav.isFocused() &&
              current.current[current.current.length - 1].key === entry.key,
          };
          return R.createElement(
            Parent.Provider,
            { key: entry.key, value: childNav },
            R.createElement(
              'MockPage',
              {
                name: entry.name,
                focused: selected.key === entry.key,
                navigation: childNav,
                params: entry.params,
              },
              R.createElement(descriptor.component, {
                route: entry,
                navigation: childNav,
              }),
            ),
          );
        }),
      );
    }
    return { Navigator, Screen };
  }
  return {
    NavigationContainer: ({ children }) =>
      R.createElement('NavigationContainer', null, children),
    usePreventRemove(enabled, callback) {
      const context = R.useContext(Parent),
        id = R.useId();
      context?.guards.set(id, { enabled, callback });
      R.useEffect(
        () => () => context?.guards.delete(id),
        [context?.guards, id],
      );
    },
    __createTestNavigator: create,
  };
}
