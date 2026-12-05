import { createCredentialManager } from '../credentialManager';

test('queued clears are generation-checked and cannot erase a later generation save', async () => {
  let release, started;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  const reading = new Promise(resolve => {
    started = resolve;
  });
  let stored = 'old';
  const clearToken = jest.fn(async () => {
    stored = null;
  });
  const manager = createCredentialManager({
    readToken: async () => {
      started();
      await gate;
      return stored;
    },
    saveToken: async token => {
      stored = token;
    },
    clearToken,
  });
  const read = manager.readIfCurrent(manager.getGeneration());
  await reading;
  const staleClear = manager.invalidateAndClear();
  const currentClear = manager.invalidateAndClear();
  const save = manager.saveIfCurrent('new', manager.getGeneration());
  release();
  expect(await read).toBeNull();
  expect(await staleClear).toBe(false);
  expect(await currentClear).toBe(true);
  expect(await save).toBe(true);
  expect(clearToken).toHaveBeenCalledTimes(1);
  expect(stored).toBe('new');
});

test('native false write results reject while the queue remains usable', async () => {
  const saveToken = jest
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(undefined);
  const manager = createCredentialManager({
    readToken: async () => null,
    saveToken,
    clearToken: async () => {},
  });
  const generation = manager.getGeneration();
  await expect(manager.saveIfCurrent('first', generation)).rejects.toThrow(
    'Credential write failed',
  );
  expect(await manager.saveIfCurrent('second', generation)).toBe(true);
});

function createFakeStorage() {
  let storedToken = null;

  const storage = {
    readToken: jest.fn(async () => storedToken),
    saveToken: jest.fn(async token => {
      storedToken = token;
    }),
    clearToken: jest.fn(async () => {
      storedToken = null;
    }),
  };

  return {
    storage,
    getStoredToken: () => storedToken,
  };
}

describe('EZone Credential Manager', () => {
  test('saves and reads a token for the current generation', async () => {
    const { storage } = createFakeStorage();
    const manager = createCredentialManager(storage);

    const generation = manager.getGeneration();

    const saved = await manager.saveIfCurrent('fake-refresh-token', generation);

    const token = await manager.readIfCurrent(generation);

    expect(saved).toBe(true);
    expect(token).toBe('fake-refresh-token');
  });

  test('rejects operations from an old generation', async () => {
    const { storage, getStoredToken } = createFakeStorage();
    const manager = createCredentialManager(storage);

    const oldGeneration = manager.getGeneration();

    await manager.invalidateAndClear();

    const saved = await manager.saveIfCurrent('old-token', oldGeneration);

    const token = await manager.readIfCurrent(oldGeneration);

    expect(saved).toBe(false);
    expect(token).toBeNull();
    expect(getStoredToken()).toBeNull();
    expect(storage.saveToken).not.toHaveBeenCalled();
  });

  test('logout clears a save already in progress', async () => {
    let storedToken = null;
    let finishSave;
    let signalSaveStarted;

    const saveStarted = new Promise(resolve => {
      signalSaveStarted = resolve;
    });

    const pendingSave = new Promise(resolve => {
      finishSave = resolve;
    });

    const storage = {
      readToken: async () => storedToken,
      saveToken: async token => {
        signalSaveStarted();
        await pendingSave;
        storedToken = token;
      },
      clearToken: async () => {
        storedToken = null;
      },
    };

    const manager = createCredentialManager(storage);
    const generation = manager.getGeneration();

    const saving = manager.saveIfCurrent('old-token', generation);

    await saveStarted;

    // Logout while saving is unfinished.
    const clearing = manager.invalidateAndClear();

    expect(manager.getGeneration()).toBe(generation + 1);

    finishSave();

    expect(await saving).toBe(false);

    await clearing;

    // The queued clear runs after the old save.
    expect(storedToken).toBeNull();
  });

  test('a read finishing after logout returns no token', async () => {
    let finishRead;
    let signalReadStarted;

    const readStarted = new Promise(resolve => {
      signalReadStarted = resolve;
    });

    const storage = {
      readToken: async () => {
        signalReadStarted();

        return new Promise(resolve => {
          finishRead = resolve;
        });
      },
      saveToken: async () => {},
      clearToken: async () => {},
    };

    const manager = createCredentialManager(storage);
    const generation = manager.getGeneration();

    const reading = manager.readIfCurrent(generation);

    await readStarted;

    const clearing = manager.invalidateAndClear();

    finishRead('old-token');

    expect(await reading).toBeNull();

    await clearing;
  });

  test('storage clearing failure is not silently ignored', async () => {
    const storage = {
      readToken: async () => null,
      saveToken: async () => {},
      clearToken: async () => {
        throw new Error('Keychain unavailable');
      },
    };

    const manager = createCredentialManager(storage);

    await expect(manager.invalidateAndClear()).rejects.toThrow(
      'Keychain unavailable',
    );

    expect(manager.getGeneration()).toBe(1);
  });
});
