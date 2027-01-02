// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
function openComposerFrame({ runtime, doc, env, sampler, switches, fresh }) {
  const loading = "对话还在加载，请稍后再试";

  function surface() {
    try {
      const native = env.composerSurface(doc);
      if (!native?.home) return native?.id ? native : null;
      if (!switches().manual || !sampler.isolated()) return null;
      const draft = env.firstDraft(runtime, doc, native.root);
      if (!draft || typeof draft !== "object" || Array.isArray(draft)) return null;
      return { ...native, ...draft };
    } catch {
      return null;
    }
  }

  function inspect() {
    const base = surface();
    if (!base || base.home) return base;
    const s = { ...base, blocked: loading, inline: false };
    try {
      const binding = env.activeComposer(doc, base.id);
      if (!binding) return s;
      Object.assign(s, binding);
      const { editor, scope, controller } = binding;
      const view = s.view = controller?.view;
      if (!editor || !scope || !view || view.isDestroyed) return s;

      const turns = runtime.c.tLJG?.exports;
      if (turns?.q == null || turns.A == null) return s;
      const thread = { hostId: "local", threadId: base.id };
      const keys = scope.get(turns.q, thread);
      if (!keys?.length) return s;
      const turn = s.turn = scope.get(turns.A, keys[keys.length - 1]);
      if (!turn?.turnId) return s;
      s.target = { ...thread, latestTurnId: turn.turnId };
      s.token = env.snapshot(runtime, doc, s.target);

      const atoms = runtime.c.ppbW?.exports;
      if (atoms?.S == null) return s;
      const enabled = scope.get(atoms.S);
      if (enabled == null) return s;
      if (!enabled) {
        s.blocked = "请在 Codex 设置的通用选项中打开「显示预测消息」";
        return s;
      }
      if (s.token?.editor !== editor) return s;
      if ([atoms.t, atoms.u, atoms.b, atoms.a].some(atom => atom == null)) return s;
      const event = scope.get(atoms.t);
      s.accepted = event?.interaction === "accepted" &&
        event.prediction?.sourceTurnId === turn.turnId;
      s.adopted = s.accepted ? event.prediction : null;
      s.ignored = scope.get(atoms.u) === turn.turnId;
      s.cached = scope.get(atoms.b);
      s.live = scope.get(atoms.a);
      s.visible = !!editor.querySelector("[data-cumberbatch]");
      s.hasDraft = view.state.doc.content.size !== 2;
      s.working = turn.status === "inProgress" && !turn.automationKind;
      if (s.working) {
        s.blocked = "回复结束后可生成新建议";
      } else if (turn.status !== "completed" || turn.automationKind) {
        s.blocked = "当前回复不支持新预测";
      } else {
        s.inline = !!(!s.accepted && !s.ignored && !s.hasDraft && view.editable &&
          !view.composing && editor.getAttribute("aria-expanded") !== "true" &&
          fresh(s.cached, s.target) && fresh(s.live, s.target));
        s.blocked = "";
      }
    } catch {
      s.blocked = loading;
      s.inline = false;
    }
    return s;
  }

  function getQuery(s) {
    try {
      if (!s || s.home || !s.token || s.token.editor !== s.editor ||
          !s.target?.threadId || !s.target.latestTurnId) return null;
      const client = s.scope?.queryClient;
      if (!client) return null;
      const key = runtime.c.oguo.exports.p(s.token.account, s.token.user, s.target);
      if (key == null) return null;
      const query = client.getQueryCache().find({ queryKey: key, exact: true });
      return query ? { key, client, query } : null;
    } catch {
      return null;
    }
  }

  return { surface, inspect, getQuery };
}

