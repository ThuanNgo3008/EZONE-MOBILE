export class AdminError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function adminConfiguration(env, development) {
  if (development && env.VITE_ADMIN_LOCAL_DEMO === "true")
    return Object.freeze({
      local: true,
      api: "/admin-api",
      key: "fake-api-key",
      auth: "/admin-auth/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",
      refresh: "/admin-auth/securetoken.googleapis.com/v1/token",
    });
  if (!env.VITE_ADMIN_FIREBASE_API_KEY || !env.VITE_ADMIN_BACKEND_URL)
    throw new AdminError("configuration");
  const url = new URL(env.VITE_ADMIN_BACKEND_URL);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new AdminError("configuration");
  return Object.freeze({
    local: false,
    api: url.href.replace(/\/$/, ""),
    key: env.VITE_ADMIN_FIREBASE_API_KEY,
    auth: "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",
    refresh: "https://securetoken.googleapis.com/v1/token",
  });
}

const queues = new Set([
  "cases",
  "reports",
  "priorities",
  "states",
  "audit",
  "account-appeals",
]);
const decisions = {
  review: (id) => `cases/${id}/review`,
  report: (id) => `reports/${id}/review`,
  confirmReport: (id) => `reports/${id}/confirm-violation`,
  ban: (id) => `cases/${id}/ban`,
  restrict: (id) => `cases/${id}/restrict`,
  appeal: (id) => `cases/${id}/appeal-review`,
  accountAppeal: (id) => `account-appeals/${id}/review`,
};
function reference(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 128 ||
    /[\/\x00-\x1f]/.test(value)
  )
    throw new AdminError("invalid");
  return encodeURIComponent(value);
}

