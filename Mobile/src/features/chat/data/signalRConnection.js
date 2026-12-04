// Explicit factory only; no production configuration import or automatic start.
export const RECONNECT_DELAYS = Object.freeze([0, 2000, 10000]);
export function createChatHubConnection({
  hubUrl,
  accessTokenFactory,
  useNativeHttp = false,
}) {
  if (
    typeof hubUrl !== 'string' ||
    !/^https?:\/\/[^?#]+\/firebaseChatHub$/.test(hubUrl) ||
    typeof accessTokenFactory !== 'function'
  )
    throw new Error('Invalid chat connection configuration');
  const { HubConnectionBuilder, LogLevel } = require('@microsoft/signalr');
  let httpClient;
  if (useNativeHttp) {
    // Use SignalR's documented Android-aware XHR transport instead of passing
    // its negotiation through React Native's fetch Response constructor.
    const { XhrHttpClient } = require('@microsoft/signalr/dist/cjs/XhrHttpClient');
    httpClient = new XhrHttpClient({ log() {} });
  }
  return new HubConnectionBuilder()
    .withUrl(hubUrl, {
      accessTokenFactory,
      ...(httpClient ? { httpClient } : {}),
    })
    .withAutomaticReconnect([...RECONNECT_DELAYS])
    .configureLogging(LogLevel.None)
    .build();
}
