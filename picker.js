// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
// Local chooser only. The caller revalidates the composer and owns every swap.
function localPredictionPicker(doc, win, marker, inspectChoices, choose, generate, editDraft, changed) {
  "use strict";
  let opened = null, dismissals = 0;
  const css = [
    '[data-local-prediction-history] button[data-local-history-count]{width:31px;font:inherit;font-variant-numeric:tabular-nums}',
    '[data-local-prediction-history][data-narrow=true] button[data-local-history-count]{width:28px}',
    '[data-local-prediction-history] [data-local-history-count][aria-expanded=true]{background:#334256;color:#f1f5fe}',
    '[data-local-prediction-history] [data-local-history-count]:is(:hover,[aria-expanded=true]) span{color:inherit}',
    '[data-local-prediction-picker]{position:fixed;inset:auto;margin:0;padding:5px;border:1px solid #45474b;',
    'border-radius:14px;box-sizing:border-box;z-index:2147483000;color-scheme:dark;background:#212225;color:#ebedf1;',
    'box-shadow:0 10px 32px #0007,0 2px 6px #0004;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;',
    'font:13px/1.55 system-ui,"Microsoft YaHei UI",sans-serif;text-align:left;-webkit-app-region:no-drag;user-select:none}',
    '[data-local-prediction-picker] [data-picker-head]{display:flex;position:sticky;top:-5px;z-index:1;',
    'background:#212225;align-items:center;justify-content:space-between;gap:8px;padding:4px 5px 7px 11px;',
    'border-bottom:1px solid #393b40;margin-bottom:4px;color:#e9ecf3;font-size:13px;font-weight:600}',
    '[data-local-prediction-picker] [data-picker-generate]{font:inherit;font-weight:500;font-size:12px;',
    'border:0;color:#d1e5ff;line-height:18px;padding:5px 10px;border-radius:7px;cursor:pointer;background:#30425b}',
    '[data-local-prediction-picker] [data-picker-generate]:hover{background:#385070}',
    '[data-local-prediction-picker] [data-picker-generate][aria-disabled=true]{background:transparent;color:#bfc3cd;cursor:default}',
    '[data-local-prediction-picker] [data-picker-hint]{font-size:12px;font-weight:400;color:#b9bec9;margin-left:8px}',
    '[data-local-prediction-picker] [data-picker-empty]{padding:12px 11px 16px;color:#c3c8d2;max-width:36em}',
    '[data-local-prediction-picker] [data-picker-status]{display:block;margin:4px 10px 8px;color:#bfcee0;font-size:12px;line-height:18px}',
    '[data-local-prediction-picker] [data-picker-status]:empty,[data-local-prediction-picker] [data-picker-empty]:empty{display:none}',
    '[data-local-prediction-picker] [data-draft-tools]{display:flex;align-items:center;gap:6px 8px;padding:5px 6px 8px;flex-wrap:wrap}',
    '[data-local-prediction-picker] [data-draft-tools] button{color:#e1eeff;background:#2d3d51;cursor:pointer;',
    'border:1px solid #415877;border-radius:8px;padding:5px 11px;line-height:18px;font-size:13px;font-weight:500}',
    '[data-local-prediction-picker] [data-draft-tools] button:hover{background:#384f6d}',
    '[data-local-prediction-picker] [data-draft-tools] button[aria-disabled=true]{opacity:.55;cursor:default}',
    '[data-local-prediction-picker] button:focus-visible{outline:2px solid #94bfff;outline-offset:1px}',
    '[data-local-prediction-picker] [data-draft-help]{font-size:11px;line-height:17px;color:#bac4d0;white-space:normal}',
    '[data-local-prediction-picker] [data-draft-raw]{background:#2a303a;color:#e8edf5;white-space:pre-wrap;',
    'overflow-wrap:anywhere;user-select:text;border-radius:8px;padding:10px 12px;margin:0 5px 6px}',
    '[data-local-prediction-picker] [data-draft-raw]:empty{display:none}',
    '[data-local-prediction-picker] [role=option][data-draft-answer]{display:flex;flex-direction:column;align-items:stretch;',
    'gap:4px;padding:9px 12px;background:#293443;border:1px solid #3d5169;margin-bottom:4px}',
    '[data-local-prediction-picker] [data-draft-answer] [dir]{text-wrap:pretty}',
    '[data-local-prediction-picker] [role=option][data-draft-answer]:hover{background:#324761;border-color:#7da5d6}',
    '[data-local-prediction-picker] [data-answer-label]{display:flex;justify-content:space-between;gap:12px;color:#b7d7ff;font-size:12px}',
    '[data-local-prediction-picker] [data-first-history]{border-top:1px solid #42454b;margin-top:7px!important}',
    '[data-local-prediction-picker] [role=option]{display:grid;grid-template-columns:20px minmax(0,1fr) 16px;',
    'align-items:start;gap:7px;padding:9px 10px 9px 6px;border-radius:9px;cursor:pointer;color:inherit;',
    'white-space:pre-wrap;overflow-wrap:anywhere;letter-spacing:normal}',
    '[data-local-prediction-picker] [role=option] [dir]{text-wrap:balance;min-width:0}',
    '[data-local-prediction-picker] [role=option]+[role=option]{margin-top:2px}',
    '[data-local-prediction-picker] [role=option]:hover{background:#303237}',
    '[data-local-prediction-picker] [role=option][aria-selected=true]{background:#2b394d;color:#f1f6ff}',
    '[data-local-prediction-picker] [role=option][data-highlight]{outline:1px solid #94bfff;outline-offset:-2px}',
    '[data-local-prediction-picker] [data-ordinal]{color:#adb4bf;text-align:center;font-size:12px;line-height:20px;font-variant-numeric:tabular-nums}',
    '[data-local-prediction-picker] [aria-selected=true] [data-ordinal],[data-local-prediction-picker] [data-check]{color:#b4d5ff}',
    '[data-local-prediction-picker] [data-check]{font-size:15px;line-height:20px;text-align:center}'
  ].join("");

  function close(dismiss=true) {
    const p=opened;
    if (!p) return;
    if (dismiss!==false) dismissals++;
    opened=null;
    if (p.timer) win.clearInterval(p.timer);
    p.cleanup.abort();
    const b=p.control.count;
    b.setAttribute("aria-expanded","false");
    b.removeAttribute("aria-controls");
    b.removeAttribute("aria-activedescendant");
    p.box.remove();
    p.box.replaceChildren();
  }

  function place(p) {
    if (p!==opened) return;
    const a=p.control.count.getBoundingClientRect();
    const c=p.composer.getBoundingClientRect();
    const w=doc.documentElement.clientWidth, h=doc.documentElement.clientHeight;
    if (!a.width || a.bottom<=0 || a.top>=h || !p.control.root.isConnected) return close();
    const width=Math.min(540,Math.max(260,c.width-16),w-16);
    const left=Math.max(8,Math.min(w-8-width,Math.max(c.left+8,a.left-48),c.right-8-width));
    const above=a.top-15, below=h-a.bottom-15;
    const up=above>=below;
    const room=Math.max(1,Math.floor(up ? above : below));
    const layout=[width,left,room,up,a.top,a.bottom,c.top,c.bottom].join("|");
    if (layout===p.layout) return;
    p.layout=layout;
    Object.assign(p.box.style,{width:width+"px",left:left+"px",maxHeight:room+"px"});
    // Keep the inline text unobscured when there is room for the full list.
    // In a very short pane, anchor to the button and scroll only the list.
    const fitsOutside=p.box.scrollHeight+2 <= (up ? c.top-15 : h-c.bottom-15);
    const edge=fitsOutside ? c : a;
    p.box.style.bottom=up ? (h-edge.top+7)+"px" : "auto";
    p.box.style.top=up ? "auto" : (edge.bottom+7)+"px";
  }

  // Recheck the concrete item IDs and their order. A previously rendered row
  // must never resolve to a different item after a background update.
  function unchanged(p,view) {
    return !!view && p.control===view.control && p.index===view.index &&
      p.hasText===view.hasText &&
      p.items.length===view.items.length &&
      p.items.every((v,i)=>v.responseId===view.items[i].responseId && v.text===view.items[i].text);
  }
  function updateAction(p,view) {
    const label=view.started ? "取消生成" : view.busy ? "切换中…" : view.blocked ? (view.s.working?"回复中":"暂不可生成") :
      view.waiting ? "立即生成" : view.notice && !view.items.length ? "重试" : view.items.length>view.previewCount ? "刷新" : "立即生成";
    const title=view.started ? "停止本次手动生成，保留已有建议" :
      view.blocked || "根据本轮对话生成，等待模型返回，可随时取消，可能占用模型额度";
    const status=[label,title,view.started,view.waiting,view.autoSince,view.notice,view.assistBusy,view.directBusy,view.assistHint,view.selectedText,view.lockEdit].join("|");
    if (status===p.status && p.rawText===view.rawReply) return;
    p.status=status;
    p.rawText=view.rawReply;
    if (p.raw) p.raw.textContent=view.rawReply;
    p.action.textContent=label;
    p.action.title=title;
    p.action.setAttribute("aria-disabled",String(!view.started && (!!view.blocked || !!view.busy || !!view.assistBusy)));
    p.action.setAttribute("aria-busy",String(!!view.busy));
    if (p.timer) {win.clearInterval(p.timer);p.timer=null;}
    const updateClock=()=>{
      const start=view.started || view.autoSince;
      const elapsed=start ? " · "+Math.max(0,Math.floor((Date.now()-start)/1000))+" 秒" : "";
      const next=view.started ? "手动生成中"+elapsed+"，可以继续输入" :
        view.blocked ? "" : view.waiting ? "自动预测中"+elapsed+"，可点「立即生成」" :
        view.notice.replace("可点「立即生成」","可点「"+label+"」");
      if (p.info.textContent!==next) p.info.textContent=next;
    };
    updateClock();
    if (view.started || (view.waiting && view.autoSince && !view.blocked)) p.timer=win.setInterval(updateClock,1000);
    if (p.tools) {
      for (const b of p.tools.querySelectorAll("button")) {
        const mode=b.getAttribute("data-draft-mode");
        const running=view.assistBusy===mode;
        const name=mode==="continue"?"续写":(view.selectedText?"优化选区":"优化提示词");
        b.textContent=running?"取消"+(mode==="continue"?"续写":"优化"):name;
        b.setAttribute("aria-disabled",String(!running && (!!view.lockEdit || !!view.assistBusy)));
        b.setAttribute("aria-busy",String(running));
        b.title=running?"取消这次请求，保留原文":mode==="continue"?
          "根据当前对话和光标前后的草稿文字，只补缺少的部分":
          "把"+(view.selectedText?"选中文字":"草稿文字")+"交给当前模型，预览整理和优化两个版本";
      }
      const directHint=view.assistBusy==="continue"?"续写完成后会插入光标处，不会发送":"优化完成后会填入草稿，不会发送";
      p.help.textContent=view.assistHint || (view.directBusy?directHint:view.assistBusy?"正在处理，点选后才改草稿":
        "点击将"+(view.selectedText?"相关文字":"草稿文字")+"交给当前模型，可能占用额度");
    }
    if (p.empty) p.empty.textContent=p.info.textContent || view.rawReply || view.assistBusy || view.assistHint ? "" :
      view.blocked || "还没有建议，点「立即生成」试试。这里会保留最近 5 条";
    p.layout=null;
  }
  function sync(control) {
    if (!opened) return;
    const view=inspectChoices(control);
    if (!view || opened.control!==control) { close();return; }
    if (!unchanged(opened,view)) {
      // Keep a keyboard choice tied to its exact item, never its old ordinal.
      const prior=opened.navigated && opened.items[opened.cursor];
      close(false);open(control,!!prior,prior);return;
    }
    updateAction(opened,view);place(opened);
  }
  function select(p,i) {
    if (opened!==p) return;
    const valid=unchanged(p,inspectChoices(p.control));
    close();
    if (valid && p.items[i]) choose(p.control,p.items[i]);
  }
  function reveal(p,row) {
    if (!row) return;
    const bounds=p.box.getBoundingClientRect(), r=row.getBoundingClientRect();
    const top=p.head.getBoundingClientRect().bottom+4, bottom=bounds.bottom-6;
    // Scroll this popover alone. For a row taller than the viewport, reveal
    // its beginning so a fresh answer never looks like an empty refresh.
    if (r.top<top || (r.bottom>bottom && r.height>bottom-top)) p.box.scrollTop+=r.top-top;
    else if (r.bottom>bottom) p.box.scrollTop+=r.bottom-bottom;
  }
  function highlight(p,i) {
    const row=p.list.children[i];
    if (!row) return;
    p.list.children[p.cursor]?.removeAttribute("data-highlight");
    p.cursor=i;
    row.setAttribute("data-highlight","");
    p.control.count.setAttribute("aria-activedescendant",row.id);
    reveal(p,row);
  }
  function onKey(p,event) {
    if (p!==opened || event.isComposing || event.keyCode===229) return;
    if (event.key==="Escape") {
      event.preventDefault();event.stopImmediatePropagation();close();return;
    }
    if (event.key==="Tab") { close();return; }
    // Only a keyboard user on the number button owns these shortcuts. Mouse
    // users keep their editor focus, typing, Enter and native Tab behavior.
    if (event.target!==p.control.count || event.altKey || event.metaKey || event.ctrlKey) return;
    const end=p.items.length-1;
    const actions={ArrowUp:Math.max(0,p.cursor-1),ArrowDown:Math.min(end,p.cursor+1),Home:0,End:end};
    const accept=event.key==="Enter" || event.key===" ";
    if (!accept && !Object.hasOwn(actions,event.key)) return;
    event.preventDefault();event.stopImmediatePropagation();
    if (accept) { if (!event.repeat && p.cursor>=0) select(p,p.cursor); }
    else { p.navigated=true;highlight(p,actions[event.key]); }
  }

  function open(control,keyboard,prior=null,viaMore=false) {
    if (opened) { close();return; }
    const view=inspectChoices(control);
    if (!view) return;
    const {items,index,s}=view, box=doc.createElement("div");
    const cursor=prior ? items.findIndex(item=>item.responseId===prior.responseId && item.text===prior.text) :
      view.previewCount ? 0 : index;
    const p=opened={control,composer:s.root,items:items.slice(),index,cursor,navigated:!!prior,box,cleanup:new AbortController(),hasText:view.hasText};
    const signal=p.cleanup.signal;
    box.setAttribute("data-codex-plus-ext",marker);
    box.setAttribute("data-local-prediction-picker","");
    box.setAttribute("role","group");
    box.setAttribute("aria-label",s.home?"草稿预览":"本轮预测");
    box.style.visibility="hidden";
    box.addEventListener("pointerdown",e=>{ if(e.target!==box && e.target!==p.raw) e.preventDefault(); });
    box.addEventListener("mousedown",e=>{ if(e.target!==box && e.target!==p.raw) e.preventDefault(); });
    const head=p.head=doc.createElement("div"), title=doc.createElement("span"), hint=doc.createElement("span");
    head.setAttribute("data-picker-head","");
    title.textContent=s.home?"草稿预览":view.hasText?"草稿与预测":"本轮预测";
    hint.setAttribute("data-picker-hint","");
    hint.textContent="点选填入 · 不发送";
    title.appendChild(hint);
    p.action=doc.createElement("button");
    p.action.type="button";p.action.setAttribute("data-picker-generate","");
    p.action.addEventListener("click",e=>{
      e.preventDefault();e.stopPropagation();
      const current=inspectChoices(control);
      if (p!==opened || !current || e.detail>1 || (current.assistBusy && !current.started)) return;
      if (!current.started && (current.blocked || current.busy)) return;
      if (current.started && Date.now()-current.started<400) return;
      if (!current.started) p.navigated=false;
      void generate(current.started?"cancel":"generate").catch(()=>{ if (p===opened) close(); });
    },{signal});
    head.append(title);
    if (!s.home) head.append(p.action);
    p.list=doc.createElement("div");p.list.id="local-prediction-choices";
    p.list.setAttribute("role","listbox");p.list.setAttribute("aria-label","选一条填入草稿");
    p.info=doc.createElement("div");
    p.info.setAttribute("data-picker-status","");p.info.setAttribute("role","status");
    box.append(head,p.info);
    if (p.hasText) {
      p.tools=doc.createElement("div");
      p.tools.setAttribute("data-draft-tools","");
      for (const mode of ["continue","polish"]) {
        const b=doc.createElement("button");
        b.type="button";b.setAttribute("data-draft-mode",mode);
        b.addEventListener("click",event=>{
          event.preventDefault();event.stopPropagation();
          if (p!==opened || b.getAttribute("aria-disabled")!=="false" || event.detail>1) return;
          void editDraft(control,mode).catch(()=>{ if(p===opened)p.help.textContent="未能生成，原文已保留，可重试"; });
        },{signal});
        p.tools.appendChild(b);
      }
      p.help=doc.createElement("span");p.help.setAttribute("data-draft-help","");
      p.help.setAttribute("role","status");p.tools.appendChild(p.help);
      p.raw=doc.createElement("div");p.raw.setAttribute("data-draft-raw","");
      box.append(p.tools,p.raw);
    }
    box.appendChild(p.list);
    if (!items.length && !s.home) {
      p.empty=doc.createElement("div");p.empty.setAttribute("data-picker-empty","");
      p.empty.setAttribute("role","status");box.appendChild(p.empty);
    }
    updateAction(p,view);
    p.items.forEach((item,i)=>{
      const row=doc.createElement("div"), num=doc.createElement("span"), text=doc.createElement("span");
      row.id=p.list.id+"-"+i;
      row.setAttribute("role","option");
      row.setAttribute("aria-selected",String(i===index));
      num.setAttribute("data-ordinal","");num.setAttribute("aria-hidden","true");
      num.textContent=String(i+1-view.previewCount);
      text.dir="auto";text.textContent=item.text;
      if (item.edit) {
        row.setAttribute("data-draft-answer","");
        const label=doc.createElement("span"), action=doc.createElement("span");
        label.setAttribute("data-answer-label","");
        label.textContent=item.label;action.textContent=item.action+" ↵";
        label.appendChild(action);row.append(label,text);
      } else row.append(num,text);
      if (view.previewCount && i===view.previewCount) row.setAttribute("data-first-history","");
      if (i===index) {
        const tick=doc.createElement("span");
        tick.setAttribute("data-check","");tick.setAttribute("aria-hidden","true");
        tick.textContent="✓";row.appendChild(tick);
      }
      row.addEventListener("click",event=>{
        event.preventDefault();event.stopPropagation();select(p,i);
      },{signal});
      p.list.appendChild(row);
    });
    const owner=doc.activeElement;
    const outside=e=>{
      // Refocusing the same editor can occur before pointerdown, including
      // when the window regains activation. It isn't a click outside the list.
      if (e.type==="focusin" && e.target===owner) return;
      if (!box.contains(e.target) && !control.count.contains(e.target) && !control.extend?.contains(e.target)) close();
    };
    const capture={capture:true,signal};
    for (const kind of ["pointerdown","click","focusin"]) doc.addEventListener(kind,outside,capture);
    for (const kind of ["beforeinput","compositionstart","paste","drop","visibilitychange"])
      doc.addEventListener(kind,close,capture);
    win.addEventListener("keydown",e=>onKey(p,e),capture);
    win.addEventListener("blur",close,{signal});
    win.addEventListener("resize",()=>place(p),{signal});
    doc.addEventListener("scroll",e=>{if(e.target!==box)place(p);else changed?.()},{capture:true,passive:true,signal});
    // A manual popover can sit above an overflow-clipped composer without
    // making any other window modal, moving focus, or dismissing other menus.
    if (typeof box.showPopover==="function") box.setAttribute("popover","manual");
    doc.body.appendChild(box);
    if (box.hasAttribute("popover")) {
      try { box.showPopover(); } catch { box.removeAttribute("popover"); }
    }
    const b=control.count;
    b.setAttribute("aria-controls",p.list.id);b.setAttribute("aria-expanded","true");
    if (cursor>=0) b.setAttribute("aria-activedescendant",p.list.children[cursor].id);
    place(p);
    if (p===opened && cursor>=0) {
      if (keyboard) highlight(p,cursor);
      // Opening More on a draft should expose its tools, even if a previous
      // refresh had scrolled to a long result. Navigation still reveals a row.
      else if (!view.previewCount && !(viaMore && view.hasText)) reveal(p,p.list.children[cursor]);
    }
    box.style.visibility="visible";
    changed?.();
  }
  function bind(control) {
    const b=control.count;
    b.type="button";
    b.setAttribute("data-local-history-count","");
    b.setAttribute("role","combobox");b.setAttribute("aria-haspopup","listbox");
    b.setAttribute("aria-expanded","false");
    b.addEventListener("click",e=>{
      e.preventDefault();e.stopPropagation();
      if (b.getAttribute("aria-disabled")==="false") open(control,e.detail===0,null,true);
    });
    b.addEventListener("keydown",e=>{
      if (opened || e.isComposing || b.getAttribute("aria-disabled")!=="false") return;
      if (!["ArrowDown","ArrowUp","Enter"," "].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();e.stopPropagation();
      if (!e.repeat) open(control,true);
    });
  }
  function show(control) {
    if (opened?.control===control) { sync(control);return; }
    close();open(control,false);
  }
  return {css,bind,close,sync,show,dismissals:()=>dismissals};
}
