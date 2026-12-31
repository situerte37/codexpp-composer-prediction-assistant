// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
// A transaction owns the revision check, all ciphertext writes, pruning and
// the selected head. Another renderer can never commit against an old head.
// Encryption happens outside transactions. No asynchronous crypto call can
// keep an IndexedDB transaction open or commit only part of a suggestion.
function openSuggestionVault(win, partition, warn) {
  "use strict";
  const name = "composer.assistant.v2";
  const prefix = name + "." + partition + ".";
  const validId = s => typeof s === "string" && s.length <= 140 && /^[\w-]+(?:\.[\w-]+)*$/.test(s);
  const validTurn = s => typeof s === "string" && /^[\w-]{1,140}$/.test(s);
  const validText = s => typeof s === "string" && s.length <= 600;
  const report = () => { try { warn(); } catch {} };
  const badKey = () => new Error("Unsupported storage key");
  const range = id => win.IDBKeyRange.bound(prefix + id + ".", prefix + id + ".\uffff");
  const belongs = (id, k) => k === id || k.startsWith(id + ".");
  if (typeof partition !== "string" || !/^[\w-]{1,140}$/.test(partition)) throw badKey();

  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = win.indexedDB.open(name, 1);
      let blocked = false;
      request.onblocked = () => { blocked = true; reject(); };
      request.onerror = () => reject();
      request.onupgradeneeded = () => {
        if (blocked) return request.transaction.abort();
        for (const store of ["keys", "records", "recent"]) request.result.createObjectStore(store);
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) return db.close();
        db.onclose = () => { opening = null; };
        db.onversionchange = () => { opening = null; db.close(); };
        resolve(db);
      };
    }).catch(err => { opening = null; throw err; });
    return opening;
  }

  // All reads are scheduled before returning from this turn. act is synchronous
  // and runs inside the last success callback with every store still active.
  async function transact(mode, reads, act) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(["keys", "records", "recent"], mode);
      const stores = { keys: tx.objectStore("keys"), records: tx.objectStore("records"),
        recent: tx.objectStore("recent") };
      const values = [];
      let remaining = reads.length, result;
      tx.onabort = () => reject();
      tx.oncomplete = () => resolve(result);
      for (const [i, [store, method, key]] of reads.entries()) {
        const req = stores[store][method](key);
        req.onsuccess = () => {
          values[i] = req.result;
          if (--remaining) return;
          try { result = act(stores, ...values); }
          catch { tx.abort(); }
        };
      }
    });
  }

  const keyRequest = ["keys", "get", partition];
  const orderRequest = ["recent", "get", partition];
  const record = id => ["records", "get", prefix + id];
  function checked(key) {
    if (key?.type !== "secret" || key.extractable !== false || key.algorithm?.name !== "AES-GCM" ||
        key.algorithm.length !== 256 || !key.usages.includes("encrypt") || !key.usages.includes("decrypt"))
      throw badKey();
    return key;
  }

  async function keyForWrite(live) {
    const current = await transact("readonly", [keyRequest], (_, key) => key);
    if (current !== undefined) return checked(current);
    if (!live()) throw badKey();
    const candidate = await win.crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const all = win.IDBKeyRange.bound(prefix, prefix + "\uffff");
    return transact("readwrite", [keyRequest, ["records", "getKey", all]], (db, winner, anyData) => {
      if (winner !== undefined) return checked(winner);
      if (!live() || anyData !== undefined) throw badKey();
      db.keys.add(candidate, partition);
      return candidate;
    });
  }

  const encode = bytes => win.btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const decode = text => Uint8Array.from(win.atob(text), ch => ch.charCodeAt(0));
  function params(id, turn, iv) {
    const aad = new win.TextEncoder().encode(JSON.stringify([name, partition, id, turn]));
    return {name:"AES-GCM", iv, additionalData:aad, tagLength:128};
  }
  async function encrypt(key, id, turn, text) {
    if (!validId(id) || !validText(text)) throw badKey();
    const iv = win.crypto.getRandomValues(new Uint8Array(12));
    const bytes = new win.TextEncoder().encode(JSON.stringify(text));
    const ct = await win.crypto.subtle.encrypt(params(id, turn, iv), key, bytes);
    return JSON.stringify({v:2, turn, iv:encode(iv), ct:encode(ct)});
  }
  async function decrypt(key, id, turn, raw) {
    const box = JSON.parse(raw);
    if (box?.v !== 2 || box.turn !== turn || !validTurn(turn) ||
        typeof box.iv !== "string" || box.iv.length !== 16 || typeof box.ct !== "string" ||
        box.ct.length < 24 || box.ct.length > 4824) return null;
    const bytes = await win.crypto.subtle.decrypt(params(id, turn, decode(box.iv)), key, decode(box.ct));
    const text = JSON.parse(new win.TextDecoder("utf-8", {fatal:true}).decode(bytes));
    return validText(text) ? text : null;
  }

  async function snapshot(id) {
    if (!validId(id)) return null;
    try { return await transact("readonly", [record(id)], (_, raw) => raw ?? null); }
    catch { report(); return null; }
  }
  async function read(id, turn, expected) {
    if (!validId(id) || !validTurn(turn)) return null;
    try {
      const [key, raw] = await transact("readonly", [keyRequest, record(id)], (_, k, value) => [k, value]);
      if (!raw || (expected !== undefined && raw !== expected)) return null;
      const out = await decrypt(checked(key), id, turn, raw);
      return await snapshot(id) === raw ? out : null;
    } catch { report(); return null; }
  }

  async function write(id, turn, text, expected, live, batch) {
    if (!validId(id) || !validTurn(turn) || !validText(text) || !live()) return false;
    try {
      const group = id.split(".")[0];
      const key = await keyForWrite(live);
      if (!live()) return false;
      const words = new Map([[id,text]]);
      if (batch) {
        if (group !== id || batch.add.size > 100 || batch.keep.size > 100) return false;
        for (const [slot, piece] of batch.add) {
          if (!belongs(id,slot) || slot === id || !batch.keep.has(slot)) return false;
          words.set(slot, piece);
        }
        for (const slot of batch.keep)
          if (!validId(slot) || !belongs(id,slot) || slot === id) return false;
      }
      const sealed = await Promise.all(Array.from(words, async ([slot, data]) =>
        [slot, await encrypt(key, slot, turn, data)]));
      if (!live()) return false;
      const reads = [keyRequest, record(id), orderRequest];
      if (batch) reads.push(["records","getAllKeys",range(id)]);
      return await transact("readwrite", reads, (db, existingKey, current, order = [], prior = []) => {
        if (!live() || (current ?? null) !== expected) return false;
        checked(existingKey);
        if (batch) {
          // Never publish a head that references a chunk which disappeared
          // between the read and the commit.
          const exists = new Set(prior);
          for (const slot of batch.keep)
            if (!words.has(slot) && !exists.has(prefix + slot)) return false;
          for (const old of prior)
            if (!batch.keep.has(old.slice(prefix.length))) db.records.delete(old);
        }
        for (const [slot, data] of sealed) db.records.put(data, prefix + slot);
        const next = [group, ...order.filter(entry => entry !== group)];
        for (const evicted of next.slice(200)) {
          if (!validId(evicted) || evicted.includes(".")) throw badKey();
          db.records.delete(prefix + evicted);
          db.records.delete(range(evicted));
        }
        db.recent.put(next.slice(0,200),partition);
        return true;
      });
    } catch { report(); return false; }
  }

  async function dropTurn(id, turn, active = () => true) {
    if (!validId(id) || id.includes(".") || !validTurn(turn)) return false;
    try {
      return await transact("readwrite", [record(id),orderRequest], (db, raw, order = []) => {
        if (!raw || JSON.parse(raw).turn !== turn || !active()) return false;
        db.records.delete(prefix + id);
        db.records.delete(range(id));
        db.recent.put(order.filter(k => k !== id), partition);
        return true;
      });
    } catch { report(); return false; }
  }
  return { snapshot, read, write, dropTurn };
}
