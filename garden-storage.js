(() => {
  'use strict';
  const key = 'infinitree-garden-v1';
  const recoveryKey = key + '-previous';
  function open(storage, validate, sample) {
    let original = null;
    let readable = false;
    let loadError = false;
    let state;
    try {
      original = storage.getItem(key);
      readable = true;
      state = validate(original === null ? sample() : JSON.parse(original));
    } catch {
      state = validate(sample());
      loadError = true;
    }
    return {
      state, loadError,
      changed: () => readable && storage.getItem(key) !== original,
      save(next) {
        if (!readable) throw new Error('Browser storage is unavailable. Export your garden before refreshing.');
        if (storage.getItem(key) !== original) throw new Error('Another tab changed this garden. Download this tab’s copy in Settings, then reload to use the latest saved version. Nothing was overwritten.');
        const serialized = JSON.stringify(validate(next));
        try {
          if (original !== null) {
            let valid = false;
            try { validate(JSON.parse(original)); valid = true; } catch {}
            if (valid) storage.setItem(recoveryKey,JSON.stringify({app:'InfiniTREE',exportedAt:new Date().toISOString(),garden:JSON.parse(original)}));
            else storage.setItem(key + '-unreadable',original);
          }
          storage.setItem(key,serialized);
        } catch { throw new Error('This browser could not save the change and its recovery copy. Existing garden data is unchanged. Download a backup and check available storage.'); }
        original = serialized;
      },
      recovery() {
        const raw = storage.getItem(recoveryKey);
        if (!raw) return null;
        const saved = JSON.parse(raw);
        return {garden:validate(saved.garden),exportedAt:saved.exportedAt};
      }
    };
  }
  const api = {open,key,recoveryKey};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GardenStorage = api;
})();
