/** React Native's fetch polyfill can throw outside its Promise when XHR
 * completes with status 0. Keep that case a transport failure for callers. */
export function nativeHttp(
  url,
  options = {},
  makeRequest = () => new XMLHttpRequest(),
) {
  return new Promise((resolve, reject) => {
    const { signal } = options;
    const aborted = () => {
      const error = new Error('HTTP request aborted');
      error.name = 'AbortError';
      return error;
    };
    if (signal?.aborted) {
      reject(aborted());
      return;
    }
    const xhr = makeRequest();
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(value);
    };
    const abort = () => {
      finish(aborted());
      xhr.abort();
    };
    const unavailable = () => new TypeError('Network request failed');
    try {
      xhr.open(options.method || 'GET', url, true);
      xhr.withCredentials = false;
      for (const [name, value] of Object.entries(options.headers || {})) {
        xhr.setRequestHeader(name, value);
      }
      xhr.onload = () => {
        const { status } = xhr;
        if (signal?.aborted) finish(aborted());
        else if (!Number.isInteger(status) || status < 200 || status > 599)
          finish(unavailable());
        else {
          const body = xhr.responseText;
          finish(null, { status, text: async () => body });
        }
      };
      xhr.onerror = () => finish(unavailable());
      xhr.ontimeout = () => finish(new TypeError('Network request timed out'));
      xhr.onabort = () => finish(aborted());
      signal?.addEventListener('abort', abort);
      xhr.send(options.body ?? null);
    } catch (error) {
      finish(error);
    }
  });
}
