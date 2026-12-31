// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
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
