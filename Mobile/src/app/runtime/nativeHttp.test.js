/* eslint-env jest */
import { nativeHttp } from './nativeHttp';

function fakeRequest() {
  const xhr = {
    open: jest.fn(),
    setRequestHeader: jest.fn(),
    send: jest.fn(),
    abort: jest.fn(() => xhr.onabort()),
    status: 0,
    responseText: '',
    statusText: '',
  };
  return xhr;
}

test('an XHR load without an HTTP status rejects instead of constructing a Response', async () => {
  const xhr = fakeRequest();
  const result = nativeHttp('https://example.invalid', {}, () => xhr);
  expect(() => xhr.onload()).not.toThrow();
  await expect(result).rejects.toThrow('Network request failed');
});

test.each([200, 401, 503])(
  'preserves a real HTTP %i status and body',
  async status => {
    const xhr = fakeRequest();
    const result = nativeHttp(
      'https://example.invalid',
      {
        method: 'POST',
        body: '{}',
        headers: { 'Content-Type': 'application/json' },
      },
      () => xhr,
    );
    Object.assign(xhr, { status, responseText: '{"result":"fixture"}' });
    xhr.onload();
    const response = await result;
    expect(response.status).toBe(status);
    await expect(response.text()).resolves.toBe(xhr.responseText);
    expect(xhr.open).toHaveBeenCalledWith(
      'POST',
      'https://example.invalid',
      true,
    );
    expect(xhr.setRequestHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/json',
    );
    expect(xhr.send).toHaveBeenCalledWith('{}');
  },
);

test('account-scoped cancellation aborts the native request and ignores late events', async () => {
  const xhr = fakeRequest();
  const controller = new AbortController();
  const result = nativeHttp(
    'https://example.invalid',
    { signal: controller.signal },
    () => xhr,
  );
  controller.abort();
  expect(() => xhr.onload()).not.toThrow();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(xhr.abort).toHaveBeenCalledTimes(1);
});

