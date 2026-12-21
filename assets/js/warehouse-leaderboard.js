(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WarehouseLeaderboard = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function rankKey(result) {
    // Fixed-width fields preserve the exact score order for tests of at most 10,000 attempts.
    const speed = 1000000 + Math.round(result.netWpm * 5);
    const accuracy = 1000000000 + Math.round(result.accuracy * 1000000);
    const earlier = 9999999999999 - result.createdAt;
    return speed + '_' + accuracy + '_' + earlier + '_' + result.id;
  }

  function createStore(db, serverValue, timeoutMs = 12000) {
    const results = db.ref('warehouseRush/results');
    const ranking = db.ref('warehouseRush/ranking');
    const pendingWrites = new Map();

    function timeout(promise) {
      let timer;
      return Promise.race([
        promise,
        new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Firebase request timed out.')), timeoutMs);
        })
      ]).finally(() => clearTimeout(timer));
    }

    async function ensure(key, ref, value, matches) {
      let existing;
      let write = pendingWrites.get(key);
      if (!write) {
        existing = (await timeout(ref.get())).val();
        if (existing !== null) {
          if (!matches(existing)) throw new Error('A different result already exists at this location.');
          return existing;
        }
        write = ref.set(value);
        pendingWrites.set(key, write);
        write.then(() => pendingWrites.delete(key), () => pendingWrites.delete(key));
      }
      try {
        await timeout(write);
      } catch (error) {
        if (pendingWrites.has(key)) throw error;
        try { existing = (await timeout(ref.get())).val(); }
        catch (readError) { throw error; }
        if (!matches(existing)) throw error;
        return existing;
      }
      existing = (await timeout(ref.get())).val();
      if (!matches(existing)) throw new Error('Could not confirm the saved result.');
      return existing;
    }

    function newResult(values) {
      const id = results.push().key;
      return { id, ...values, speedUnits: Math.round(values.netWpm * 5),
        accuracyUnits: Math.round(values.accuracy * 1000000) };
    }

    async function save(result) {
      const path = 'warehouseRush/results/' + result.id;
      const ref = db.ref(path);
      const matches = saved => saved && Number.isFinite(saved.createdAt) &&
        Object.keys(result).every(key => saved[key] === result[key]);
      const saved = await ensure(path, ref, { ...result, createdAt: serverValue.TIMESTAMP }, matches);
      const indexPath = 'warehouseRush/ranking/' + rankKey(saved);
      const index = db.ref(indexPath);
      await ensure(indexPath, index, saved.id, value => value === saved.id);
      return saved;
    }

    const cache = new Map();
    const query = ranking.orderByKey().limitToLast(10);
    async function readSnapshot(snapshot) {
      const rows = [];
      snapshot.forEach(child => { rows.push({ id: child.val(), key: child.key }); });
      return Promise.all(rows.reverse().map(async ({ id, key }) => {
        if (typeof id !== 'string' || !id || typeof key !== 'string') throw new Error('Invalid leaderboard entry.');
        if (!cache.has(id)) cache.set(id, (await timeout(db.ref('warehouseRush/results/' + id).get())).val());
        const entry = cache.get(id);
        if (!entry || entry.id !== id || !Number.isFinite(entry.netWpm) ||
            !Number.isFinite(entry.accuracy) || typeof entry.playerName !== 'string' ||
            !entry.playerName.trim() || entry.playerName.length > 16 ||
            entry.netWpm < 0 || entry.netWpm > 2000 || entry.accuracy < 0 || entry.accuracy > 100 ||
            !Number.isSafeInteger(entry.createdAt) || rankKey(entry) !== key) {
          throw new Error('Invalid leaderboard result.');
        }
        return entry;
      }));
    }

    async function getTop() {
      return readSnapshot(await timeout(query.get()));
    }

    function listen(onChange, onError) {
      let generation = 0;
      let closed = false;
      const initialTimer = setTimeout(() => {
        if (!closed) onError(new Error('Firebase leaderboard request timed out.'));
      }, timeoutMs);
      const handler = snapshot => {
        clearTimeout(initialTimer);
        const current = ++generation;
        readSnapshot(snapshot).then(entries => {
          if (!closed && current === generation) onChange(entries);
        }).catch(error => {
          if (!closed && current === generation) onError(error);
        });
      };
      const handleError = error => {
        clearTimeout(initialTimer);
        if (!closed) onError(error);
      };
      query.on('value', handler, handleError);
      return () => { closed = true; clearTimeout(initialTimer); query.off('value', handler); };
    }

    return { newResult, save, getTop, listen };
  }

  return { rankKey, createStore };
});
