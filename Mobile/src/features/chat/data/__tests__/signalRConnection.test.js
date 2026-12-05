/* eslint-env jest */
import {
  createChatHubConnection,
  RECONNECT_DELAYS,
} from '../signalRConnection';
jest.mock('@microsoft/signalr', () => ({
  HubConnectionBuilder: jest.fn(),
  LogLevel: { None: 6 },
}));
test('installed client factory uses exact hub URL, private token factory, bounded library reconnect and no logger', () => {
  const { HubConnectionBuilder, LogLevel } = require('@microsoft/signalr');
  const builder = {
    withUrl: jest.fn().mockReturnThis(),
    withAutomaticReconnect: jest.fn().mockReturnThis(),
    configureLogging: jest.fn().mockReturnThis(),
    build: jest.fn(() => ({ start: jest.fn() })),
  };
  HubConnectionBuilder.mockImplementation(() => builder);
  const accessTokenFactory = jest.fn();
  const c = createChatHubConnection({
    hubUrl: 'http://127.0.0.1:5999/firebaseChatHub',
    accessTokenFactory,
  });
  expect(builder.withUrl).toHaveBeenCalledWith(
    'http://127.0.0.1:5999/firebaseChatHub',
    { accessTokenFactory },
  );
  expect(builder.withAutomaticReconnect).toHaveBeenCalledWith([0, 2000, 10000]);
  expect(RECONNECT_DELAYS).toHaveLength(3);
  expect(builder.configureLogging).toHaveBeenCalledWith(LogLevel.None);
  expect(c.start).not.toHaveBeenCalled();
});

test('bundled Android path uses the SDK XHR client for empty negotiation bodies and status-zero failure', async () => {
  const { HubConnectionBuilder } = require('@microsoft/signalr');
  const builder = {
    withUrl: jest.fn().mockReturnThis(),
    withAutomaticReconnect: jest.fn().mockReturnThis(),
    configureLogging: jest.fn().mockReturnThis(),
    build: jest.fn(),
  };
  HubConnectionBuilder.mockImplementation(() => builder);
  const hubUrl = 'http://127.0.0.1:5999/firebaseChatHub';
  createChatHubConnection({ hubUrl, accessTokenFactory: jest.fn(), useNativeHttp: true });
  const xhr = {
    open: jest.fn(), setRequestHeader: jest.fn(), send: jest.fn(),
    status: 0, statusText: '', responseText: '',
  };
  const original = global.XMLHttpRequest;
  global.XMLHttpRequest = jest.fn(() => xhr);
  try {
    const { httpClient } = builder.withUrl.mock.calls[0][1];
    const pending = httpClient.send({ method: 'POST', url: hubUrl + '/negotiate', content: '' });
    expect(xhr.send).toHaveBeenCalledWith(undefined);
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-Requested-With', 'XMLHttpRequest');
    expect(() => xhr.onload()).not.toThrow();
    await expect(pending).rejects.toMatchObject({ statusCode: 0 });
  } finally {
    global.XMLHttpRequest = original;
  }
});
