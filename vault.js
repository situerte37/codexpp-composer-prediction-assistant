// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
function openSuggestionVault(win, partition, warn) {
  'use strict';

  const version = 2;
  const prefix = 'composer.assistant.v2.' + (typeof partition === 'string' ? partition : '') + '.';
  const storeName = 'keys';
  const validId = id => typeof id === 'string' && id.length <= 140 && /^[\w-]+(?:\.[\w-]+)*$/.test(id);
  const validTurn = turn => typeof turn === 'string' && /^[\x21-\x7e]+$/.test(turn);
  const validText = text => typeof text === 'string' && text.length <= 600;
  const report = () => {
    try { warn(); } catch { /* A notification must never expose a storage error. */ }
  };

  function name(id) {
    if (typeof partition !== 'string' || !/^[\x21-\x2d\x2f-\x7e]+$/.test(partition) || !validId(id)) {
      throw new Error();
    }
    return prefix + id;
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = win.indexedDB.open('composer.assistant.v2.keys', 1);
      let blocked = false;
      request.onblocked = () => { blocked = true; reject(); };
      request.onerror = () => reject();
      request.onupgradeneeded = () => {
        if (blocked) request.transaction.abort();
        else request.result.createObjectStore(storeName);
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  // A readwrite transaction serializes the synchronous action across windows.
  // Do not await inside the action, or the transaction can auto-commit.
  function withKey(db, mode, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = store.get(partition);
      let result;
      tx.onabort = () => reject();
      tx.oncomplete = () => resolve(result);
      request.onsuccess = () => {
        try { result = action(request.result, store); }
        catch { tx.abort(); }
      };
    });
  }

  function checkKey(key) {
    if (!key || key.type !== 'secret' || key.extractable !== false ||
        key.algorithm.name !== 'AES-GCM' || key.algorithm.length !== 256 ||
        !key.usages.includes('encrypt') || !key.usages.includes('decrypt')) throw new Error();
    return key;
  }

  function encode(buffer) {
    return win.btoa(String.fromCharCode(...new Uint8Array(buffer)));
  }

  function decode(input) {
    const bytes = Uint8Array.from(win.atob(input), ch => ch.charCodeAt(0));
    if (encode(bytes) !== input) throw new Error();
    return bytes;
  }

  function unpack(raw) {
    const box = JSON.parse(raw);
    // JSON encoding of 600 UTF-16 units needs at most 3602 bytes, plus a 16-byte tag.
    if (!box || box.v !== version || !validTurn(box.turn) ||
        typeof box.iv !== 'string' || box.iv.length !== 16 ||
        typeof box.ct !== 'string' || box.ct.length < 24 || box.ct.length > 4824 ||
        !Number.isSafeInteger(box.seq) || box.seq < 1) throw new Error();
    return box;
  }

  function algorithm(id, turn, iv) {
    const context = JSON.stringify([version, partition, id, turn]);
    return { name: 'AES-GCM', iv, additionalData: new win.TextEncoder().encode(context), tagLength: 128 };
  }

  async function unseal(key, id, box) {
    const params = algorithm(id, box.turn, decode(box.iv));
    const data = await win.crypto.subtle.decrypt(params, key, decode(box.ct));
    const text = JSON.parse(new win.TextDecoder('utf-8', { fatal: true }).decode(data));
    if (!validText(text)) throw new Error();
    return text;
  }

  // Compare-and-set uses the exact serialized record. Refuse unsuitable
  // revisions here, before the history layer parses or schedules them.
  function snapshot(id) {
    if (!validId(id)) return null;
    try {
      const revision = win.localStorage.getItem(name(id));
      if (revision !== null) unpack(revision);
      return revision;
    } catch {
      report();
      return null;
    }
  }

  async function read(id, turn, expectedRevision) {
    let db;
    try {
      const slot = name(id);
      const current = () => win.localStorage.getItem(slot) === expectedRevision;
      if (expectedRevision === null || !current()) return null;
      const box = unpack(expectedRevision);
      if (box.turn !== turn) return null;
      db = await openDatabase();
      if (!current()) return null;
      const key = await withKey(db, 'readonly', checkKey);
      if (!current()) return null;
      const text = await unseal(key, id, box);
      return current() ? text : null;
    } catch { report(); return null; }
    finally { if (db) db.close(); }
  }

  function* records(storage) {
    for (let i = 0, count = storage.length; i < count; ++i) {
      const slot = storage.key(i);
      if (!slot || !slot.startsWith(prefix)) continue;
      const id = slot.slice(prefix.length);
      if (!validId(id)) continue;
      const raw = storage.getItem(slot);
      if (raw === null) continue;
      let box;
      try { box = unpack(raw); } catch { continue; }
      yield { slot, raw, group: id.split('.')[0], seq: box.seq };
    }
  }

  // Rank sessions by their newest shard. A counter avoids ties and wall-clock changes.
  function plan(storage, id) {
    const active = id.split('.')[0];
    const others = new Map();
    let last = 0;
    for (const item of records(storage)) {
      last = Math.max(last, item.seq);
      if (item.group === active) continue;
      let group = others.get(item.group);
      if (!group) others.set(item.group, group = { seq: 0, items: [] });
      group.seq = Math.max(group.seq, item.seq);
      group.items.push(item);
    }
    if (!Number.isSafeInteger(last + 1)) throw new Error();
    const expired = others.size < 200 ? [] :
      Array.from(others.values()).sort((a, b) => a.seq - b.seq).slice(0, others.size - 199);
    return { seq: last + 1, expired };
  }

  async function write(id, turn, text, expectedRevision, isLive) {
    let db;
    try {
      if (!validText(text) || !validTurn(turn)) return false;
      const slot = name(id);
      const storage = win.localStorage;
      const current = () => isLive() === true && storage.getItem(slot) === expectedRevision;
      if (!current()) return false;
      const previous = expectedRevision === null ? null : unpack(expectedRevision);
      db = await openDatabase();
      if (!current()) return false;
      let key = await withKey(db, 'readonly', value => value);
      if (!current()) return false;
      if (key === undefined) {
        const candidate = await win.crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
        );
        if (!current()) return false;
        await withKey(db, 'readwrite', (existing, store) => {
          if (existing !== undefined || !current()) return;
          // Never silently replace a missing key while its ciphertext remains.
          if (!records(storage).next().done) throw new Error();
          store.add(candidate, partition);
        });
        if (!current()) return false;
        // Reload the committed winner, including when another window created it.
        key = await withKey(db, 'readonly', checkKey);
        if (!current()) return false;
      }
      checkKey(key);
      if (previous) {
        await unseal(key, id, previous);
        if (!current()) return false;
      }
      const iv = win.crypto.getRandomValues(new Uint8Array(12));
      const bytes = new win.TextEncoder().encode(JSON.stringify(text));
      const sealed = await win.crypto.subtle.encrypt(algorithm(id, turn, iv), key, bytes);
      if (!current()) return false;
      const box = { v: version, turn, iv: encode(iv), ct: encode(sealed) };
      return await withKey(db, 'readwrite', stored => {
        checkKey(stored);
        if (!current()) return false;
        const { seq, expired } = plan(storage, id);
        const raw = JSON.stringify({ ...box, seq });
        if (!current()) return false;
        storage.setItem(slot, raw);
        // A failed save must never evict anything. Leave changed groups alone.
        try {
          for (const { items } of expired) {
            if (items.every(item => storage.getItem(item.slot) === item.raw)) {
              for (const item of items) storage.removeItem(item.slot);
            }
          }
        } catch { report(); }
        return true;
      });
    } catch { report(); return false; }
    finally { if (db) db.close(); }
  }

  function dropTurn(id, turn) {
    try {
      const slot = name(id);
      const storage = win.localStorage;
      const raw = storage.getItem(slot);
      if (raw === null || unpack(raw).turn !== turn || storage.getItem(slot) !== raw) return false;
      storage.removeItem(slot);
      return true;
    } catch { report(); return false; }
  }

  return { snapshot, read, write, dropTurn };
}