/** Firebase secrets exist only in this closure. No storage, logs, student JWT or automatic mutation retry. */
export function createAdminClient(
  config,
  network = globalThis.fetch,
  clock = Date.now
) {
  let generation = 0,
    credentials = null,
    capabilities = null,
    renewing = null;
  const requests = new Set(),
    listeners = new Set();
  const snapshot = () =>
    Object.freeze({
      signedIn: !!credentials && !!capabilities?.canReview,
      ...capabilities,
    });
  const notify = () => listeners.forEach((fn) => fn(snapshot()));
  function logout() {
    generation++;
    credentials = null;
    capabilities = null;
    renewing = null;
    requests.forEach((controller) => controller.abort());
    requests.clear();
    notify();
  }
  async function transport(url, options, epoch, mutation = false, binary = false) {
    const controller = new AbortController();
    requests.add(controller);
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await network(url, {
        ...options,
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      });
      if(binary && response.ok){const file=await response.blob();if(epoch!==generation)throw new AdminError("stale");if(file.size>24*1024*1024 || !["image/png","video/mp4"].includes(file.type))throw new AdminError("invalid_response");return file;}
      const text = await response.text();
      if (epoch !== generation) throw new AdminError("stale");
      let body;
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        throw new AdminError(mutation ? "uncertain" : "invalid_response");
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          logout();
          throw new AdminError("access");
        }
        throw new AdminError(
          response.status === 409
            ? "conflict"
            : response.status === 400
            ? "invalid"
            : mutation && response.status >= 500
            ? "uncertain"
            : "unavailable"
        );
      }
      return body;
    } catch (error) {
      if (error instanceof AdminError) throw error;
      throw new AdminError(
        epoch !== generation ? "stale" : mutation ? "uncertain" : "unavailable"
      );
    } finally {
      clearTimeout(timer);
      requests.delete(controller);
    }
  }
  async function exchange(token, epoch) {
    if (!config.local) return token;
    const result = await transport(
      `${config.api}/test-dev-identity/exchange`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
      },
      epoch
    );
    if (typeof result.idToken !== "string" || !result.idToken)
      throw new AdminError("invalid_response");
    return result.idToken;
  }
  async function install(body, epoch, refreshed = false) {
    const id = refreshed ? body.id_token : body.idToken;
    const refreshToken = refreshed ? body.refresh_token : body.refreshToken;
    const duration = Number(refreshed ? body.expires_in : body.expiresIn);
    if (
      typeof id !== "string" ||
      !id ||
      typeof refreshToken !== "string" ||
      !refreshToken ||
      !Number.isFinite(duration) ||
      duration < 1 ||
      duration > 86400
    )
      throw new AdminError("invalid_response");
    const token = await exchange(id, epoch);
    if (epoch !== generation) throw new AdminError("stale");
    credentials = { token, refreshToken, expiresAt: clock() + duration * 1000 };
  }
  async function renew() {
    if (renewing) return renewing;
    const epoch = generation,
      current = credentials;
    renewing = (async () => {
      const body = await transport(
        `${config.refresh}?key=${encodeURIComponent(config.key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: current.refreshToken,
          }).toString(),
        },
        epoch
      );
      await install(body, epoch, true);
    })().finally(() => {
      if (epoch === generation) renewing = null;
    });
    return renewing;
  }
  async function request(path, body, binary = false) {
    const epoch = generation;
    if (!credentials) throw new AdminError("access");
    if (credentials.expiresAt - clock() < 30000) await renew();
    if (epoch !== generation || !credentials) throw new AdminError("stale");
    return transport(
      `${config.api}/api/firebase-admin/moderation/${path}`,
      {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Authorization: `Bearer ${credentials.token}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      epoch,
      body !== undefined, binary
    );
  }
  return Object.freeze({
    snapshot,
    logout,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async login(email, password) {
      logout();
      const epoch = generation;
      try {
        const body = await transport(
          `${config.auth}?key=${encodeURIComponent(config.key)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password, returnSecureToken: true }),
          },
          epoch
        );
        await install(body, epoch);
        const view = await request("me");
        if (epoch !== generation) throw new AdminError("stale");
        if (view.canReview !== true) {
          logout();
          throw new AdminError("access");
        }
        capabilities = {
          canReview: true,
          canEnforce: view.canEnforce === true,
        };
        notify();
        return snapshot();
      } catch (error) {
        if (epoch === generation) logout();
        throw error;
      }
    },
    async list(queue, { cursor, status, appealsOnly, pageSize = 20 } = {}) {
      if (
        !queues.has(queue) ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 50
      )
        throw new AdminError("invalid");
      const params = new URLSearchParams({ pageSize: String(pageSize) });
      if (cursor) params.set("cursor", cursor);
      if (status) params.set("status", status);
      if (appealsOnly) params.set("appealsOnly", "true");
      const result = await request(`${queue}?${params}`);
      if (
        !Array.isArray(result.items) ||
        !(result.nextCursor === null || typeof result.nextCursor === "string")
      )
        throw new AdminError("invalid_response");
      return result;
    },
    async mediaEvidence(id,messageId,purpose){
      if(typeof purpose!=="string"||purpose.trim().length<10||purpose.length>500)return Promise.reject(new AdminError("invalid"));
      return request(`reports/${reference(id)}/media/${reference(messageId)}/access`,{purpose:purpose.trim()},true);
    },
    async evidence(kind, id, purpose, additionalContext = false) {
      if (!["cases", "reports", "account-appeals"].includes(kind) || typeof purpose !== "string" || purpose.trim().length < 10 || purpose.length > 500)
        return Promise.reject(new AdminError("invalid"));
      return request(`${kind}/${reference(id)}/evidence-access`, { purpose: purpose.trim(), additionalContext });
    },
    decide(kind, id, body) {
      if (!Object.hasOwn(decisions, kind))
        return Promise.reject(new AdminError("invalid"));
      if (
        ["ban", "restrict", "accountAppeal"].includes(kind) &&
        !capabilities?.canEnforce
      )
        return Promise.reject(new AdminError("access"));
      return request(decisions[kind](reference(id)), body);
    },
  });
}
