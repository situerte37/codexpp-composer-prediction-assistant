// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
// Inspect the proposed native undo without applying it. Never roll back
// another step, a different document, or a different cursor position.
function restoreComposerStep(view,prior,history) {
  if (typeof history?.t!=="function") return;
  const current=view.state;
  history.t(current,tr=>{
    if (view.state!==current || !tr.doc.eq(prior.doc) || !tr.selection.eq(prior.selection)) return;
    // Preserve an existing redo branch. A cancelled candidate must not
    // itself become a redoable deletion or duplicate insertion.
    const key=history.N, saved=key?.getState?.(prior), meta=key && tr.getMeta(key);
    if (saved && meta?.historyState) tr.setMeta(key,{...meta,historyState:saved});
    view.dispatch(tr);
  });
}

// At a non-inclusive mark boundary (notably pasted text), the editor can
// create a mark cursor while handling compositionstart. Chromium then sees
// an insertion point instead of the user's range. Restore only a selection
// lost within that same event. The IME still owns all text and undo steps.
function preserveComposerSelection(doc,listen,currentView,history) {
  const starts=new WeakMap();
  listen(doc,"compositionstart",event=>{
    starts.delete(event.target);
    const sel=doc.getSelection();
    if (!event.isTrusted || !sel || sel.isCollapsed || sel.rangeCount!==1) return;
    const view=currentView();
    if (!view || view.isDestroyed || view.composing || !view.editable ||
        view.dom!==event.target || doc.activeElement!==view.dom) return;
    const {doc:before,selection}=view.state, {from,to}=selection;
    const range=sel.getRangeAt(0);
    if (from>=to || !view.dom.contains(range.commonAncestorContainer) ||
        view.posAtDOM(range.startContainer,range.startOffset,1)!==from ||
        view.posAtDOM(range.endContainer,range.endOffset,-1)!==to) return;
    let textOnly=true;
    before.nodesBetween(from,to,node=>{
      if (node.isAtom && !node.isText && node.type.name!=="hard_break") textOnly=false;
      return textOnly;
    });
    if (!textOnly) return;
    // Otherwise a replacement next to a recent edit can absorb that edit
    // into the same history group. This transaction does not change text.
    if (history?.N?.getState?.(view.state)?.prevTime && typeof history._==="function")
      view.dispatch(history._(view.state.tr));
    if (view.state.doc===before && view.state.selection.eq(selection))
      starts.set(event.target,{view,state:view.state});
  },true);
  listen(doc,"compositionstart",event=>{
    const start=starts.get(event.target);
    if (!start) return;
    const {view,state}=start, {selection}=state, sel=doc.getSelection();
    if (!sel?.isCollapsed || !view.dom.contains(sel.focusNode) || view.isDestroyed ||
        currentView()!==view || doc.activeElement!==view.dom || !view.composing ||
        view.state.doc!==state.doc || !selection.eq(view.state.selection)) return;
    const left=view.domAtPos(selection.from,1), right=view.domAtPos(selection.to,-1);
    sel.setBaseAndExtent(left.node,left.offset,right.node,right.offset);
  },false);
  // A cancelled preedit can leave just the selection deleted.
  listen(doc,"beforeinput",event=>{
    const start=starts.get(event.target);
    if (!start) return;
    if (!event.isTrusted || event.inputType!=="insertCompositionText") {
      starts.delete(event.target);
      return;
    }
    if (event.data) start.started=true;
    start.cancel=start.started && event.data==="";
  },true);
  listen(doc,"compositionend",event=>{
    const start=starts.get(event.target);
    starts.delete(event.target);
    if (!start?.cancel || event.data) return;
    const {view,state}=start;
    if (currentView()!==view || view.isDestroyed || view.composing || !view.editable ||
        doc.activeElement!==view.dom || !view.state.doc.eq(state.tr.deleteSelection().doc)) return;
    restoreComposerStep(view,state,history);
  },false);
  listen(doc,"blur",event=>starts.delete(event.target),true);
}

// Only a chosen row or an explicit quick rewrite may edit the active draft.
// Automatic predictions, navigation and cache restoration never do.
function localPredictionDraft(runtime,doc) {
  "use strict";
  let last=null;
  function forget() {last=null;}
  function insert(s,item,changes=null) {
    const view=s.controller?.view, state=view?.state;
    if (!s.editor?.isConnected || view?.dom!==s.editor || view.isDestroyed ||
        !view.editable || view.composing || !state?.selection || !state.doc) return false;
    const {from,to}=state.selection;
    const text=item.text;
    if (typeof text!=="string" || !text.trim() || !Number.isSafeInteger(from) ||
        !Number.isSafeInteger(to) || from<0 || to<from || to>state.doc.content.size) return false;
    const selection=runtime.c.f6KK?.exports?.U;
    const isolate=runtime.c.olON?.exports?._;
    // Re-picking may replace only our own pristine insertion at its exact
    // end position. An edit, selection, different draft or session breaks it.
    const again=!changes && last && last.editor===s.editor && last.doc===state.doc &&
      last.account===s.token.account && last.user===s.token.user && last.revision===s.token.revision &&
      last.thread===s.id && from===to && to===last.end;
    const start=again ? last.start : to;
    const end=start+text.length;
    if (again && last.text===text) return true;
    if (!changes && s.adopted?.responseId===item.responseId && state.doc.childCount===1 &&
        state.doc.content.size===text.length+2 && state.doc.textContent===text) return true;
    if (typeof selection?.create!=="function" || typeof isolate!=="function" ||
        typeof view.dispatch!=="function") return false;
    // Draft edits apply in reverse so earlier positions remain valid. Every
    // replaced range is text-only. Marks, inline objects and files stay put.
    const ranges=changes || [{start,end:to,text}];
    if (!ranges.length) return false;
    const tr=state.tr;
    let limit=state.doc.content.size, delta=0;
    for (let i=ranges.length-1;i>=0;i--) {
      const {start:a,end:b,text:value}=ranges[i];
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a<0 || b<a || b>limit ||
          typeof value!=="string" || !value.trim() ||
          state.doc.textBetween(a,b,"","").length!==b-a) return false;
      const priorSize=tr.doc.content.size;
      tr.insertText(value,a,b);
      if (tr.doc.content.size!==priorSize+value.length-(b-a) ||
          tr.doc.textBetween(a,a+value.length,"\n","\ufffc")!==value) return false;
      limit=a;delta+=value.length-(b-a);
    }
    if (!tr.docChanged) return false;
    const caret=ranges.at(-1).end+delta;
    tr.setSelection(selection.create(tr.doc,caret));
    const key=runtime.c.R9Yl?.exports?.k;
    const shown=key?.getState?.(state)?.prediction;
    if (key && s.target.latestTurnId && shown?.sourceTurnId===s.target.latestTurnId) tr.setMeta(key,null);
    if (view.state!==state || !s.editor.isConnected || view.composing) return false;
    view.dispatch(isolate(tr));
    const applied=view.state.doc;
    if (applied===state.doc || !applied.eq(tr.doc)) return false;
    last=changes ? null : {editor:s.editor,doc:applied,account:s.token.account,user:s.token.user,revision:s.token.revision,
      thread:s.id,start,end,text};
    // Keep editing within the foreground composer only. No window activation.
    if ((!item.direct || doc.activeElement===item.trigger) &&
        doc.hasFocus() && !view.isDestroyed && view.dom===s.editor && s.editor.isConnected &&
        !view.hasFocus?.()) {
      try { view.focus?.(); } catch { /* The edit has already committed. */ }
    }
    return true;
  }
  return {insert,forget};
}
