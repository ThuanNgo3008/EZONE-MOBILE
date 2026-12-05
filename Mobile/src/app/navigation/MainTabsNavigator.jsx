import React from 'react';
import Svg, { Path, Circle } from 'react-native-svg';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from '../../shared/i18n';
import { colors } from '../../shared/theme';
import { TABS, TAB_SCREENS } from './routes';
import RouteScreen from './RouteScreen';
import { navigationCopy } from './navigationCopy';
const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
function tabRoot(name) {
  function TabScreen(props) {
    return <RouteScreen {...props} tabRoot />;
  }
  return function TabStack() {
    return (
      <Stack.Navigator screenOptions={{
        headerShown: false,
        ...(name === TAB_SCREENS[TABS.CHATS]
          ? { contentStyle: { backgroundColor: colors.surface }, statusBarStyle: 'dark' }
          : {}),
      }}>
        <Stack.Screen name={name} component={TabScreen} />
      </Stack.Navigator>
    );
  };
}
export const TAB_STACKS = Object.freeze(
  Object.fromEntries(
    Object.entries(TAB_SCREENS).map(([tab, name]) => [tab, tabRoot(name)]),
  ),
);
const labels = {
  [TABS.HOME]: 'home',
  [TABS.CHATS]: 'chats',
  [TABS.PROFILE]: 'profile',
};
function TabIcon({ tab, color, size }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {tab === TABS.PROFILE ? (
        <>
          <Circle
            cx={12}
            cy={7}
            r={4}
            stroke={color}
            strokeWidth={1.7}
            fill="none"
          />
          <Path
            d="M4 21v-2a8 8 0 0 1 16 0v2"
            stroke={color}
            strokeWidth={1.7}
            fill="none"
          />
        </>
      ) : (
        <Path
          d={
            tab === TABS.HOME
              ? 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z'
              : 'M4 4h16v12H9l-5 4Z'
          }
          stroke={color}
          strokeWidth={1.7}
          fill="none"
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}
const TAB_ICONS = Object.freeze(
  Object.fromEntries(
    Object.values(TABS).map(tab => [
      tab,
      function RenderTabIcon(props) {
        return <TabIcon {...props} tab={tab} />;
      },
    ]),
  ),
);
export default function MainTabsNavigator() {
  const { language } = useTranslation();
  return (
    <Tabs.Navigator
      backBehavior="history"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarLabel: navigationCopy(language, labels[route.name]),
        tabBarAccessibilityLabel: navigationCopy(language, labels[route.name]),
        tabBarIcon: TAB_ICONS[route.name],
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.divider,
        },
        tabBarItemStyle: { minHeight: 48 },
        tabBarHideOnKeyboard: true,
      })}
    >
      {Object.values(TABS).map(tab => (
        <Tabs.Screen key={tab} name={tab} component={TAB_STACKS[tab]} />
      ))}
    </Tabs.Navigator>
  );
}
