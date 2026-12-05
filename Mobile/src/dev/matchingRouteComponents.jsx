import React from 'react';
import { MATCHING_ROUTE_COMPONENTS as Components } from '../app/navigation/MatchingRoutes';
export const MATCHING_ROUTE_COMPONENTS = Object.freeze(Object.fromEntries(Object.entries(Components).map(([name, Component]) => [name, function DevelopmentMatching(props) { return __DEV__ ? <Component {...props} /> : null; }])));
