import React from 'react';
import { CHAT_ROUTE_COMPONENTS as Components } from '../app/navigation/ChatRoutes';
// The old QA import remains inert in release; product routes use the shared implementation.
export const CHAT_ROUTE_COMPONENTS = Object.freeze(Object.fromEntries(Object.entries(Components).map(([name, Component]) => [name, function DevelopmentChat(props) { return __DEV__ ? <Component {...props} /> : null; }])));