function makeRefreshMark(doc) {
  const create = tag => doc.createElementNS("http://www.w3.org/2000/svg", tag);
  const svg = create("svg");
  const attrs = {
    width: 24, height: 24, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", "stroke-width": 1.9,
    "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": true
  };
  for (const [name, value] of Object.entries(attrs)) svg.setAttribute(name, String(value));

  const radius = 8;
  const gap = Math.PI / 9;
  const offset = ([x, y], angle, distance) =>
    [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
  const point = coords => coords.map(n => +n.toFixed(3)).join(" ");
  for (const rotation of [0, Math.PI]) {
    const start = offset([12, 12], rotation - Math.PI + gap, radius);
    const tip = offset([12, 12], rotation - gap, radius);
    const backward = rotation - gap - Math.PI / 2;
    const left = offset(tip, backward - Math.PI / 4, 4.25);
    const right = offset(tip, backward + Math.PI / 4, 4.25);
    const path = create("path");
    path.setAttribute("d", [
      "M", point(start), "A", radius, radius, 0, 0, 1, point(tip),
      "M", point(left), "L", point(tip), "L", point(right)
    ].join(" "));
    svg.appendChild(path);
  }
  return svg;
}

// Same native editor, account, turn and inline suggestion query as Codex.
// A selected suggestion or an explicit editor action may edit a draft. Never submit.
function mountLocalPredictionUI(ctx, env) {
  "use strict";
  // Translate host events into a small disposable UI port. Only two boolean
  // preferences cross the backend boundary. The editor never receives ctx.
  const switchNames = new Map([
    ["codexAppPredictionManual", "manual"],
    ["codexAppPredictionCache", "cache"]
  ]);
  const affected = new Set([...switchNames.keys(), "activeRelayId", "relayProfilesEnabled", "enhancementsEnabled"]);
  return attachSuggestionPanel({
    preferences: () => ctx.backend.call("predictionOptions"),
    notify: text => ctx.toast(text),
    defer: (fn, delay) => ctx.setTimeout(fn, delay),
    listen: (...args) => ctx.listen(...args),
    observe(repaint, refresh, disable) {
      ctx.onScan(repaint, {phase: "light"});
      ctx.on("settings/loaded", info => {
        const names = info?.changedKeys;
        if (!Array.isArray(names) || names.some(name => affected.has(name))) void refresh();
      });
      ctx.on("settings/changed", info => {
        if (!affected.has(info?.key)) return;
        const key = switchNames.get(info.key);
        if (!key || info.value === false) disable(key);
        if (info.persisted) void refresh();
      });
      ctx.on("relayProfile/switched", () => { disable(); void refresh(); });
    }
  }, env);
}

function attachSuggestionPanel(services, env) {
  "use strict";
  const { runtime, doc, original, snapshot, sameSession, timeoutOnly, note, own } = env;
  const win = doc.defaultView || window;
  const sampler = freshComposerRequest(runtime, original, win);
  const history = localPredictionHistory(win,sampler.normalize);
  const draft = localPredictionDraft(runtime,doc);
  const prompts = localDraftPrompts();
  const marker = "user:composer-prediction-assistant";
  const picker = localPredictionPicker(doc,win,marker,inspectPanel,insertChoice,action=>manualClick(action,true),assistDraft,changed);
  const style = doc.createElement("style");
  style.dataset.codexPlusExt = marker;
  const css = [
    'button[data-local-prediction]{display:inline-flex!important;align-items:center;justify-content:center;gap:4px;',
    'flex:none;height:28px;width:auto!important;padding:0 7px;box-sizing:border-box;white-space:nowrap;',
    'background:transparent;color:var(--color-text-primary,#e7e7e7);font:inherit;font-size:12px;',
    'line-height:16px;border:0;border-radius:8px;cursor:pointer;-webkit-app-region:no-drag}',
    'button[data-local-prediction]:hover{background:color-mix(in srgb,currentColor 10%,transparent)}',
    'button[data-local-prediction]:focus-visible{outline:2px solid var(--color-text-accent,#86baff);outline-offset:1px}',
    'button[data-local-prediction][aria-disabled=true]{color:var(--color-text-secondary,#b6beca);cursor:default}',
    'button[data-local-prediction] svg{width:15px;height:15px;flex:none;pointer-events:none}',
    'button[data-local-prediction][data-narrow=true]{width:28px!important;padding:0}',
    'button[data-local-prediction][data-narrow=true] span{display:none}',
    'button[data-local-prediction][aria-busy=true] svg{animation:lc-predict-spin 1.2s linear infinite}',
    '@keyframes lc-predict-spin{to{transform:rotate(360deg)}}',
    '@media(prefers-reduced-motion:reduce){button[data-local-prediction] svg{animation:none!important}}',
    '[data-local-prediction-history]{display:inline-flex;align-items:center;flex:none;height:28px;',
    'font:inherit;font-size:12px;line-height:16px;color:var(--color-text-primary,#e7e7e7);',
    'font-variant-numeric:tabular-nums;white-space:nowrap;-webkit-app-region:no-drag}',
    '[data-local-prediction-history] button{display:inline-flex;align-items:center;justify-content:center;',
    'width:26px;height:28px;padding:0;border:0;border-radius:8px;cursor:pointer;background:transparent;color:inherit}',
    '[data-local-prediction-history] button:hover{background:color-mix(in srgb,currentColor 10%,transparent)}',
    '[data-local-prediction-history] button:focus-visible{outline:2px solid var(--color-text-accent,#86baff);outline-offset:1px}',
    '[data-local-prediction-history] button[aria-disabled=true]{opacity:.38;cursor:default;background:transparent}',
    '[data-local-prediction-history] svg{width:16px;height:16px;pointer-events:none}',
    '[data-local-prediction-history] span{display:inline-block;min-width:23px;text-align:center;color:var(--color-text-secondary,#bdc5d1)}',
    '[data-local-prediction-history][data-narrow=true] button{width:24px}',
    '[data-local-prediction-history] button[data-local-continue]{width:auto;min-width:36px;padding:0 6px;font:inherit;white-space:nowrap}',
    '[data-local-prediction-history][data-narrow=true] button[data-local-continue]{min-width:34px;padding:0 5px}',
    '[data-local-prediction-history][data-single=true] [data-local-history-step]{display:none}',
    '[data-local-prediction-history] button[data-local-history-count]{gap:3px;min-width:43px}',
    '[data-local-prediction-history] button[data-local-history-count]::after{content:"";width:5px;height:5px;',
    'border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-1px) rotate(45deg)}',
    '[data-local-prediction-history] button[data-local-history-count][aria-expanded=true]::after{transform:translateY(1px) rotate(225deg)}',
    'button[data-local-prediction][data-icon=true]{width:28px!important;padding:0}',
    'button[data-local-prediction][data-icon=true] span{display:none}',
    'button[data-local-prediction][data-edit=true][data-narrow=true]{width:auto!important;padding:0 5px}',
    'button[data-local-prediction][data-edit=true][data-narrow=true] span{display:inline}',
    'button[data-local-prediction][data-edit=true][data-narrow=true] svg{display:none}',
    picker.css
  ].join("");
  style.textContent = css;
  doc.head?.appendChild(style);
  let disposed = false, button, anchor, label, uiFrame = 0, fallbackTimer = 0, active = null;
  let options = { manual: false, cache: false }, version = 0, settingsRead = 0;
  let lastSaved, pendingClick = null, manualFailed, hasWarned = false, scopeNotice = false, routeNotice;
  let recent=null, pager=null, writes=Promise.resolve();
  let assist=null, sequence=0;
  const manualJobs=new Map();
  const sameIdentity=(a,b)=>!!a && !!b && a.account===b.account && a.user===b.user && a.revision===b.revision;
  function sourceIdentity(state) {
    const wanted = state.target;
    const after = snapshot(runtime, doc, wanted) ?? state.token;
    if (!sameIdentity(after, state.token)) return null;
    if (!sameIdentity(env.identity(runtime, after.scope), after)) return null;
    const actual = env.lastTurn(runtime, after.scope, wanted);
    if (!actual || actual.automationKind || actual.status !== "completed") return null;
    return actual.turnId === wanted.latestTurnId ? after : null;
  }
  function nativeStatus(t,token,message) {
    if (recent && fresh(t,recent.target) && sameIdentity(recent.token,token) &&
        !manualJobs.has(t.threadId) && !recent.items.length) {
      recent.notice=message;changed();
    }
  }

  // The built-in request can expire inside the official service at 30 s.
  // Use the existing retry budget. In the background, validate the exact
  // completed turn through its app scope without consulting another editor.
  function recoverPrediction(target,identity) {
    if (!sampler.isolated() || !options.manual || !alive() || !identity || manualJobs.has(target.threadId)) return null;
    const background=!identity.editor;
    const s=background ? {target,id:target.threadId,scope:identity.scope,token:identity} : inspect();
    if (background) {
      if (!identity.ready || sampler.readiness(s)!=="ready") return null;
    } else if (!s?.inline || s.blocked || !fresh(s.target,target) || !sameSession(identity,s.token)) return null;
    const abort=new AbortController();
    const valid=()=>{
      if (abort.signal.aborted || !alive() || !options.manual || manualJobs.has(s.id)) return false;
      if (!background) return !!checkCurrent(s)?.inline;
      const now=snapshot(runtime,doc,target);
      return !!now?.ready && sameSession(identity,now);
    };
    const task=sampler.generate(s,null,abort.signal,valid,
      event=>note(event==="manual_requested"?(background?"retry_background":"retry_isolated"):event));
    Object.defineProperty(task,Symbol.dispose,{value:()=>abort.abort()});
    return task;
  }
  const stores = new Map();
  const alive = () => !disposed && own();
  // The host can ignore mutations of extension-owned nodes. Reuse the
  // original nodes and listeners so losing a toolbar never restarts a job.
  let sheetRules = style.sheet?.cssRules.length;
  let watchedHead, watchedParent, watchedButton, watchedPager;
  const observer = typeof win.MutationObserver === "function"
    ? new win.MutationObserver(records => repairPresentation(
        records.some(record => record.target === doc.head || style.contains(record.target))))
    : null;

  function watchPresentation() {
    if (!observer || !alive()) return;
    const parent = anchor?.parentElement;
    if (watchedHead === doc.head && watchedParent === parent &&
        watchedButton === button && watchedPager === pager) return;
    observer.disconnect();
    watchedHead = doc.head; watchedParent = parent;
    watchedButton = button; watchedPager = pager;
    if (doc.head) observer.observe(doc.head, {childList:true});
    observer.observe(style, {childList:true, characterData:true, subtree:true,
      attributeFilter:["disabled","media","type"]});
    if (parent) observer.observe(parent, {childList:true});
    for (const node of [button,pager?.root,pager?.count,pager?.extend]) {
      if (node) observer.observe(node, {childList:true,attributeFilter:["hidden","style"]});
    }
  }

  function reveal(node) {
    if (node.hidden) node.hidden = false;
    const inline = node.style;
    if (inline.display === "none") inline.removeProperty("display");
    if (inline.visibility === "hidden") inline.removeProperty("visibility");
    if (inline.opacity === "0") inline.removeProperty("opacity");
  }

  function repairPresentation(verify) {
    if (!alive()) return;
    if (doc.head) {
      if (style.parentNode !== doc.head) doc.head.appendChild(style);
      for (const key of ["disabled","media","type"])
        if (style.hasAttribute(key)) style.removeAttribute(key);
      if (style.sheet?.disabled) style.sheet.disabled = false;
      if (style.firstChild?.data !== css || style.childNodes.length !== 1 ||
          (verify && sheetRules && style.sheet && style.sheet.cssRules.length !== sheetRules)) {
        style.textContent = css;
      }
      sheetRules ??= style.sheet?.cssRules.length;
    }
    if (!options.manual || !button || !anchor?.isConnected || anchor !== active?.add) return;
    if (anchor.nextElementSibling !== button) anchor.after(button);
    reveal(button);
    if (label.parentNode !== button || !button.querySelector("svg"))
      button.replaceChildren(makeRefreshMark(doc),label);
    if (!pager || pager.group !== recent) return;
    const {root,count,number,extend,prev,next} = pager;
    if (button.nextElementSibling !== root) button.after(root);
    if (count.parentNode !== root || prev.parentNode !== root || next.parentNode !== root)
      root.append(prev,count,next);
    if (number.parentNode !== count) count.appendChild(number);
    reveal(root); reveal(count);
    if (button.dataset.edit === "true") {
      if (extend.parentNode !== root) root.prepend(extend);
      reveal(extend);
    }
  }
  const announce = message => { if (alive()) services.notify(message); };
  function failureNote(error) {
    // Only return a fixed description. Server error details can contain
    // private request data and do not belong in the panel or diagnostics.
    const detail=String(error?.message||"");
    if (error?.name==="TimeoutError" || timeoutOnly(error) || /timed?\s*out/i.test(detail))
      return "本次预测超时，可点「重试」再试一次";
    if (/rate.limit|\b429\b|quota/i.test(detail)) return "当前请求太频繁或额度不足，稍后再试";
    if (/unauthori[sz]ed|\b401\b|not logged in/i.test(detail)) return "登录状态已失效，请检查 Codex 登录后重试";
    if (/offline|network|connection|stream|websocket|disconnect|ECONNRESET|ENOTFOUND/i.test(detail))
      return "连接中断，原文已保留，连接恢复后可重试";
    return "本次未能生成，原内容已保留，可点「重试」";
  }
  const fresh = (a,b) => a && b && a.threadId === b.threadId && a.latestTurnId === b.latestTurnId;
  const hasText = (value, turn) => value?.sourceTurnId === turn && typeof value.text === "string" && value.text.trim().length > 0;
  // Only plain, short suggestions belong in the native one-line widget.
  // Restoring and browsing must respect the same boundary as a fresh result.
  const inlineText = item => typeof item?.text==="string" && item.text.length<=350 &&
    !/[\r\n\u0000-\u001f\u2028\u2029]/u.test(item.text) && !/^\s*[\/@!]/u.test(item.text);
  const warnCache = () => { if (!hasWarned) { hasWarned = true; note("cache_unavailable"); } };

  const { inspect, surface, getQuery } = openComposerFrame({
    doc, env, runtime, sampler, switches: () => options, fresh
  });

  function checkCurrent(s) {
    if (!alive()) return null;
    const z = inspect();
    if (!z || z.blocked || !fresh(s.target,z.target) || !sameSession(s.token,z.token)) return null;
    return z;
  }

  function publish(s, result) {
    const z=checkCurrent(s);
    if (!z?.inline || !hasText(result,z.target.latestTurnId) || !inlineText(result)) return false;
    const current=getQuery(z);
    if (!current || !current.query.getObserversCount()) return false;
    if (current.query.state.data === result && z.visible) return true;
    // Publish into the existing observed query. Codex renders its own gray
    // suggestion and retains the native composition/Tab acceptance behavior.
    current.client.setQueryData(current.key,result);
    return true;
  }

  function confirmDisplay(s, expected) {
    // Do not claim that writing to the query has already painted the widget.
    services.defer(()=>{
      if (!alive()) return;
      const z=checkCurrent(s);
      if (!z?.inline || getQuery(z)?.query.state.data?.responseId!==expected.responseId) return;
      if (!z.visible || paintedPrediction(z)?.responseId!==expected.responseId) {
        note("manual_not_visible");
        announce("已收到建议，当前输入框没有显示。可点「恢复」再试");
      } else {
        note("manual_shown");
        announce("已恢复本轮建议，按 Tab 采纳");
      }
    },450);
  }

  async function digest(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const hash = new Uint8Array(await win.crypto.subtle.digest("SHA-256",bytes));
    return Array.from(hash,c=>c.toString(16).padStart(2,"0")).join("");
  }

  async function storage(target, owner) {
    if (!alive() || !options.cache || !owner) return null;
    if (!win.crypto?.subtle || !win.indexedDB) {
      warnCache();
      return null;
    }
    // Tag each role separately. Never use an account, thread or turn as a storage key.
    const hash = (domain, value) => digest(["assistant-v2", domain, owner.account, owner.user, value]);
    const [partition, id, turn] = await Promise.all([
      hash("account", target.hostId), hash("thread", target.threadId), hash("turn", target.latestTurnId)
    ]);
    if (!alive() || !options.cache) return null;
    if (!stores.has(partition)) {
      if (stores.size >= 4) stores.delete(stores.keys().next().value);
      stores.set(partition, openSuggestionVault(win, partition, warnCache));
    }
    return { id, turn, store: stores.get(partition) };
  }

  const matches = (group,s) => !!group && fresh(group.target,s?.target) && sameSession(group.token,s.token);

  // Load once per composer, including when Codex has already dismissed the
  // inline preview. No draft, provisional input or other account is cached.
  function groupFor(s) {
    if (!s?.target || !s.token || !s.editor || s.token.editor!==s.editor) return null;
    if (!matches(recent,s)) {
      const group=recent={target:s.target,token:s.token,items:[],selected:null,observed:null,loading:options.cache && !s.home};
      const current=version;
      if (group.loading) {
        writes.then(async()=>{
          if (!alive() || recent!==group || current!==version) return;
          const row=await storage(s.target,s.token);
          if (!row || recent!==group) return;
          const saved=await history.read(row,s.target);
          if (!alive() || recent!==group || current!==version || !options.cache) return;
          group.items=history.merge(s.target,...saved.entries.map(e=>e.item),...group.items);
          group.restored=!!saved.choice;
          if (!group.selected && saved.choice) group.selected=saved.choice.responseId;
        }).catch(warnCache).finally(()=>{
          group.loading=false;
          if (alive() && recent===group) changed();
        });
      }
    }
    if (recent.token.editor!==s.editor) {
      picker.close();
      recent.token=s.token;
    }
    return recent;
  }

  function track(s,item,select=false) {
    const group=groupFor(s);
    if (!group || !history.eligible(s.target,item)) return group;
    if (!group.items.includes(item)) group.items=history.merge(s.target,...group.items,item);
    if (select || !group.selected) group.selected=item.responseId;
    return group;
  }
  function selected(group) {
    return group?.items.find(item=>item.responseId===group.selected) || group?.items.at(-1);
  }

  // A native result may arrive with no subscribed inline query. The current
  // panel can consume that result without starting another request.
  function onPrediction(t,identity,result) {
    if (!history.eligible(t,result)) return;
    remember(t,identity,result);
    if (!options.manual || !alive() || !identity) return;
    const s=inspect();
    if (!s || s.blocked || !fresh(t,s.target) || !sameSession(identity,s.token)) return;
    if (!s.inline) {
      track(s,result,true);
      changed();
      note("automatic_panel");
    }
  }

  function remember(t,identity,result,previous=null,selecting=false,background=null) {
    if (!options.cache || !identity || !history.eligible(t,result) ||
        (lastSaved?.result === result && sameSession(lastSaved.identity,identity))) return;
    const current = version;
    lastSaved = { result, identity };
    const valid = () => {
      if (!alive() || current!==version || !options.cache) return false;
      if (background) return !!sourceIdentity(background);
      const z=snapshot(runtime,doc,t);
      if (!sameSession(identity,z)) return false;
      const last=z.scope.get(runtime.c.tLJG.exports.q,{hostId:"local",threadId:t.threadId})?.at(-1);
      const row=last!=null && z.scope.get(runtime.c.tLJG.exports.A,last);
      return row?.turnId===t.latestTurnId && row.status==="completed" && !row.automationKind;
    };
    writes=writes.then(async()=>{
      if (!valid()) return;
      const row=await storage(t,identity);
      if (!row || !valid()) return;
      const ok=await history.write(row,t,previous,result,valid,selecting);
      if (ok) note("cache_saved");
      else if (valid()) {
        lastSaved=null; note("cache_skipped");
        if (!selecting && recent && fresh(recent.target,t) && sameIdentity(recent.token,identity) &&
            recent.items.some(v=>v.responseId===result.responseId)) {
          recent.notice="本条建议未能保存，离开会话前可点选填入草稿";
          changed();
        }
      }
    }).catch(warnCache);
  }

  async function restore(t,identity) {
    if (!options.cache || !identity?.editor || !identity.ready || !alive()) return null;
    const current=version;
    try {
      await writes;
      if (!alive() || current!==version || !options.cache) return null;
      const row=await storage(t,identity);
      if (!row) return null;
      const { store,id }=row;
      const {revision:initial,choice:data}=await history.read(row,t);
      if (!data || current!==version || !options.cache || !alive()) return null;
      const auth=original.isEnabledByRemoteConfig();
      let permitted;
      try { permitted=await auth; } finally { auth?.[Symbol.dispose]?.(); }
      if (await store.snapshot(id) !== initial) return null;
      const latest=snapshot(runtime,doc,t);
      if (!permitted || !alive() || !options.cache || current!==version || !latest?.ready ||
          !sameSession(identity,latest)) return null;
      if (!inlineText(data)) {
        if (!options.manual) return null;
        const s=inspect();
        if (!s?.token || !fresh(t,s.target) || !sameSession(s.token,identity)) return null;
        groupFor(s);changed();
        note("cache_restored_panel");
        return {panelOnly:true,sourceTurnId:t.latestTurnId};
      }
      note("cache_restored");
      return { ...data,sourceTurnId:t.latestTurnId };
    } catch { warnCache(); return null; }
  }

  function paintedPrediction(s) {
    const pluginKey=runtime.c.R9Yl?.exports?.k;
    return pluginKey?.getState?.(s.controller.view.state)?.prediction;
  }

  function clearPriorPreview(s) {
    if (!s?.visible || !s.token || !s.target || s.controller.view.composing) return;
    const previous=paintedPrediction(s);
    if (!previous?.sourceTurnId || previous.sourceTurnId===s.target.latestTurnId ||
        previous.hostKind!=="local" || previous.kind ||
        (previous.sourceThreadId!=null && previous.sourceThreadId!==s.id)) return;
    const v=s.controller.view;
    const key=runtime.c.R9Yl.exports.k;
    // Clear only this native widget. Do not edit the document or undo stack.
    v.dispatch(v.state.tr.setMeta(key,null).setMeta("addToHistory",false));
    s.visible=false;
  }

  // Refresh never clears the old text or uses an automatic-prediction cache
  // as a successful result. Keep a rollback point until the widget paints.
  async function swap(s, previous, result, signal, selecting=false) {
    const observed=getQuery(s);
    if (!observed || signal.aborted || !checkCurrent(s) || !observed.query.getObserversCount() ||
        observed.query.state.fetchStatus==="fetching" || observed.query.state.data!==previous) return false;
    const {client,query,key}=observed;
    const oldState=query.state;
    let committed=false;
    try {
      if (!publish(s,result)) return false;
      for (let i=0;i<15;i++) {
        const visible=checkCurrent(s);
        if (!visible?.inline || signal.aborted || query.state.data?.responseId!==result.responseId) return false;
        if (visible.visible && paintedPrediction(visible)?.responseId===result.responseId) {
          committed=true;
          note(selecting?"history_shown":"manual_shown");
          try {
            track(s,previous);
            track(s,result,true).observed=result.responseId;
            remember(s.target,s.token,result,previous,selecting);
          } catch { warnCache(); }
          return true;
        }
        await new Promise(resolve=>win.setTimeout(resolve,60));
      }
      return false;
    } finally {
      if (!committed && query.state.data?.responseId===result.responseId &&
          client.getQueryCache().find({queryKey:key,exact:true})===query) {
        // Compare-and-restore just this query, never a newer reply or account.
        if (previous !== undefined) client.setQueryData(key,previous);
        else query.setState({ ...oldState, data:undefined });
        note(selecting?"history_rolled_back":"manual_rolled_back");
      }
    }
  }

  async function manualClick(action,fromPanel=false) {
    if (!alive() || !options.manual || (assist?.busy && action!=="cancel")) return;
    let s=inspect();
    if (!s?.target || s.home || !s.token || s.blocked) return;
    const activeRequest=manualJobs.get(s.id);
    if (activeRequest || pendingClick) {
      if (action==="cancel" && activeRequest && !activeRequest.abort.signal.aborted &&
          Date.now()-activeRequest.started>=400 && fresh(activeRequest.state.target,s.target) &&
          sameIdentity(activeRequest.state.token,s.token)) {
        activeRequest.abort.abort();
        if (matches(recent,s)) recent.notice="已取消，原建议已保留";
        note("manual_cancelled");changed();
      }
      return;
    }
    if (action==="cancel") return;
    const old=getQuery(s);
    const group=groupFor(s);
    if (!group) return;
    const prev=old?.query.state.data;
    const before=selected(group);
    const current=history.eligible(s.target,before) ? before :
      history.eligible(s.target,prev) ? prev : null;
    // Restoring never triggers sampling, even when the native preview has
    // already disappeared. The panel remains available in every case.
    if (action==="restore") {
      if (s.ignored && !s.hasDraft && !s.accepted && history.eligible(s.target,prev)) {
        const ignore=runtime.c.ppbW.exports.u;
        if (s.scope.get(ignore)!==s.target.latestTurnId) return;
        s.scope.set(ignore,null);
        await new Promise(resolve=>win.requestAnimationFrame(resolve));
        s=checkCurrent(s);
        if (!s) return;
      }
      if (s.inline && history.eligible(s.target,prev) && publish(s,prev)) {
        note("manual_recovered");return confirmDisplay(s,prev);
      }
      if (pager?.group===group) picker.show(pager);
      return;
    }
    const abort=new AbortController();
    const job=pendingClick={abort,state:s,refreshing:!!current,started:Date.now(),sent:false,
      dismissed:picker.dismissals(),
      panelOnly:!s.inline || !old?.query.getObserversCount() ||
        (!!s.visible && (!history.eligible(s.target,prev) || paintedPrediction(s)?.responseId!==prev.responseId))};
    group.notice="";
    manualJobs.set(s.id,job);
    const notify=msg=>{
      if (matches(recent,s)) recent.notice=msg;
      if (!fromPanel && checkCurrent(s)) announce(msg);
    };
    if (job.panelOnly && !fromPanel && pager?.group===group) picker.show(pager);
    changed();
    try {
      const stillCurrent=()=>!abort.signal.aborted && alive() && options.manual && manualJobs.get(s.id)===job &&
        (!!checkCurrent(s) || (job.sent && options.cache && !!sourceIdentity(s)));
      const generate=()=>sampler.generate(s,current,abort.signal,stillCurrent,event=>{
        if (event==="manual_requested") {
          job.sent=true;
          env.preferManual?.(s.target,s.token);
        }
        note(event);
      });
      const locks=win.navigator?.locks;
      let elsewhere=false;
      const result=locks?.request ? await locks.request(
        "cpp:prediction:"+s.id+":"+s.target.latestTurnId,{ifAvailable:true},
        lock=>{if (lock) return generate();elsewhere=true;return null;}
      ) : await generate();
      const now=checkCurrent(s);
      if (!stillCurrent()) return;
      if (elsewhere) return notify("这个会话已在其他窗口生成建议，稍后再试");
      if (!now) {
        if (history.eligible(s.target,result) && options.cache) {
          const token=sourceIdentity(s);
          if (token) {
            remember(s.target,token,result,current,false,s);
            note("manual_background");
          }
        }
        return;
      }
      const destination=groupFor(now);
      if (!destination) return;
      manualFailed=null;
      if (!history.eligible(now.target,result)) {
        note("manual_unchanged");
        return notify(destination.items.length ? "模型没有返回文字，已保留原建议" : "本轮没有可用建议，未改动输入框");
      }
      if (destination.items.some(item=>item.text===result.text))
        destination.notice="模型这次返回了相同的文字，已显示该条";
      // Preserve the actual output in the panel even when a multiline or
      // command-like answer is not suitable for native inline acceptance.
      if (!inlineText(result)) job.panelOnly=true;
      const observed=getQuery(now);
      if (!job.panelOnly && now.inline && observed && observed.query===old?.query &&
          observed.query.state.data===prev && observed.query.getObserversCount() &&
          observed.query.state.fetchStatus!=="fetching" && !env.pending(s.target)) {
        if (await swap(s,prev,result,abort.signal)) return;
        if (!stillCurrent()) return;
        if (!job.panelOnly && checkCurrent(s)?.inline) {
          notify(s.visible ? "新灰字未能显示，已保留原建议，新结果可在面板查看" : "灰字未能显示，新建议已放在预测面板");
          if (s.visible && current) {
            track(now,result);
            destination.selected=current.responseId;
            note("manual_panel");return;
          }
        }
      }
      // Sampling may finish while the user is typing or after native acceptance.
      // Update the panel only. This branch cannot write to the editor.
      track(now,result,true);
      remember(now.target,now.token,result,current);
      if (!fromPanel && !now.hasDraft && !now.accepted && pager?.group===destination &&
          !job.detached && job.dismissed===picker.dismissals() && doc.visibilityState!=="hidden")
        picker.show(pager);
      note("manual_panel");
    } catch (e) {
      if (!abort.signal.aborted && alive() && checkCurrent(s)) {
        const timedOut=timeoutOnly(e) || e?.name==="TimeoutError" || /timed?\s*out/i.test(e?.message??"");
        if (timedOut) manualFailed=s.target;
        note(timedOut?"manual_timeout":"manual_failed");
        if (group.items.length && timedOut) notify("刷新超时，已保留原建议");
        else notify(failureNote(e));
      }
    } finally {
      if (pendingClick?.abort===abort) pendingClick=null;
      if (manualJobs.get(s.id)===job) manualJobs.delete(s.id);
      changed();
    }
  }

  function removePager() {
    picker.close();
    pager?.root.remove();
    pager=null;
  }

  function inspectChoices(control) {
    if (!alive() || !options.manual || control!==pager || !control?.root.isConnected ||
        !recent || control.group!==recent) return;
    const s=inspect();
    if (!s?.token || !matches(recent,s) || s.add!==anchor || s.editor!==recent.token.editor) return;
    const previous=selected(recent), index=recent.items.indexOf(previous);
    const observed=getQuery(s);
    const auto=!s.home && env.pending(s.target);
    const waiting=!!auto || (!recent.items.length && !recent.notice && observed?.query.state.fetchStatus==="fetching");
    const busy=!!pendingClick;
    return {control,s,index,items:recent.items,previous,busy,waiting,blocked:s.blocked,
      started:pendingClick?.started,autoSince:auto?.started,notice:recent.notice||""};
  }

  function discardAssist() {
    const job=assist;assist=null;
    if (job?.busy) job.abort.abort();
  }
  function cancelAssist() {
    const previous=assist?.previous;
    discardAssist();
    // Only an explicit cancellation on the same pristine draft may bring
    // its earlier previews back. Changing the text or session drops them.
    if (previous) {
      assist=previous;
      if (!linked(inspect(),previous)) assist=null;
    }
    changed();
  }
  function linked(s,job) {
    return alive() && options.manual && !!job && job===assist && !job.abort.signal.aborted &&
      job.group===recent && matches(job.group,s) && prompts.current(s,job.task);
  }
  function hasWords(s) {
    return !!s?.controller?.view?.state?.doc?.textContent?.trim();
  }
  function canEdit(s) {
    const v=s?.controller?.view;
    return !!s?.token && v?.editable && !v.isDestroyed && !v.composing &&
      (!s.blocked || s.working) && !pendingClick?.local;
  }
  function inspectPanel(control) {
    const view=inspectChoices(control);
    if (!view) return;
    const {s}=view, editor=s.controller.view;
    const available=hasWords(s);
    const job=linked(s,assist) ? assist : null;
    const extra=job?.rows||[];
    return {...view,items:[...extra,...view.items],index:view.index<0?-1:view.index+extra.length,
      hasText:available,selectedText:!editor.state.selection.empty,
      assistBusy:job?.busy ? job.task.mode : "",assistHint:job?.hint||"",rawReply:job?.raw||"",previewCount:extra.length,
      directBusy:!!(job?.busy && job.task.direct),lockEdit:!!pendingClick || !canEdit(s)};
  }
  // Only explicit editor actions can pass draft text to the model.
  async function assistDraft(control,mode,direct=false) {
    if (assist?.busy) {
      if (assist.task.mode===mode) cancelAssist();
      return;
    }
    const view=inspectPanel(control);
    if (!view || !view.hasText || (direct ? !canEdit(view.s) : view.lockEdit)) return;
    const {s}=view, task=prompts.capture(s,mode,direct);
    const action=mode==="continue"?"续写":"优化";
    if (!task) return announce(mode==="continue"?"请先写一点要续写的内容":"请先写一点文字，或选中要优化的内容");
    const trigger=mode==="continue"?control.extend:button;
    if (direct) {
      picker.close();
      if (pendingClick) pendingClick.panelOnly=true;
    }
    const previous=linked(s,assist) ? assist : null;
    const job=assist={task,group:recent,abort:new AbortController(),busy:true,hint:"",previous,
      rows:previous?.rows||[]};
    const serial=++sequence;
    const current=()=>{
      const now=inspect();
      return linked(now,job) && (!direct || canEdit(now));
    };
    changed();
    try {
      const raw=await sampler.generate(s,null,job.abort.signal,current,note,
        {mode,prompt:prompts.prompt(task)});
      if (!current()) return;
      const rows=prompts.parse(task,raw);
      if (rows.length) {
        note(mode==="continue"?"continuation_ready":"polish_ready");
      }
      if (direct) {
        if (!rows.length && mode==="continue") return announce("没有合适的续写，已保留原文");
        if (!rows.length) return announce(task.changedFacts ?
          "优化结果改动了数字或引用，已保留原文" : "没有可用的新版本，已保留原文");
        // Both toolbar actions commit one validated transaction. The panel
        // keeps its separate preview-and-select flow.
        const item={...rows[0],direct:true,trigger};
        const now=inspect();
        if (!linked(now,job) || !canEdit(now)) return;
        applyEdit(now,item);
        return;
      }
      if (rows.length) {
        job.rows=rows.map((v,i)=>({...v,edit:true,responseId:"edit-"+serial+"-"+i}));
      } else {
        job.hint=mode==="continue"?"没有合适的新内容，原文已保留":"没有不同的改写，原文已保留";
        if (typeof raw==="string" && raw.trim()) {
          job.raw=raw;
          job.hint="以下为模型原文，未改动草稿";
        }
      }
      if (task.changedFacts) job.hint="已略过改动数字或变量的版本，可重新优化";
    } catch (e) {
      if (current()) {
        job.hint=failureNote(e).replace("可点「重试」再试一次","请再次点选操作").replace("可点「重试」","可重试");
        if (direct) announce(job.hint.replace("本次预测","本次"+action).replace(/请再次点选操作|可重试/,"可再点「"+action+"」"));
        note("draft_request_failed");
      }
    } finally {
      if (assist===job) {
        job.busy=false;job.previous=null;
        if (direct) assist=previous;
        changed();
      }
    }
  }
  function applyEdit(s,item) {
    let ok=false;
    try { ok=draft.insert(s,item,item.changes); } catch { /* Keep the previous draft. */ }
    if (!ok) {
      return announce("未能应用，检查草稿后可重新生成");
    }
    note("draft_applied");
    discardAssist();
    if (pendingClick) pendingClick.panelOnly=true;
    changed();
  }

  function insertChoice(control,item) {
    const view=inspectChoices(control);
    if (!view) return;
    const {s,items,previous}=view;
    if (item.edit) {
      if (!linked(s,assist) || !assist.rows.includes(item)) return;
      return applyEdit(s,item);
    }
    const choice=items.find(v=>v.responseId===item.responseId && v.text===item.text);
    if (!history.eligible(s.target,choice)) return;
    if (s.controller.view.composing) return announce("请先完成正在输入的字，再点选建议");
    try {
      if (!draft.insert(s,choice)) return announce("未能填入，原草稿已保留");
    } catch { return announce("请重新打开预测面板，检查草稿后再试"); }
    discardAssist();
    if (pendingClick) pendingClick.panelOnly=true;
    if (!matches(recent,s)) return;
    recent.selected=choice.responseId;
    if (history.eligible(s.target,choice)) remember(s.target,s.token,choice,previous,true);
    note("draft_inserted");
    changed();
  }

  function choose(control,step) {
    picker.close();
    void moveChoice(control,step).catch(()=>announce("暂时无法切换，已保留当前建议"));
  }
  async function moveChoice(control,step) {
    const view=inspectChoices(control);
    if (!view || view.busy || view.s.controller.view.composing) return;
    const {s,index,items,previous}=view;
    const choice=items[index+step];
    if (!history.eligible(s.target,choice)) return;
    const native=getQuery(s)?.query;
    if (view.waiting || !s.inline || !s.visible || !inlineText(choice) ||
        !native?.getObserversCount() || native.state.data?.responseId!==previous?.responseId ||
        paintedPrediction(s)?.responseId!==previous?.responseId) {
      recent.selected=choice.responseId;
      if (history.eligible(s.target,choice)) remember(s.target,s.token,choice,previous,true);
      changed();picker.show(control);return;
    }
    const abort=new AbortController();
    pendingClick={abort,state:s,local:true};
    changed();
    try {
      if (!await swap(s,native.state.data,choice,abort.signal,true) && !abort.signal.aborted && checkCurrent(s)) {
        announce("切换未成功，已保留当前建议");
      }
    } finally {
      if (pendingClick?.abort===abort) pendingClick=null;
      changed();
    }
  }

  function createPager() {
    removePager();
    const root=doc.createElement("span"), count=doc.createElement("button"), number=doc.createElement("span");
    const control={root,count,number};
    root.setAttribute("data-codex-plus-ext",marker);
    root.setAttribute("data-local-prediction-history","");
    root.setAttribute("role","group");
    root.setAttribute("aria-label","本轮预测，切换不消耗额度");
    number.setAttribute("aria-live","polite");
    number.setAttribute("aria-atomic","true");
    count.appendChild(number);
    picker.bind(control);
    const hold=e=>e.preventDefault();
    root.addEventListener("pointerdown",hold);
    root.addEventListener("mousedown",hold);
    const extend=control.extend=doc.createElement("button");
    extend.type="button";
    extend.setAttribute("data-local-continue","");
    extend.addEventListener("click",event=>{
      event.preventDefault();event.stopPropagation();
      if (event.detail>1 || control!==pager || !extend.isConnected ||
          extend.getAttribute("aria-disabled")!=="false") return;
      const view=inspectPanel(control);
      if (!view?.hasText) return;
      if (extend.getAttribute("aria-busy")==="true") {
        if (view.assistBusy==="continue") {cancelAssist();picker.close();}
        return;
      }
      if (!canEdit(view.s) || view.assistBusy || assist?.busy) return;
      void assistDraft(control,"continue",true).catch(()=>announce("未能续写，已保留原文"));
    });
    function arrow(step,name) {
      const b=doc.createElement("button");
      b.type="button";
      b.dataset.localHistoryStep=String(step);
      b.title=name+"预测，切换不消耗额度";
      b.setAttribute("aria-label",b.title);
      const ns="http://www.w3.org/2000/svg";
      const svg=doc.createElementNS(ns,"svg"),p=doc.createElementNS(ns,"path");
      svg.setAttribute("viewBox","0 0 20 20");
      svg.setAttribute("aria-hidden","true");
      p.setAttribute("fill","none");p.setAttribute("stroke","currentColor");
      p.setAttribute("stroke-width","1.7");p.setAttribute("stroke-linecap","round");
      p.setAttribute("stroke-linejoin","round");
      p.setAttribute("d",step<0?"M12 5l-5 5 5 5":"M8 5l5 5-5 5");
      svg.appendChild(p);b.appendChild(svg);
      b.addEventListener("click",event=>{
        event.preventDefault();event.stopPropagation();
        if (b.getAttribute("aria-disabled")!=="false") return;
        choose(control,step);
      });
      return b;
    }
    control.prev=arrow(-1,"上一条");
    control.next=arrow(1,"下一条");
    root.append(control.prev,count,control.next);
    button.after(root);
    pager=control;
  }

  function showHistory(s,group,busy,narrow,editing) {
    if (!group) {removePager();return;}
    const total=group.items.length, current=selected(group), index=group.items.indexOf(current);
    if (!pager?.root.isConnected || button.nextElementSibling!==pager.root || pager.group!==group) createPager();
    pager.group=group;
    pager.current=current?.responseId;
    const extending=!!assist?.busy && assist.task.mode==="continue";
    const locked=!extending && (!!assist?.busy || !canEdit(s));
    const state=[index,total,busy,narrow,s.blocked,editing,extending,locked].join("|");
    if (pager.state!==state) {
      pager.state=state;
      pager.root.dataset.narrow=String(narrow);
      pager.root.dataset.single=String(total<2);
      const extend=pager.extend;
      if (editing) {
        if (extend.parentNode!==pager.root) pager.root.prepend(extend);
        extend.textContent=extending?"取消":"续写";
        extend.title=extending?"取消续写，保留原文":"一键在光标处续写，不会发送，可按 Ctrl+Z 撤销";
        extend.setAttribute("aria-label",extending?"取消续写":"续写");
        extend.setAttribute("aria-disabled",String(locked));
        extend.setAttribute("aria-busy",String(extending));
      } else extend.remove();
      pager.root.setAttribute("aria-label",s.home?"草稿操作":editing?"续写与本轮建议":"本轮预测，切换不消耗额度");
      pager.number.textContent=total ? (index+1)+"/"+total : editing?"更多":"预测";
      pager.count.title=s.home?"预览续写候选和两版改写":editing?"预览续写候选、两版改写或查看本轮建议":"查看最近的预测，点一条直接插入草稿，不会自动发送";
      pager.count.setAttribute("aria-label",editing ? pager.count.title : total ? "打开预测，当前第 "+(index+1)+" 条，共 "+total+" 条" : "打开预测面板");
      pager.count.setAttribute("aria-disabled","false");
      pager.prev.setAttribute("aria-disabled",String(busy || index<=0));
      pager.next.setAttribute("aria-disabled",String(busy || index>=total-1));
    }
    picker.sync(pager);
  }

  function removeButton() {
    removePager();
    button?.remove();button=anchor=label=null;
  }

  function createButton(add) {
    removeButton();
    anchor=add;
    button=doc.createElement("button");
    button.type="button";
    button.setAttribute("data-codex-plus-ext",marker);
    button.setAttribute("data-local-prediction","idle");
    const svg=makeRefreshMark(doc);
    label=doc.createElement("span");
    button.appendChild(svg);button.appendChild(label);
    const hold=e=>e.preventDefault();
    button.addEventListener("pointerdown",hold);
    button.addEventListener("mousedown",hold);
    button.addEventListener("click",e=>{
      e.preventDefault();e.stopPropagation();
      const b=e.currentTarget;
      if (e.detail>1 || b!==button || !b.isConnected || !alive() || !options.manual ||
          b.getAttribute("aria-disabled")!=="false") return;
      const s=inspect(), editing=hasWords(s);
      // Never send a draft because a stale prediction control was clicked.
      if (!s || s.add!==anchor || (b.dataset.edit==="true")!==editing) { changed();return; }
      const action=b.dataset.localPrediction;
      if (editing) {
        if (action==="polishing") {
          if (assist?.busy && assist.task.mode==="polish") cancelAssist();
          return;
        }
        if (action!=="polish" || assist?.busy || !canEdit(s) || !matches(recent,s)) return;
        void assistDraft(pager,"polish",true).catch(()=>announce("未能优化，原文已保留"));
        return;
      }
      void manualClick(action).catch(()=>announce("预测未就绪，请稍后再试"));
    });
    add.after(button);
    note("button_ready");
  }

  function scan() {
    if (!alive()) return;
    const s=inspect();
    clearPriorPreview(s);
    if (assist && !linked(s,assist)) discardAssist();
    if (!s?.target || !matches(recent,s)) {
      // This also handles a new in-progress turn, before it has any answer.
      // Never wait for a new suggestion to reset the picker or counter.
      const old=recent;
      if (old) {
        removePager();
        if (options.cache && s?.target && old.target.threadId===s.id &&
            old.target.latestTurnId!==s.target.latestTurnId && sameIdentity(old.token,s.token)) {
          const revision=version;
          writes=writes.then(async()=>{
            if (revision!==version || !alive() || !options.cache) return;
            const row=await storage(old.target,old.token);
            if (!row) return;
            await history.retire(row, () => alive() && options.cache && revision === version);
          }).catch(warnCache);
        }
      }
      draft.forget();
      recent=null;
    }
    if (!s?.target || !fresh(s.target,active?.target)) {
      manualFailed=null;
      lastSaved=null;
    }
    if (pendingClick?.local && !checkCurrent(pendingClick.state)) pendingClick.abort.abort();
    // A plain prediction contains no draft. A submitted request can finish
    // off-screen if its source is still the same account and completed turn.
    // Never let an old request hold a different conversation's button busy.
    for (const [id,job] of manualJobs) {
      const here=s?.id===id && fresh(s.target,job.state.target) && sameIdentity(s.token,job.state.token);
      if ((s?.token && !sameIdentity(s.token,job.state.token)) ||
          (s?.target && s.id===id && !fresh(s.target,job.state.target)) ||
          (!here && (!options.cache || !job.sent))) job.abort.abort();
      if (!here && pendingClick===job) { job.panelOnly=true;job.detached=true;pendingClick=null; }
    }
    if (s?.token && !pendingClick) {
      const job=manualJobs.get(s.id);
      if (job && !job.abort.signal.aborted && sameIdentity(s.token,job.state.token) &&
          fresh(s.target,job.state.target)) pendingClick=job;
    }
    active=s;
    if (!s || !options.manual) { removeButton();return; }
    if (!button || anchor!==s.add) createButton(s.add);
    else repairPresentation(false);
    if (!s.home && s.token && (!routeNotice || routeNotice==="loading" || routeNotice==="not_ready")) {
      const next=sampler.readiness(s);
      if (next!==routeNotice) note("refresh_route_"+next);
      routeNotice=next;
    }
    const query=s.token && getQuery(s);
    const group=groupFor(s);
    if (group && !pendingClick) {
      const item=[s.adopted,s.visible && paintedPrediction(s),query?.query.state.data]
        .find(v=>history.eligible(s.target,v));
      if (item && group.observed!==item.responseId && !(item===s.adopted && group.loading)) {
        const first=!group.observed;
        group.observed=item.responseId;
        // The native accepted item can be much older than the panel choice.
        // It is a fallback after upgrade, never a reason to evict a fresh row.
        if (!(first && group.restored && s.adopted===item)) {
          track(s,item,!first || s.visible);
          if (s.adopted===item) remember(s.target,s.token,item);
        }
      }
    }
    const job=!s.home && s.target && env.pending(s.target);
    const busy=!!pendingClick || !!assist?.busy;
    const waiting=!!job || query?.query.state.fetchStatus==="fetching";
    let mode="idle", text="预测", title="手动生成一次预测，可能占用模型额度";
    const editing=hasWords(s);
    const optimizing=!!(editing && assist?.busy && assist.task.mode==="polish");
    const cancellable=!!pendingClick?.started && !pendingClick.local && !s.blocked;
    const disabled=editing ? !optimizing && (!group || !canEdit(s) || !!assist?.busy) : !!s.blocked || (busy && !cancellable);
    if (editing) {
      mode=optimizing?"polishing":"polish";
      text=optimizing?"优化中":"优化";
      const scope=s.controller.view.state.selection?.empty?"草稿":"选区";
      title=optimizing?"正在优化，点此取消并保留原文":disabled?
        (s.blocked && !s.working?s.blocked:"请先完成当前编辑"):
        "一键优化"+scope+"并填回，不会发送，可按 Ctrl+Z 撤销";
    }
    else if (s.blocked) {mode="blocked";title=s.blocked;}
    else if (!busy && job?.retryNumber) {
      mode=job.waiting?"waiting":"retrying";
      text=job.waiting?"稍后重试":"重试中";
      title="自动预测正在重试，点此立即单独生成，可能占用模型额度";
    }
    else if (busy) {
      mode=cancellable?"cancel":"pending";
      text=pendingClick?.local?"刷新":pendingClick?.refreshing?"刷新中":"预测中";
      title=pendingClick?.local?"正在切换本轮建议":pendingClick?.refreshing?"点击取消刷新，保留原建议":"点击取消本次预测";
    }
    else if (waiting) {mode="automatic";text="立即生成";title="自动预测中，点此改为手动生成，可能占用模型额度";}
    else if (!s.accepted && !s.hasDraft && !s.visible && history.eligible(s.target,query?.query.state.data) &&
        inlineText(query.query.state.data) &&
        (s.ignored || s.inline)) {mode="restore";text="恢复";title="恢复本轮未采纳的建议";}
    else if (s.visible || group?.items.length) {mode="shown";text="刷新";title="重新生成一次预测，失败保留原建议，可能占用模型额度";}
    else if (query?.query.state.status==="error" || fresh(s.target,manualFailed)) { mode="retry";text="重试";title="为本轮重新生成一次预测，可能占用模型额度"; }
    // Reserve the pager's width before choosing the existing icon-only mode.
    // Using the composer width avoids a layout loop as the native row flexes.
    const narrow=s.root.offsetWidth < (group?.items.length>1 ? 550 : 475)+(editing?36:0);
    const icon=!editing && !!group && !group.items.length;
    const spinning=editing ? optimizing : busy;
    const state=[mode,text,title,narrow,icon,disabled,spinning].join("|");
    if (button.dataset.stateKey!==state) {
      button.dataset.stateKey=state;
      button.dataset.localPrediction=mode;
      button.dataset.edit=String(editing);
      button.dataset.narrow=String(narrow);
      button.dataset.icon=String(icon);
      label.textContent=text;button.title=title;
      button.setAttribute("aria-label",editing ? title : "手动预测 · "+title);
      button.setAttribute("aria-disabled",String(disabled));
      button.setAttribute("aria-busy",String(spinning));
    }
    showHistory(s,group,busy,narrow,editing);
    if (!scopeNotice && s.token && !s.home) {
      scopeNotice=true;note("composer_bound");
      const background=snapshot(runtime,doc,s.target,true);
      if (background?.sameTurn && sameIdentity(s.token,background)) {
        note("background_ready");
        const route=sampler.readiness({id:s.id,scope:background.scope});
        note("background_route_"+route);
      } else note("background_unconfirmed");
      note(sampler.isolated()?"isolated_ready":"sample_compatibility");
      note(typeof env.preferManual==="function" && typeof prompts.parse==="function" ?
        "draft_actions_ready" : "draft_actions_partial");
      const v=s.controller?.view;
      note(typeof v?.dispatch==="function" && typeof v?.state?.doc?.textBetween==="function" &&
        typeof runtime.c.f6KK?.exports?.U?.create==="function" && typeof runtime.c.olON?.exports?._==="function" ?
        "draft_ready" : "draft_unavailable");
    }
  }

  function changed() {
    if (disposed || uiFrame) return;
    uiFrame=win.requestAnimationFrame(flush);
    // Chromium can suspend animation frames when another desktop window is on
    // top. A single delayed pass keeps this toolbar ready without focusing it.
    fallbackTimer=win.setTimeout(flush,180);
  }
  function flush() {
    if (uiFrame) win.cancelAnimationFrame(uiFrame);
    if (fallbackTimer) win.clearTimeout(fallbackTimer);
    uiFrame=0;fallbackTimer=0;
    if (disposed) return;
    try {
      scan();
      if (!button) repairPresentation(false);
    } catch { removeButton(); if (!scopeNotice) {scopeNotice=true;note("scan_error");} }
    watchPresentation();
  }
  function apply(next) {
    if (disposed) return;
    if (options.cache!==next.cache) { version++;lastSaved=null;recent=null;stores.clear(); }
    if (!next.manual) {
      for (const job of manualJobs.values()) job.abort.abort();
      pendingClick?.abort.abort();discardAssist();recent=null;draft.forget();removeButton();
    }
    options=next;flush();
  }
  async function readSwitches(initial = false) {
    const ticket=++settingsRead;
    try {
      const s=await services.preferences();
      if (ticket!==settingsRead || disposed) return;
      apply({manual:s?.manual===true,cache:s?.cache===true});
      note("options_"+(options.manual?"manual":"off")+(options.cache?"_cache":""));
      if (options.cache) {
        try {
          if (!win.crypto?.subtle || !win.indexedDB) warnCache();
        } catch { warnCache(); }
      }
    } catch {
      if (ticket===settingsRead && !disposed) {
        apply({manual:false,cache:false});note("settings_error");
        if (initial === true) services.defer(() => {
          if (alive() && ticket === settingsRead) void readSwitches();
        }, 1200);
      }
    }
  }
  services.observe(changed, readSwitches, key => {
    settingsRead++;
    const off = {manual:false, cache:false};
    apply(key ? {...options, [key]:false} : off);
  });
  // A new draft can have an editor before a model or a turn is available.
  // Local IME handling requires only the focused editor, never a prediction.
  function inputView() {
    if (active?.controller?.view?.dom===doc.activeElement) return active.controller.view;
    const root=doc.activeElement?.closest?.("[data-codex-composer-root]");
    if (!root) return null;
    const target=env.composerSurface(doc);
    if (target?.root!==root) return null;
    return env.activeComposer(doc,target.id,target.home ? root : null)?.controller?.view;
  }
  preserveComposerSelection(doc,services.listen,inputView,runtime.c.olON?.exports);
  for (const name of ["beforeinput","compositionstart","paste","drop"]) services.listen(doc,name,event=>{
    if (pendingClick?.state.editor?.contains(event.target)) {
      if (pendingClick.local) pendingClick.abort.abort();
      else pendingClick.panelOnly=true;
    }
    if (active?.editor?.contains(event.target)) draft.forget();
    if (assist?.task.editor?.contains(event.target)) discardAssist();
  },true);
  for (const name of ["beforeinput","input","compositionstart","compositionend","keyup","paste","drop","visibilitychange"]) services.listen(doc,name,changed,true);
  services.listen(win,"resize",changed);
  services.listen(doc,"selectionchange",()=>{ if (assist || hasWords(active)) changed(); });
  watchPresentation();
  void readSwitches(true);
  // A first paint may race the settings bridge or precede the editor.
  // Inspect once after startup, then rely on host scans and local DOM events.
  services.defer(() => {
    if (!alive()) return;
    repairPresentation(true);
    if (!options.manual) return;
    const expected = surface();
    if (!expected) return;
    if (expected.add !== anchor || !button?.offsetWidth ||
        (active?.token && !pager?.count.offsetWidth)) changed();
    else note("startup_controls_checked");
  }, 1200);
  changed();
  return { remember:onPrediction, nativeStatus, recoverPrediction, restore, canRestore: () => options.cache, changed, dispose() {
    for (const job of manualJobs.values()) job.abort.abort();
    manualJobs.clear();
    observer?.disconnect();
    disposed=true;version++;pendingClick?.abort.abort();discardAssist();stores.clear();lastSaved=null;recent=null;draft.forget();
    if (uiFrame) win.cancelAnimationFrame(uiFrame);
    if (fallbackTimer) win.clearTimeout(fallbackTimer);
    removeButton();style.remove();
  }};
}
