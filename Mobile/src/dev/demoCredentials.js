// Private, process-memory-only refresh storage for disposable emulator identities.
// Existing session credential manager still serializes and generation-checks I/O.
export function createDemoCredentials() {
  let token = null;
  let disposed = false;
  return {
    async readToken() { return disposed ? null : token; },
    async saveToken(value) {
      if (disposed) throw new Error('Demo credentials disposed');
      token = value;
    },
    async clearToken() { token = null; },
    dispose() { disposed = true; token = null; },
  };
}
