// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
// The desktop application may load this file twice. The same instance serves
// preloading and interactive mode, and powers both inline and panel requests.
(() => {
  "use strict";
  const slot = "cumberbatch";
  const cooldown = [1200, 4000];
  const maxRemembered = 128;

  function timeoutOnly(error) {
    if (!error || error.name === "AbortError" || error.name === "CancelledError") return false;
    // The installed app's native 30s sample deadline. Do not retry a user
    // cancellation, a missing config, a transport error or a successful null.
    return /(?:^|:\s*)(?:Timed out waiting for MCP response to thread\/sample|sample timed out)[.]?$/i.test(
      String(error.message ?? "").trim()
    );
  }

  const composerLookup = (() => {
    const rootSelector = "[data-codex-composer-root]";
    const threadSelector = rootSelector + '[data-composer-placement="thread"]';
    const homeSelector = rootSelector + '[data-composer-placement="home"]';
    const blocked = '[inert], [aria-hidden="true"], [data-codex-inactive-chat-pane], [data-app-shell-active-page="false"]';
    const readerByNode = new WeakMap();

    function findAll(parent, selector) {
      if (typeof parent.querySelectorAll === "function") return parent.querySelectorAll(selector);
      const only = parent.querySelector(selector);
      return only ? [only] : [];
    }

    function visible(element, visibleRoot = null) {
      if (element.isConnected === false || !(element.offsetWidth > 0)) return false;
      const barrier = element.closest?.(blocked);
      if (barrier && barrier !== visibleRoot) return false;
      if (!element.getClientRects) return visibleRoot !== null;
      return element.getClientRects().length > 0;
    }

    function belongsTo(element, root) {
      if (typeof element.closest === "function") return element.closest(rootSelector) === root;
      return true;
    }

    function uniqueControl(root, selector) {
      let selected = null;
      for (const element of findAll(root, selector)) {
        if (!visible(element, root) || !belongsTo(element, root)) continue;
        if (selected) return null;
        selected = element;
      }
      return selected;
    }

    // An explicit home root belongs to the caller's pending action. Never
    // substitute a different pane if the original one has gone away.
    function* candidates(doc, firstRoot, includeHome) {
      if (!doc) return;
      const selector = includeHome ? threadSelector + ", " + homeSelector : threadSelector;
      const roots = firstRoot == null ? findAll(doc, selector) : [firstRoot];
      for (const root of roots) {
        if (!visible(root) || (root.ownerDocument && root.ownerDocument !== doc)) continue;
        if (firstRoot && root.matches?.(homeSelector) === false) continue;
        const placement = root.dataset?.composerPlacement ?? root.getAttribute?.("data-composer-placement");
        if (placement != null && placement !== "thread" && !(includeHome && placement === "home")) continue;
        yield {root, placement};
      }
    }

    function identify({root, placement}, includeHome) {
      let marker = null;
      for (const element of findAll(root, "[data-above-composer-conversation-id]")) {
        if (!belongsTo(element, root)) continue;
        if (marker) return null;
        marker = element;
      }
      if (!marker) return includeHome && (placement == null || placement === "home") ? {root, home: true} : null;
      if (placement === "home") {
        return includeHome && !marker.dataset?.aboveComposerConversationId ? {root, home: true} : null;
      }
      const id = marker.dataset?.aboveComposerConversationId;
      return typeof id === "string" && id.trim() ? {root, id} : null;
    }

    // React owns these linked lists. Bound even non-cyclic, unexpectedly
    // long walks and never traverse siblings or alternate trees.
    function* walk(start, link, seen = new Set()) {
      let item = start;
      for (let left = 192; item && left && !seen.has(item); left--) {
        seen.add(item);
        yield item;
        item = item[link];
      }
    }

    function* attachments(element) {
      for (const key of Object.getOwnPropertyNames(element)) {
        if (key.startsWith("__reactFiber$")) yield [key, element[key]];
      }
    }

    function accepts(scope, target) {
      if (scope?.scope?.__scopeBrand !== "ComposerScope" || typeof scope.get !== "function") return false;
      const source = scope.value;
      return target.home
        ? source?.kind === "new" && source.entrypoint === "home" && (source.conversationId == null || source.conversationId === "")
        : source?.kind === "local" && source.conversationId === target.id;
    }

    function collect(state, fiber, target, editor) {
      const props = fiber.memoizedProps;
      if (props && typeof props === "object") {
        if (!state.settings && "surfacePlacement" in props && "activeCollaborationMode" in props) {
          state.settings = props;
        }
        if (!state.controller) {
          for (const controller of [props.composerController, props.editor]) {
            const view = controller?.view;
            if (view?.dom === editor && !view.isDestroyed) {
              state.controller = controller;
              break;
            }
          }
        }
      }
      if (!state.scope) {
        for (const hook of walk(fiber.memoizedState, "next")) {
          const tuple = hook.memoizedState;
          if (!tuple || typeof tuple !== "object") continue;
          const scope = tuple[0];
          if (accepts(scope, target)) {
            state.scope = scope;
            break;
          }
        }
      }
    }

    function active(doc, id, firstRoot) {
      let selected = null;
      const creating = firstRoot != null;
      for (const candidate of candidates(doc, firstRoot, creating)) {
        if (selected) return null;
        selected = candidate;
      }
      const target = selected && identify(selected, creating);
      if (!target || (creating ? !target.home : target.id !== id)) return null;
      const editor = uniqueControl(target.root, '.ProseMirror[contenteditable="true"]');
      if (!editor?.isConnected) return null;
      const hosts = new Set();
      for (let host = editor; host && host !== target.root; host = host.parentElement ?? host.parentNode) {
        if (hosts.size >= 96 || hosts.has(host) || host.matches?.(rootSelector)) return null;
        hosts.add(host);
      }
      hosts.add(target.root);

      // Merge evidence only within one React renderer. A repeated ancestor
      // reached via another host needs no second visit.
      const renderers = new Map();
      for (const host of hosts) {
        for (const [key, start] of attachments(host)) {
          let state = renderers.get(key);
          if (!state) {
            state = {seen: new Set(), scope: null, controller: null, settings: null};
            renderers.set(key, state);
          }
          for (const fiber of walk(start, "return", state.seen)) {
            const element = fiber.stateNode;
            if (element?.nodeType === 1 && element !== target.root) {
              const owner = element.closest?.(rootSelector);
              if (owner && owner !== target.root) break;
            }
            collect(state, fiber, target, editor);
          }
        }
      }
      for (const {scope, controller, settings} of renderers.values()) {
        if (scope && controller && (!target.home || settings)) return {scope, controller, editor, settings};
      }
      return null;
    }

    function viaMap(runtime, source) {
      const token = runtime?.c?.K9HU?.exports?.u;
      if (token?.__scopeBrand !== "AppScope" || token.id == null || typeof source?.get !== "function") return null;
      let node;
      try {
        // A Map created in the page's realm need not pass instanceof here.
        node = Map.prototype.get.call(source, token.id);
      } catch {
        return null;
      }
      if (node?.token !== token) return null;
      const previous = readerByNode.get(node);
      if (previous?.scope === token && typeof previous.get === "function") return previous;
      const factory = runtime.c.Tipu?.exports;
      if (typeof factory?.G !== "function") return null;
      const reader = factory.G(token, new Map([[token.id, node]]), node);
      if (reader?.scope !== token || typeof reader.get !== "function") return null;
      readerByNode.set(node, reader);
      return reader;
    }

    function readContext(runtime, value) {
      if (!value) return null;
      if (value.scope?.__scopeBrand === "AppScope" && typeof value.get === "function") return value;
      return viaMap(runtime, value) ?? viaMap(runtime, value.chain);
    }

    function app(runtime, doc) {
      const seen = new Set();
      for (const host of findAll(doc, rootSelector + ", main, aside")) {
        for (const [, start] of attachments(host)) {
          for (const fiber of walk(start, "return", seen)) {
            const direct = readContext(runtime, fiber.memoizedProps?.value);
            if (direct) return direct;
            for (const context of walk(fiber.dependencies?.firstContext, "next")) {
              const reader = readContext(runtime, context.memoizedValue);
              if (reader) return reader;
            }
          }
        }
      }
      return null;
    }

    function surface(doc) {
      let selected = null;
      for (const candidate of candidates(doc, null, true)) {
        const add = uniqueControl(candidate.root, '[data-composer-navigation-target="add-context"]');
        if (!add) continue;
        const target = identify(candidate, true);
        if (!target) continue;
        if (selected) return null;
        selected = {...target, add};
      }
      return selected;
    }

    return {active, app, surface};
  })();

  function activeComposer(doc, id, firstRoot = null) {
    try { return composerLookup.active(doc, id, firstRoot); } catch { return null; }
  }

  function appScope(runtime, doc) {
    try { return composerLookup.app(runtime, doc); } catch { return null; }
  }

  function composerSurface(doc) {
    try { return composerLookup.surface(doc); } catch { return null; }
  }

  function identity(runtime, scope) {
    try {
      const cache = runtime?.c;
      const session = cache?.ppbW?.exports;
      const auth = cache?.tIwb?.exports;
      const revisionAtom = cache?.oguo?.exports?.S;
      if (session?.S == null || session.a == null || auth?.chatGptAuthenticatedAccountId$ == null ||
          auth.o == null || revisionAtom == null || !scope?.get(session.S)) return null;
      const account = scope.get(auth.chatGptAuthenticatedAccountId$);
      const user = scope.get(auth.o);
      if (account == null || user == null) return null;
      return { account, user, revision: scope.get(revisionAtom) };
    } catch {
      return null;
    }
  }

  function lastTurn(runtime, scope, target) {
    try {
      const turns = runtime?.c?.tLJG?.exports;
      if (turns?.q == null || turns.A == null || !target?.threadId ||
          (target.hostId != null && target.hostId !== 'local')) return null;
      const keys = scope?.get(turns.q, { hostId: 'local', threadId: target.threadId });
      if (!Array.isArray(keys) || !keys.length) return null;
      const key = keys[keys.length - 1];
      return key == null ? null : scope.get(turns.A, key) ?? null;
    } catch {
      return null;
    }
  }

  function firstDraft(runtime, doc, root) {
    try {
      if (!root || root.dataset?.modelPickerPending === 'true') return null;
      const binding = activeComposer(doc, null, root);
      if (!binding?.editor || !binding.scope) return null;
      const { scope, editor, controller, settings } = binding;
      const text = controller?.view?.state?.doc?.textContent;
      if (typeof text !== 'string' || !text.trim()) return null;
      const value = scope.value;
      const mode = settings?.activeCollaborationMode;
      const model = mode?.settings?.model;
      if (!value || settings?.surfacePlacement?.kind !== 'home' || mode?.mode !== 'default' ||
          typeof model !== 'string' || !model.trim() ||
          settings.modeControls?.isPlanMode || settings.modeControls?.isLoading ||
          settings.disabled || settings.isNativeWork || settings.modelChangePending ||
          settings.isThreadHistoryLoading || value.cloudThreadPrototype || value.persistentWorkspace ||
          settings.selectedProject?.type === 'remote') return null;
      const selected = settings.selectedProject;
      for (const source of [value, settings, selected, mode.settings, settings.settings]) {
        if (source == null) continue;
        if ((source.hostId != null && source.hostId !== '' && source.hostId !== 'local') ||
            (source.modelProvider != null && source.modelProvider !== '' && source.modelProvider !== 'openai')) return null;
      }
      const id = identity(runtime, scope);
      if (!id) return null;
      const project = [selected?.id, selected?.path, selected?.cwd, value.projectId].find(
        item => item != null && (typeof item !== 'string' || item.trim() !== '')
      ) ?? null;
      const draftKey = value.homeDraftKey == null || value.homeDraftKey === ''
        ? value.focusComposerNonce ?? null : value.homeDraftKey;
      const token = { ...id, scope, editor, home: true, model, project, draftKey };
      return {
        scope, editor, controller, token, home: true, hasDraft: true,
        target: { hostId: 'local' }, inline: false, blocked: ''
      };
    } catch {
      return null;
    }
  }

  function snapshot(runtime, doc, target, appOnly = false) {
    try {
      if (!target?.threadId || !target.latestTurnId ||
          (target.hostId != null && target.hostId !== 'local')) return null;
      const binding = appOnly ? null : activeComposer(doc, target.threadId);
      const scope = binding ? binding.scope : appScope(runtime, doc);
      const id = identity(runtime, scope);
      if (!id) return null;
      if (binding) {
        const { editor, controller } = binding;
        if (!editor) return null;
        const current = scope.get(runtime.c.ppbW.exports.a);
        const view = controller?.view;
        const ready = current?.hostId === 'local' && current.threadId === target.threadId &&
          current.latestTurnId === target.latestTurnId && view?.isDestroyed === false &&
          view.editable === true && view.composing === false && view.state?.doc?.content?.size === 2 &&
          editor.getAttribute('aria-expanded') !== 'true' && !editor.querySelector('[data-cumberbatch]');
        return { scope, editor, ...id, ready };
      }
      const turns = runtime?.c?.tLJG?.exports;
      if (turns?.q == null || turns.A == null) return null;
      const turn = lastTurn(runtime, scope, target);
      const sameTurn = turn?.turnId === target.latestTurnId;
      const ready = sameTurn && turn.status === 'completed' && !turn.automationKind;
      return { scope, ...id, sameTurn, ready };
    } catch {
      return null;
    }
  }

  function sameSession(a, b) {
    try {
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || !a.scope || !b.scope ||
          a.account == null || a.user == null || !('revision' in a) || !('revision' in b) ||
          a.account !== b.account || a.user !== b.user || a.revision !== b.revision) return false;
      if (a.home || b.home) {
        return a.home === true && b.home === true && !!a.editor && a.editor === b.editor &&
          a.scope === b.scope && typeof a.model === 'string' && !!a.model.trim() && a.model === b.model &&
          'project' in a && 'project' in b && a.project === b.project &&
          'draftKey' in a && 'draftKey' in b && a.draftKey === b.draftKey;
      }
      if (a.scope === b.scope && a.editor === b.editor) return true;
      if (a.editor == null) return !!b.editor;
      return a.editor.isConnected === false && b.editor?.isConnected === true && b.ready === true;
    } catch {
      return false;
    }
  }

  function install(runtime, doc, note) {
    const module = runtime.c.J3me?.exports;
    const host = module?.appServices;
    const property = host && Object.getOwnPropertyDescriptor(host, slot);
    const original = property?.value;
    if (!original || (!property.configurable && !property.writable) ||
        typeof original.requestUserMessagePrediction !== "function" ||
        typeof original.isEnabledByRemoteConfig !== "function") return null;

    const jobs = new Map();
    const retried = new Map();
    let ui = null;
    let stopped = false;
    const workKey = t => t.threadId + "/" + t.latestTurnId;
    const own = () => !stopped && module.appServices === host && host[slot] === wrapped;
    const reason = job => {
      if (job.stale || !own() || job.leases.size === 0) return "cancelled";
      const now = snapshot(runtime, doc, job.target);
      if (!job.initial || !now) return "unavailable";
      if (!sameSession(job.initial, now)) return "changed";
      if (!now.ready) return "not_ready";
      return "";
    };

    // The original native request also serves non-empty editors. Only a
    // confirmed change of source invalidates it. Missing background metadata
    // cannot authorize a retry, but must not suppress an ordinary native reply.
    function sameSource({initial,target}) {
      try {
        const ui=activeComposer(doc,target.threadId);
        const scope=ui?.scope ?? appScope(runtime,doc) ?? initial?.scope;
        if (!scope) return true;
        if (initial) {
          const now=identity(runtime,scope);
          if (!now || now.account!==initial.account || now.user!==initial.user || now.revision!==initial.revision)
            return false;
        }
        const active=ui && scope.get(runtime.c.ppbW.exports.a);
        if (active?.threadId===target.threadId && active.latestTurnId && active.latestTurnId!==target.latestTurnId)
          return false;
        const last=lastTurn(runtime,scope,target);
        return !last?.turnId || last.turnId===target.latestTurnId;
      } catch { return true; }
    }

    function fromTarget(reply,target) {
      return reply.sourceTurnId===target.latestTurnId &&
        (reply.sourceThreadId==null || reply.sourceThreadId===target.threadId) &&
        (reply.hostKind==null || reply.hostKind==="local");
    }

    function invalidate(job) {
      job.stale = true;
      job.cancelWait?.();
      if (job.retrying) release(job);
    }

    function invalidateInput(event) {
      const parent = event.target?.closest?.("[data-codex-composer-root]");
      const thread = parent?.querySelector("[data-above-composer-conversation-id]")?.dataset.aboveComposerConversationId;
      for (const job of jobs.values()) {
        if (job.initial?.editor?.contains(event.target) ||
            (thread && job.target.threadId === thread)) invalidate(job);
      }
    }

    function release(job) {
      const call = job.call;
      job.call = null;
      try { call?.[Symbol.dispose]?.(); } catch { /* the renderer closed */ }
    }

    // Only the automatic prediction for this identity and turn may give
    // way to a deliberate refresh. Settle its readers even if the transport
    // ignores disposal. No turn, composer or other conversation is cancelled.
    function preferManual(target,identity) {
      const job=jobs.get(workKey(target));
      if (!job || job.finished || job.replaced || !sameSession(job.initial,identity)) return false;
      job.replaced=true;
      invalidate(job);
      release(job);
      job.stop?.();
      if (jobs.get(job.key)===job) jobs.delete(job.key);
      note("manual_priority");
      ui?.changed();
      return true;
    }

    async function run(job) {
      try {
        if (job.restore) {
          const restored = await ui.restore(job.target, job.initial).catch(() => null);
          if (!own() || job.stale || !job.leases.size || reason(job)) return null;
          if (restored && restored.sourceTurnId === job.target.latestTurnId)
            return restored.panelOnly===true || !fromTarget(restored,job.target) || !sameSource(job) ? null : restored;
          job.call = original.requestUserMessagePrediction(job.target, ...job.leases.values().next().value.args);
        }
        for (;;) {
          let reply;
          try {
            reply = await Promise.race([job.call,job.stopped]);
          } catch (error) {
            if (job.replaced) return null;
            if (!timeoutOnly(error)) throw error;
            note(job.retrying ? "retry_timeout" : "timeout");
            const guard = reason(job);
            if (guard) {
              note("skip_" + guard);
              throw error;
            }
            const prior = retried.get(job.key);
            const used = prior && prior.account === job.initial.account && prior.user === job.initial.user &&
              prior.revision === job.initial.revision ? prior.count : 0;
            // One retry for a background thread. A second deadline may be
            // retried only for a still-mounted, empty, current composer.
            if (used >= (job.initial.editor ? 2 : 1)) {
              note("retry_exhausted");
              ui?.nativeStatus?.(job.target,job.initial,"自动预测超时，可点「立即生成」");
              throw error;
            }
            release(job);
            job.retryNumber = used + 1;
            job.waiting = true;
            ui?.changed();
            await new Promise(resolve => {
              const timer = setTimeout(resolve, cooldown[used]);
              job.cancelWait = () => { clearTimeout(timer); resolve(); };
            });
            job.cancelWait = null;
            job.waiting = false;
            ui?.changed();
            const after = reason(job);
            if (job.replaced) return null;
            if (after || retried.get(job.key) !== prior) {
              note("skip_" + (after || "overlap"));
              throw error;
            }
            if (!prior && retried.size >= maxRemembered) retried.delete(retried.keys().next().value);
            const {account, user, revision} = job.initial;
            retried.set(job.key, { account, user, revision, count: used + 1 });
            note(used ? "retry_last" : "retry");
            const args = job.leases.values().next().value.args;
            job.retrying = true;
            job.call = ui?.recoverPrediction?.(job.target,job.initial) ??
              original.requestUserMessagePrediction(job.target, ...args);
            continue;
          }
          if (!own() || job.replaced || jobs.get(job.key)!==job || (job.retrying && reason(job))) return null;
          if (reply && (!fromTarget(reply,job.target) || !sameSource(job))) return null;
          note((job.retrying ? "retry" : job.kind) + (reply?.text ? "_result" : "_empty"));
          if (!reply?.text && !job.stale) ui?.nativeStatus?.(job.target,job.initial,"本次没有建议，可点「立即生成」");
          if (reply?.text && job.initial) {
            try { ui?.remember(job.target, job.initial, reply); } catch { /* cache is optional */ }
          }
          return reply;
        }
      } finally {
        if (jobs.get(job.key) === job) jobs.delete(job.key);
        job.finished = true;
        if (!job.leases.size) release(job);
        ui?.changed();
      }
    }

    // The native requester calls Symbol.dispose on both completion and abort.
    // Two consumers (live and visible composer) may share a single request.
    function lease(job, args) {
      const consumer = { args };
      job.leases.add(consumer);
      const result = job.result.then(value => job.leases.has(consumer) ? value : null);
      Object.defineProperty(result, Symbol.dispose, { value() {
        if (!job.leases.delete(consumer) || job.leases.size) return;
        if (!job.finished) {
          invalidate(job);
          if (jobs.get(job.key) === job) jobs.delete(job.key);
        }
        release(job);
      }});
      return result;
    }

    function request(target, ...args) {
      if (!own() || target?.hostId !== "local" || !target.threadId || !target.latestTurnId ||
          (target.generationTrigger !== "catch_up" && target.generationTrigger !== "live")) {
        return original.requestUserMessagePrediction(target, ...args);
      }
      const id = workKey(target);
      const initial = snapshot(runtime, doc, target);
      if (initial?.ready && !initial.editor) note("background_verified");
      const running = jobs.get(id);
      if (running && !running.stale && sameSession(running.initial, initial)) {
        if (!running.initial.editor && initial.editor) running.initial = initial;
        return lease(running, args);
      }
      if (running && running.initial && initial) {
        running.replaced = true;
        invalidate(running);
      }
      for (const job of jobs.values()) {
        if (job.target.threadId === target.threadId && job.key !== id) {
          job.replaced=true;
          invalidate(job);
        }
      }
      // Request a fresh native prediction when an existing local chat is opened.
      // The host still controls eligibility, sampling, moderation and caching.
      // Never fabricate a turn, override remote config or retry a skipped result.
      const refresh = target.generationTrigger === "catch_up";
      const fresh = refresh ? { ...target, generationTrigger: "live" } : target;
      const restore = refresh && initial?.ready && initial.editor && ui?.canRestore();
      const call = restore ? null : original.requestUserMessagePrediction(fresh, ...args);
      if (refresh) note("fresh");
      const job = { key: id, kind: refresh ? "fresh" : "live", started:Date.now(),
        target: fresh, initial, call, restore, leases: new Set() };
      job.stopped=new Promise(resolve=>{job.stop=()=>resolve(null)});
      jobs.set(id, job);
      job.result = run(job);
      const result = lease(job, args);
      ui?.changed();
      return result;
    }

    const wrapped = new Proxy(original, { get(object, name) {
      return name === "requestUserMessagePrediction" ? request : Reflect.get(object, name, object);
    }});
    if (!Reflect.defineProperty(host, slot, { ...property, value: wrapped })) return null;
    const events = ["beforeinput", "compositionstart", "paste", "drop"];
    const onInput = e => invalidateInput(e);
    events.forEach(name => doc.addEventListener(name, onInput, true));
    const uninstall = () => {
      if (stopped) return;
      stopped = true;
      ui?.dispose();
      ui = null;
      events.forEach(name => doc.removeEventListener(name, onInput, true));
      jobs.forEach(invalidate);
      jobs.clear();
      retried.clear();
      if (host[slot] === wrapped) Reflect.defineProperty(host, slot, property);
    };
    uninstall.bindUI = start => {
      if (stopped || ui) return;
      ui = start({
        runtime, doc, original, activeComposer, composerSurface, firstDraft, snapshot, sameSession,
        identity, lastTurn, timeoutOnly, note, own,
        pending: target => jobs.get(workKey(target)), preferManual,
      });
    };
    return uninstall;
  }

  // Host lifecycle boundary
  ;(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' ||
        window.top !== window) return;
    const page = window.location;
    if (page?.protocol !== 'app:' || (page.hostname ?? page.host) !== '-' ||
        ('host' in page && page.host !== '-') || page.port) return;

    const key = Symbol.for('composer-prediction-assistant.v2');
    // A store update can change the bundle hash without changing the loader.
    // Only reuse the host page's single matching module, never a guessed URL.
    const entryPattern = /^app:\/\/-\/assets\/348410\.[0-9a-f]{10}\.js$/;
    const delays = [50, 120, 250, 500, 1000, 2000, 4000, 6000, 8000];
    // The bridge can exist before the host has entered our renderer scope.
    // The preload is a separate execution of this file without the UI bundle.
    // Registering there would create an anonymous instance without cleanup.
    const ui = typeof mountLocalPredictionUI === 'function' ? mountLocalPredictionUI : null;
    const preload = !ui && (typeof codexPlusPreload !== 'undefined' ||
      typeof window.codexPlusPreload !== 'undefined');
    const api = preload ? null : (typeof codexPlus !== 'undefined' ? codexPlus : window.codexPlus);
    if (!preload && typeof api?.extension !== 'function') return;

    function makeSession() {
      let phase = 'idle';
      let retries = 0;
      let timer;
      let handle;
      let context;
      let mount;
      let registered = false;
      let notified = false;
      const session = { start, register };
      const live = () => window[key] === session && phase !== 'disposed';

      async function report(name) {
        if (!live() || !context || typeof name !== 'string' ||
            !/^[a-z][a-z0-9_]{0,63}$/.test(name)) return;
        try {
          await context.call('/diagnostics/log', { event: 'composer_prediction.' + name });
        } catch {}
      }

      function release(h) {
        if (typeof h === 'function') {
          try { h(); } catch {}
        }
      }

      function dispose() {
        if (!live()) return;
        const waiting = phase === 'waiting';
        phase = 'disposed';
        if (timer !== undefined) clearTimeout(timer);
        if (waiting) document.removeEventListener?.('DOMContentLoaded', begin);
        context = mount = null;
        release(handle);
        handle = null;
        if (window[key] === session) delete window[key];
      }

      async function notify() {
        if (!live() || !context || notified ||
            (phase !== 'ready' && phase !== 'unsupported')) return;
        notified = true;
        if (phase === 'ready') {
          try {
            if (!mount) throw new Error('Missing composer UI');
            handle.bindUI(env => {
              if (!live() || phase !== 'ready') return null;
              const panel = mount(context, env);
              if (!panel) throw new Error('Composer UI did not mount');
              return panel;
            });
          } catch {
            phase = 'unsupported';
            release(handle);
            handle = null;
          }
        }
        if (!live()) return;
        report(phase);
        if (phase === 'unsupported' && live()) {
          try {
            await context.fail(new Error('当前版本不兼容，请在本地拓展里停用「输入框预测助手」，继续使用原生输入框'));
          } catch {}
        }
      }

      async function probe() {
        if (!live() || phase !== 'loading') return;
        timer = undefined;
        let result;
        try {
          const scripts = document.querySelectorAll('script[type="module"][src]');
          const entries = Array.from(scripts, script => script.src)
            .filter(src => typeof src === 'string' && entryPattern.test(src));
          if (entries.length === 1) {
            const [entry] = entries;
            const module = await import(entry);
            if (!live()) return;
            const runtime = module.__webpack_require__;
            if (typeof runtime?.c?.J3me?.exports?.setAppServices === 'function') {
              result = install(runtime, document, report);
            }
          }
        } catch {}
        if (!live()) {
          release(result);
          return;
        }
        if (typeof result === 'function') {
          handle = result;
          phase = 'ready';
        } else if (retries < delays.length) {
          timer = setTimeout(probe, delays[retries++]);
          return;
        } else {
          phase = 'unsupported';
        }
        notify();
      }

      function begin() {
        if (!live() || phase !== 'waiting') return;
        phase = 'loading';
        probe();
      }

      function start() {
        if (!live() || phase !== 'idle') return;
        phase = 'waiting';
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', begin, { once: true });
        } else {
          begin();
        }
      }

      async function register(bridge, ui) {
        if (registered || !live()) return;
        registered = true;
        try {
          await bridge.extension(ctx => {
            if (!live() || context || !ctx) return;
            context = ctx;
            mount = ui;
            try { ctx.on('dispose', dispose); } catch {
              dispose();
              return;
            }
            start();
            notify();
          });
        } catch {
          if (!context) registered = false;
        }
      }
      return session;
    }

    const session = window[key] || (window[key] = makeSession());
    if (preload) session.start();
    else session.register(api, ui);
  })();
})();
