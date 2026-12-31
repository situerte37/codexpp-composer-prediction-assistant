// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
// Slot zero is the commit point for up to five suggestions from one turn.
// The per-account vault never opens another extension's database.
function localPredictionHistory(win, normalize) {
  "use strict";
  const limit = 5;
  const slots = "12345678"; // Four live and, at most, four staged replacements.
  const key = (row, slot) => slot === "0" ? row.id : row.id + ".h" + slot;
  // Seal one record at a time, keeping a spare bank so that the selected
  // suggestion can still be read until a complete new value is staged.
  const bundles="abcdef", partSize=550, partLimit=16;
  const partKey=(row,bank,index)=>row.id+".long."+bank+"."+index;
  function dropParts(row,bank,n=partLimit) {
    for(let i=0;i<n;i++) row.store.dropTurn(partKey(row,bank,i),row.turn);
  }
  function reference(ref,order) {
    return JSON.stringify({parts:ref,h:order?.length>1?order:undefined});
  }
  async function unpack(row,ref) {
    if (!ref || typeof ref.bank!=="string" || ref.bank.length!==1 || !bundles.includes(ref.bank) ||
        !Number.isInteger(ref.count) || ref.count<1 || ref.count>partLimit ||
        typeof ref.tag!=="string" || !/^[a-f0-9-]{36}$/i.test(ref.tag)) return null;
    const pieces=await Promise.all(Array.from({length:ref.count},async(_,i)=>{
      const name=partKey(row,ref.bank,i),record=await row.store.read(name,row.turn,row.store.snapshot(name));
      const prefix=ref.tag+":"+i+":";
      return record?.startsWith(prefix)?record.slice(prefix.length):null;
    }));
    if (pieces.some(x=>x==null)) return null;
    try {return JSON.parse(pieces.join(""))} catch {return null}
  }
  function eligible(t, item) {
    return !!item && !item.past && !!t?.latestTurnId && item.hostKind === "local" && item.sourceTurnId === t.latestTurnId &&
      (item.sourceThreadId == null || item.sourceThreadId === t.threadId) &&
      typeof item.responseId === "string" && !!item.responseId.trim() &&
      typeof item.text === "string" && !!item.text.trim();
  }
  const same = (a,b) => a.responseId === b.responseId || normalize(a.text) === normalize(b.text);
  function merge(t, ...items) {
    const list = [];
    for (const item of items) {
      if (!eligible(t,item)) continue;
      const found = list.findIndex(x => same(x,item));
      if (found < 0) list.push(item);
      else list[found] = item;
    }
    return list.slice(-limit);
  }

  function encode(item, order) {
    const {text,responseId,model,requestedAt,hostKind,serviceTier,generationTrigger,promptVersion} = item;
    const h = order && order.length > 1 ? order : undefined;
    const full = JSON.stringify({text,responseId,model,requestedAt,hostKind,serviceTier,generationTrigger,promptVersion,h});
    if (full.length <= 600) return full;
    // Never truncate the suggestion to make room for optional analytics.
    const compact = JSON.stringify({text,responseId,hostKind,model,generationTrigger,h});
    if (compact.length <= 600) return compact;
    const minimal = JSON.stringify({text,responseId,hostKind,h});
    return minimal.length <= 600 ? minimal : null;
  }

  async function read(row,t) {
    const {store,id,turn} = row;
    const revision = store.snapshot(id);
    const empty = {revision,entries:[],choice:null};
    if (!revision) return empty;
    // Consult only this turn's selected record and its current ordering.
    try { if (JSON.parse(revision)?.turn!==turn) return empty; }
    catch { return empty; }
    async function entry(slot) {
      const name = key(row,slot);
      const value = await store.read(name,turn,slot === "0" ? revision : store.snapshot(name));
      if (!value) return null;
      let obj;
      try { obj = JSON.parse(value); } catch { return null; }
      if (!obj || typeof obj !== "object") return null;
      const body=obj.parts ? await unpack(row,obj.parts) : obj;
      if (!body || typeof body!=="object") return {slot,h:obj.h};
      const {text,responseId,model,requestedAt,hostKind,serviceTier,generationTrigger,promptVersion} = body;
      const item = {text,responseId,model,requestedAt,hostKind,serviceTier,generationTrigger,promptVersion,
        sourceTurnId:t.latestTurnId};
      return eligible(t,item) ? {slot,item,h:obj.h,parts:obj.parts} : null;
    }
    const head = await entry("0");
    if (!head) return empty;
    const h = head.h;
    const order = typeof h === "string" && /^[0-8]{2,5}$/.test(h) && h.includes("0") &&
      new Set(h).size === h.length ? h : "0";
    const entries = await Promise.all([...order].map(slot=>slot==="0" ? head : entry(slot)));
    if (store.snapshot(id) !== revision) return empty;
    const valid=entries.filter(e=>e?.item);
    return {revision,choice:head.item||valid.at(-1)?.item||null,entries:valid};
  }

  // Serialize writers per account and conversation. The visible choice is the
  // commit point. Write older records first, without overwriting any live slot.
  async function write(row,t,previous,result,live,selecting) {
    const {store,id,turn} = row;
    async function commit() {
      if (!live() || !eligible(t,result)) return false;
      const saved = await read(row,t);
      const valid = () => live() && store.snapshot(id) === saved.revision;
      if (!valid()) return false;
      const prior = saved.entries.map(e=>e.item);
      // Navigation from a stale second window must not resurrect evicted items.
      if (selecting && !prior.some(x=>x.responseId===result.responseId)) return false;
      const list = merge(t,...prior,previous,result);
      if (!list.includes(result)) return false;
      const used = new Set(saved.entries.map(e=>e.slot));
      const spare = [...slots].filter(slot=>!used.has(slot));
      const staged = [], order = [];
      const usedBanks=new Set(saved.entries.map(e=>e.parts?.bank).filter(Boolean));
      const keptBanks=new Set();
      let committed = false, pendingBank;
      async function serialize(item,sequence) {
        const ordinary=encode(item,sequence);
        if (ordinary) return ordinary;
        const existing=saved.entries.find(e=>e.parts && e.item.responseId===item.responseId && e.item.text===item.text);
        if (existing) {
          keptBanks.add(existing.parts.bank);
          return reference(existing.parts,sequence);
        }
        // Never stage an uncommitted, oversized predecessor in preference to
        // the actual result. A previously saved long entry is reused above.
        if (item!==result || !win.crypto?.randomUUID) return null;
        const {text,responseId,hostKind}=item;
        const raw=JSON.stringify({text,responseId,hostKind});
        if (raw.length>partSize*partLimit) return null;
        const bank=[...bundles].find(b=>!usedBanks.has(b));
        if (!bank) return null;
        const ref={bank,tag:win.crypto.randomUUID(),count:0};
        pendingBank=bank;
        for(let start=0;start<raw.length;) {
          if (ref.count>=partLimit || !valid()) return null;
          let end=Math.min(raw.length,start+partSize);
          if (end<raw.length && /[\uD800-\uDBFF]/u.test(raw[end-1])) end--;
          const name=partKey(row,bank,ref.count);
          const part=ref.tag+":"+ref.count+":"+raw.slice(start,end);
          if (!await store.write(name,turn,part,store.snapshot(name),valid)) return null;
          ref.count++;start=end;
        }
        const check=await unpack(row,ref);
        if (check?.text!==text || check.responseId!==responseId || check.hostKind!==hostKind) return null;
        keptBanks.add(bank);
        return reference(ref,sequence);
      }
      try {
        for (const item of list) {
          if (item === result) { order.push("0");continue; }
          const old = saved.entries.find(e=>e.slot!=="0" && e.item.responseId===item.responseId && e.item.text===item.text);
          if (old) {
            if (old.parts) keptBanks.add(old.parts.bank);
            order.push(old.slot);continue;
          }
          const value = await serialize(item);
          // A long native suggestion can remain in memory without preventing
          // the next, shorter choice from being saved across restarts.
          if (!value) continue;
          const slot = spare.shift();
          if (!slot || !valid()) return false;
          const name = key(row,slot);
          if (!await store.write(name,turn,value,store.snapshot(name),valid)) return false;
          staged.push(slot);
          order.push(slot);
        }
        const value = await serialize(result,order.join(""));
        if (!value || !valid()) return false;
        committed = await store.write(id,turn,value,saved.revision,valid);
        if (committed) {
          for (const slot of slots) if (!order.includes(slot)) store.dropTurn(key(row,slot),turn);
          for (const bank of usedBanks) if (!keptBanks.has(bank)) dropParts(row,bank);
        }
        return committed;
      } finally {
        if (!committed) for (const slot of staged) store.dropTurn(key(row,slot),turn);
        if (!committed && pendingBank) dropParts(row,pendingBank);
      }
    }
    return exclusive(id, commit);
  }
  function exclusive(id, action) {
    const locks = win.navigator?.locks;
    return locks?.request ? locks.request("composer.assistant:v2:history:" + id, action) : action();
  }
  function retire(row, current) {
    return exclusive(row.id, () => { if (current()) drop(row); });
  }
  function drop(row) {
    for (const slot of "0"+slots) row.store.dropTurn(key(row,slot),row.turn);
    for (const bank of bundles) dropParts(row,bank);
  }
  return { read,write,drop,retire,merge,same,eligible };
}
