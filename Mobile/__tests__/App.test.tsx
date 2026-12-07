/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-screens', () => ({ enableScreens: jest.fn() }));
jest.mock('../src/app/OfficialApp', () => ({
  __esModule: true,
  default: 'OfficialApp',
}));

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
