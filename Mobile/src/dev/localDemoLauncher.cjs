// Host-side Metro routing only. Normal Metro configuration never imports this.
function rewriteLocalDemoRequest(request) {
  const url = new URL(request, 'http://localhost');
  if (
    url.pathname !== '/index.bundle' ||
    url.searchParams.get('platform') !== 'android' ||
    url.searchParams.get('dev') !== 'true'
  ) return request;
  url.pathname = '/index.local-demo.bundle';
  return request.startsWith('/') ? url.pathname + url.search : url.toString();
}
module.exports = { rewriteLocalDemoRequest };
