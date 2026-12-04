export function createCredentialManager({ readToken, saveToken, clearToken }) {
  if (
    typeof readToken !== 'function' ||
    typeof saveToken !== 'function' ||
    typeof clearToken !== 'function'
  ) {
    throw new Error('Invalid credential storage functions');
  }

  let generation = 0;
  let queue = Promise.resolve();

  // Thực hiện các thao tác lưu trữ theo thứ tự.
  function enqueue(task) {
    const operation = queue.then(task, task);

    // Giữ queue hoạt động dù một thao tác bị lỗi.
    queue = operation.then(
      () => undefined,
      () => undefined,
    );

    return operation;
  }

  function getGeneration() {
    return generation;
  }

  function readIfCurrent(expectedGeneration) {
    return enqueue(async () => {
      if (expectedGeneration !== generation) {
        return null;
      }

      const token = await readToken();

      if (expectedGeneration !== generation) return null;
      if (token !== null && (typeof token !== 'string' || !token.trim()))
        throw new Error('Invalid stored credential');
      return token;
    });
  }

  function saveIfCurrent(token, expectedGeneration) {
    return enqueue(async () => {
      if (expectedGeneration !== generation) {
        return false;
      }

      if (typeof token !== 'string' || !token.trim()) {
        throw new Error('Invalid refresh token');
      }

      const saved = await saveToken(token);
      if (saved === false) throw new Error('Credential write failed');

      return expectedGeneration === generation;
    });
  }

  function invalidate() {
    generation += 1;
    return generation;
  }

  function invalidateAndClear() {
    const expectedGeneration = invalidate();
    return enqueue(async () => {
      if (expectedGeneration !== generation) return false;
      const cleared = await clearToken();
      if (cleared === false) throw new Error('Credential deletion failed');
      return expectedGeneration === generation;
    });
  }

  return {
    getGeneration,
    invalidate,
    readIfCurrent,
    saveIfCurrent,
    invalidateAndClear,
  };
}
