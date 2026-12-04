// GROUP P0 (Thảo luận nhóm — double content capacity, Owner-approved 2026-10-15): the exact edits this slice makes to
// three files that earlier slices pinned (rich-text-contract.mjs, firestore.rules.production-candidate, index.html), as
// [added, original] pairs, plus reversals that restore the production web release c6c66ed byte for byte. Every older
// byte-pin keeps its exact historical meaning: callers reverse P0 FIRST, then compare with their own pinned SHA, so any
// change OTHER than these pairs is still detected. The reversal is IDEMPOTENT (a source holding none of the edits is
// returned unchanged) and FAILS CLOSED when only some of the edits are present. Imports nothing.
// Notation inside the snippets (to keep this file free of escape sequences): "§" stands for a backtick and "¤{" for
// the template-literal opener; T() expands both. T() is applied only to snippets that contain neither character literally
// (the edited files use "§" in a few unrelated comments, which no snippet below touches).
const NL = String.fromCharCode(10), CRLF = String.fromCharCode(13, 10), BT = String.fromCharCode(96);
const T = (s) => s.split("§").join(BT).split("¤{").join("$" + "{");
export const withNl = (s, crlf) => (crlf ? s.split(NL).join(CRLF) : s);
function transform(source, edits, label, direction) {
  // A single-line snippet has one form; a multi-line one is counted in its LF and its CRLF form.
  const count = (src, s) => [...new Set([withNl(s, false), withNl(s, true)])].reduce((n, form) => n + (src.split(form).length - 1), 0);
  const from = direction === "reverse" ? 0 : 1, to = direction === "reverse" ? 1 : 0;
  const present = edits.filter((pair) => count(source, pair[from]) === 1).length;
  if (present === 0) return source;
  if (present !== edits.length) throw new Error(label + ": only " + present + " of " + edits.length + " edits present (" + direction + ")");
  let result = source;
  for (const pair of edits) {
    let done = false;
    for (const crlf of [false, true]) {
      const a = withNl(pair[from], crlf), b = withNl(pair[to], crlf);
      if (result.split(a).length - 1 === 1) { result = result.replace(a, () => b); done = true; break; }
    }
    if (!done) throw new Error(label + " edit not present exactly once (" + direction + "): " + pair[from].slice(0, 70));
  }
  return result;
}

// ---------------- rich-text-contract.mjs (LF) ----------------
export const CONTRACT_EDITS_P0 = [
  [
    "// GROUP P0 (2026-10-15, Owner-approved): every content limit below was doubled for Nhiệm vụ chung / Nhiệm vụ nhóm -" + NL +
    "// 160 blocks, 80,000 code points, 1,000-code-point runs (so one paragraph holds 20 x 1,000 = 20,000), 512 KiB JSON." + NL +
    "// Worst case per Firestore document: rich <= 512 KiB + plain mirror <= 80,000 x 4 bytes + other fields ~= 827 KiB < 1 MiB" + NL +
    "// (GROUP_EDITOR_H0_IMPLEMENTATION_READINESS_R2.md section 3.4). The figures in the older comments above/below describe" + NL +
    "// the previous 40,000 / 256 KiB ceiling. MAX_RUNS_PER_BLOCK is unchanged. Raising maxima keeps every old document valid." + NL +
    "export const MAX_BLOCKS = 160;" + NL + "export const MAX_V2_BLOCKS = 160;" + NL + "export const MAX_RUNS_PER_BLOCK = 20;" + NL +
    "export const MAX_RUN_TEXT_LENGTH = 1000;" + NL + "export const MAX_TOTAL_TEXT_LENGTH = 80000;",
    "export const MAX_BLOCKS = 80;" + NL + "export const MAX_V2_BLOCKS = 80;" + NL + "export const MAX_RUNS_PER_BLOCK = 20;" + NL +
    "export const MAX_RUN_TEXT_LENGTH = 500;" + NL + "export const MAX_TOTAL_TEXT_LENGTH = 40000;"
  ],
  [
    "export const MAX_SERIALIZED_BYTE_LENGTH = 512 * 1024; // 512 KiB (GROUP P0; was 256 KiB)",
    "export const MAX_SERIALIZED_BYTE_LENGTH = 256 * 1024; // 256 KiB"
  ]
];

// ---------------- firestore.rules.production-candidate (LF) ----------------
export const RULES_EDITS_P0 = [
  [
    "        ((value.version == 1 && value.blocks.size() <= 160) ||" + NL + "         (value.version == 2 && value.blocks.size() <= 160));",
    "        ((value.version == 1 && value.blocks.size() <= 20) ||" + NL + "         (value.version == 2 && value.blocks.size() <= 40));"
  ]
];

// ---------------- index.html (mixed CRLF/LF; each pair lies wholly inside one line-ending region) ----------------
const HELPERS = T([
  'const RICH_ROW_KEY={instructions:"instructionsRich",topic:"topicRich"};',
  "// GROUP P0 (2026-10-15, Owner-approved): pre-save budget, Vietnamese limit messages and save-error classification for",
  "// Nhiệm vụ chung / Nhiệm vụ nhóm. The limits come from rich-text-contract.mjs. The shared mapError (also injected into",
  "// Library V2) is NOT changed: these helpers wrap it only for the two Thảo luận nhóm forms.",
  "const GROUP_P0_LIMITS=Object.freeze({blocks:RT_MAX_BLOCKS,chars:RT_MAX_TOTAL_TEXT_LENGTH,paragraphChars:RT_MAX_RUNS_PER_BLOCK*RT_MAX_RUN_TEXT_LENGTH,runs:RT_MAX_RUNS_PER_BLOCK,runChars:RT_MAX_RUN_TEXT_LENGTH,jsonBytes:RT_MAX_SERIALIZED_BYTE_LENGTH,docBytes:900*1024,requestBytes:9*1024*1024,otherFieldsBytes:2048});",
  "// The block caps of the Firestore Rules BEFORE the P0 Rules release (V1 20 / V2 40): between the web release and the",
  "// Rules release a longer field is refused as permission-denied, which must be reported as a server limit.",
  "const GROUP_P0_PREVIOUS_SERVER_BLOCK_CAP=Object.freeze({1:20,2:40});",
  'function groupFmt(n){return Number(n).toLocaleString("vi-VN");}',
  'function groupKiB(n){return (n/1024).toLocaleString("vi-VN",{maximumFractionDigits:1});}',
  'function groupMiB(n){return (n/1048576).toLocaleString("vi-VN",{maximumFractionDigits:2});}',
  'function groupFieldLabel(key,group){return key==="instructions"?"Nhiệm vụ chung":§Nhiệm vụ nhóm ¤{group}§;}',
  "function groupUtf8Bytes(s){return new TextEncoder().encode(String(s)).length;}",
  "// Firestore storage-size formula (string = UTF-8 bytes + 1, number 8, boolean/null 1, map = field names + values);",
  "// Timestamp / FieldValue sentinels are counted generously as 16 bytes.",
  'function groupFirestoreValueBytes(v){if(v===null||v===undefined||typeof v==="boolean")return 1;if(typeof v==="number")return 8;if(typeof v==="string")return groupUtf8Bytes(v)+1;if(Array.isArray(v))return v.reduce((s,x)=>s+groupFirestoreValueBytes(x),0);if(typeof v==="object"&&Object.getPrototypeOf(v)===Object.prototype)return Object.entries(v).reduce((s,[k,x])=>s+groupUtf8Bytes(k)+1+groupFirestoreValueBytes(x),0);return 16;}',
  'function groupFirestoreDocBytes(path,data){return String(path).split("/").reduce((s,seg)=>s+groupUtf8Bytes(seg)+1,0)+16+groupFirestoreValueBytes(data)+32;}',
  "// Read-only statistics of an editor whose export failed (the trusted serializer returns no value then): top-level blocks,",
  "// characters, longest paragraph and an upper bound of the stored runs per paragraph. Used only to word the message.",
  'function groupEditorDomStats(editor){const out={blocks:0,chars:0,longestParagraph:0,maxRuns:0};const root=editor&&editor.editableEl;if(!root||!root.querySelectorAll)return out;const blocks=Array.from(root.querySelectorAll("[data-rt-block]")).filter(el=>!(el.parentElement&&el.parentElement.closest("[data-rt-block]")));out.blocks=blocks.length;for(const el of blocks){const kind=el.getAttribute("data-rt-block");if(kind==="paragraph"){let text="",runs=0;for(const child of Array.from(el.childNodes)){if(child.nodeType===1&&child.hasAttribute("data-rt-list-marker"))continue;const t=child.textContent||"";text+=t;if(t)runs+=Math.ceil(Array.from(t).length/GROUP_P0_LIMITS.runChars);}const n=Array.from(text).length;out.chars+=n;out.longestParagraph=Math.max(out.longestParagraph,n);out.maxRuns=Math.max(out.maxRuns,runs);}else if(kind==="table"){el.querySelectorAll(\'[data-rt-cell="1"]\').forEach(cell=>{out.chars+=Array.from(cell.textContent||"").length;});}}return out;}',
  'function groupRichLimitMessage(label,stats,reason){const L=GROUP_P0_LIMITS,keep=" Nội dung vẫn được giữ.";if(reason==="internal_error")return §"¤{label}" có thành phần không hợp lệ nên chưa lưu được.¤{keep}§;if(stats.blocks>L.blocks)return §"¤{label}" có ¤{groupFmt(stats.blocks)} đoạn/khối, vượt giới hạn ¤{groupFmt(L.blocks)}.¤{keep} Hãy gộp bớt đoạn (kể cả dòng trống) rồi lưu lại.§;if(stats.chars>L.chars)return §"¤{label}" có ¤{groupFmt(stats.chars)} ký tự, vượt giới hạn ¤{groupFmt(L.chars)}.¤{keep}§;if(stats.longestParagraph>L.paragraphChars)return §"¤{label}" có một đoạn dài ¤{groupFmt(stats.longestParagraph)} ký tự, vượt giới hạn ¤{groupFmt(L.paragraphChars)} ký tự mỗi đoạn. Hãy ngắt thành nhiều đoạn.¤{keep}§;if(stats.maxRuns>L.runs)return §"¤{label}" có một đoạn đổi định dạng quá nhiều lần (tối đa ¤{L.runs} lần mỗi đoạn). Hãy ngắt đoạn hoặc giảm định dạng.¤{keep}§;return §"¤{label}" vượt giới hạn dữ liệu cho phép (tối đa ¤{groupKiB(L.jsonBytes)} KiB; thường do quá nhiều định dạng hoặc ký tự đặc biệt).¤{keep}§;}',
  'function groupPasteLimitMessage(label){const L=GROUP_P0_LIMITS;return §Không dán được vào "¤{label}": nội dung sau khi dán sẽ vượt giới hạn (tối đa ¤{groupFmt(L.blocks)} đoạn/khối, ¤{groupFmt(L.chars)} ký tự, ¤{groupFmt(L.paragraphChars)} ký tự mỗi đoạn). Nội dung hiện có được giữ nguyên.§;}',
  'function groupShowCreateNotice(message){const el=document.getElementById("gCreateErr");if(!el)return;el.textContent=message;el.classList.remove("hidden");}',
  'function groupCreateWrites(activityId,commonRich,topicRichValues){const writes=[{label:"Nhiệm vụ chung",path:§groupActivities/¤{activityId}§,rich:commonRich,data:{instructions:richTextToPlainText(commonRich),instructionsRich:commonRich},allowance:GROUP_P0_LIMITS.otherFieldsBytes}];topicRichValues.forEach((rich,index)=>writes.push({label:§Nhiệm vụ nhóm ¤{index+1}§,path:§groupActivities/¤{activityId}/topics/¤{index+1}§,rich,data:{group:index+1,topic:richTextToPlainText(rich),topicRich:rich},allowance:64}));return writes;}',
  "function groupEditWrites(model,richPatches){const writes=[];(richPatches||[]).forEach((patch,i)=>{if(!patch)return;const row=model.rows[i];const request={[patch.richKey]:patch.richValue,[patch.plainKey]:patch.plainValue};writes.push({label:groupFieldLabel(patch.plainKey,row.group),path:row.ref.path,rich:patch.richValue,data:{...(row.original||{}),...request},request,allowance:64});});return writes;}",
  'function groupBudgetProblem(writes){const L=GROUP_P0_LIMITS;let request=0;for(const w of writes||[]){const json=groupUtf8Bytes(JSON.stringify(w.rich));if(json>L.jsonBytes)return §"¤{w.label}" quá lớn (¤{groupKiB(json)} KiB / ¤{groupKiB(L.jsonBytes)} KiB) do quá nhiều định dạng hoặc ký tự đặc biệt. Nội dung vẫn được giữ.§;const doc=groupFirestoreDocBytes(w.path,w.data)+(w.allowance||0);if(doc>L.docBytes)return §"¤{w.label}" quá lớn để lưu trong một bản ghi (¤{groupKiB(doc)} KiB / ¤{groupKiB(L.docBytes)} KiB). Nội dung vẫn được giữ; hãy rút gọn.§;request+=groupFirestoreValueBytes(w.request||w.data)+groupUtf8Bytes(w.path);}if(request>L.requestBytes)return §Tổng nội dung của tất cả các nhóm quá lớn để lưu một lần (¤{groupMiB(request)} MiB / ¤{groupMiB(L.requestBytes)} MiB). Nội dung vẫn được giữ; hãy rút gọn một số nhóm.§;return "";}',
  "function groupPreviousServerCapOverflow(writes){for(const w of writes||[]){const v=w.rich&&w.rich.version,cap=GROUP_P0_PREVIOUS_SERVER_BLOCK_CAP[v],n=w.rich&&Array.isArray(w.rich.blocks)?w.rich.blocks.length:0;if(cap&&n>cap&&n<=GROUP_P0_LIMITS.blocks)return {label:w.label,blocks:n,cap};}return null;}",
  'function classifyGroupSaveError(e,writes){const code=String(e&&e.code||"");if(code==="permission-denied"){const over=groupPreviousServerCapOverflow(writes);if(over)return §Máy chủ hiện chỉ nhận tối đa ¤{over.cap} đoạn/khối cho "¤{over.label}" (¤{over.cap===20?"nội dung chỉ có văn bản":"nội dung có ảnh/bảng"}); nội dung này có ¤{groupFmt(over.blocks)}. Nội dung vẫn được giữ; bản nâng cấp máy chủ đang được triển khai — hãy rút gọn tạm thời hoặc thử lại sau.§;return "Tài khoản không có quyền sửa hoạt động này (hoặc hoạt động đã bị xóa/đổi chủ). Nội dung vẫn được giữ.";}if(code==="invalid-argument"&&/maximum entity size|exceeds the maximum/i.test(String(e&&e.message||"")))return "Nội dung vượt giới hạn 1 MiB của một bản ghi. Nội dung vẫn được giữ; hãy rút gọn.";if(code==="unavailable"||code==="deadline-exceeded"||(typeof navigator!=="undefined"&&navigator.onLine===false))return "Mất kết nối. Nội dung vẫn được giữ; hãy thử lưu lại.";if(!code)return (e&&e.message)||mapError(e);return mapError(e);}',
  "// A create whose acknowledgement was lost may have been applied: the server copy decides (never a second create).",
  "async function groupCreateAlreadyCommitted(aRef,e){if(!e||!e.code)return false;try{const snap=await getDocFromServer(aRef);return snap.exists()&&snap.data().ownerId===STATE.user?.uid;}catch(err){return false;}}",
  "// Unsaved images of a closed create/clone form are removed ONLY when the server confirms the activity does not exist",
  "// (a non-existent activity is refused as permission-denied by the get rule); any other outcome keeps the images.",
  'async function groupCleanupUnsavedCreateImages(paths,aRef){if(!paths||!paths.size)return;try{const snap=await getDocFromServer(aRef);if(snap.exists())return;}catch(e){if(String(e&&e.code||"")!=="permission-denied")return;}const leftovers=await rollbackNewGroupAssets(paths,aRef.id);if(leftovers.length)toast(§Không thể dọn ¤{leftovers.length} ảnh thử nghiệm: ¤{leftovers.join(", ")}§,"err");}',
  "async function openSessionInfoEditor("
].join(NL));

export const INDEX_EDITS_P0 = [
  // 1. LF: one additional static import (same module URL as line 613, no cache token).
  [
    'imagePathMatchesContext } from "./rich-text-contract.mjs";' + NL +
    'import { MAX_BLOCKS as RT_MAX_BLOCKS, MAX_RUNS_PER_BLOCK as RT_MAX_RUNS_PER_BLOCK, MAX_RUN_TEXT_LENGTH as RT_MAX_RUN_TEXT_LENGTH, MAX_TOTAL_TEXT_LENGTH as RT_MAX_TOTAL_TEXT_LENGTH, MAX_SERIALIZED_BYTE_LENGTH as RT_MAX_SERIALIZED_BYTE_LENGTH } from "./rich-text-contract.mjs";   // GROUP P0: limits for the pre-save budget' + NL +
    'import { renderRichText }',
    'imagePathMatchesContext } from "./rich-text-contract.mjs";' + NL + 'import { renderRichText }'
  ],
  // 2. CRLF: helper block after RICH_ROW_KEY.
  [HELPERS, 'const RICH_ROW_KEY={instructions:"instructionsRich",topic:"topicRich"};' + NL + "async function openSessionInfoEditor("],
  // 3. LF: edit form editors report a refused paste.
  [
    'onImageUpload:file=>uploadRichImage(file,id,uploadScope),onLimitExceeded:()=>{const el=host.querySelector("#siError");if(el)el.textContent=groupPasteLimitMessage(groupFieldLabel(key,row.group));},resolveImageUrl',
    "onImageUpload:file=>uploadRichImage(file,id,uploadScope),resolveImageUrl"
  ],
  // 4. CRLF: edit form export failure names the field and the exceeded limit.
  [
    "      error.textContent=groupRichLimitMessage(groupFieldLabel(failed.en.key,model.rows[failed.en.rowIndex].group),groupEditorDomStats(failed.en.editor),failed.result.reason);",
    T('      error.textContent=§Nội dung "¤{labels[failed.en.key]}¤{groupSuffix}" vượt quá giới hạn định dạng cho phép (quá dài hoặc quá nhiều đoạn/định dạng). Vui lòng rút gọn nội dung rồi lưu lại.§;')
  ],
  // 5. CRLF: edit form pre-save budget.
  [
    "      })));" + NL +
    "    // GROUP P0: pre-save budget (per-field JSON, per-document size, total request) before any Firestore write." + NL +
    "    const p0Writes=isGroupRich?groupEditWrites(model,richPatches):[];const p0Problem=groupBudgetProblem(p0Writes);" + NL +
    "    if(p0Problem){error.textContent=p0Problem;busy=false;save.disabled=false;cancel.disabled=false;return;}" + NL +
    '    host.querySelectorAll("input,textarea").forEach(el=>el.disabled=true);',
    "      })));" + NL + '    host.querySelectorAll("input,textarea").forEach(el=>el.disabled=true);'
  ],
  // 6. CRLF: edit form error classification (group activities only; other session kinds keep mapError).
  [
    "    catch(e){error.textContent=e.code?(isGroupRich?classifyGroupSaveError(e,p0Writes):mapError(e)):e.message;}",
    "    catch(e){error.textContent=e.code?mapError(e):e.message;}"
  ],
  // 7. LF: create form, Nhiệm vụ chung editor reports a refused paste.
  [
    'ariaLabel:"Nhiệm vụ chung",onImageUpload:commonUploader,onLimitExceeded:()=>groupShowCreateNotice(groupPasteLimitMessage("Nhiệm vụ chung")),',
    'ariaLabel:"Nhiệm vụ chung",onImageUpload:commonUploader,'
  ],
  // 8. LF: create form, Nhiệm vụ nhóm editors report a refused paste.
  [
    T("ariaLabel:§Nhiệm vụ nhóm ¤{i}§,onImageUpload:uploader,onLimitExceeded:()=>groupShowCreateNotice(groupPasteLimitMessage(§Nhiệm vụ nhóm ¤{i}§)),"),
    T("ariaLabel:§Nhiệm vụ nhóm ¤{i}§,onImageUpload:uploader,")
  ],
  // 9. LF: closing an unsaved create form removes uploaded images only after the server confirms the activity does not
  //    exist; the classification state of the last attempt is kept for the catch block.
  [
    "if(!committed)void groupCleanupUnsavedCreateImages(uploadedPaths,aRef);};" + NL +
    "  let groupP0Writes=[]; // GROUP P0: rich writes of the latest save attempt (error classification)",
    T('if(!committed)void rollbackNewGroupAssets(uploadedPaths,aRef.id).then(leftovers=>{if(leftovers.length)toast(§Không thể dọn ¤{leftovers.length} ảnh thử nghiệm: ¤{leftovers.join(", ")}§,"err");});};')
  ],
  // 10. LF: create form export failure names the field and the exceeded limit (mapError never showed the old text).
  [
    T('      {const p0All=[commonResult,...topicResults],p0Failed=p0All.findIndex(result=>!result.ok);if(p0Failed>=0)throw new Error(groupRichLimitMessage(p0Failed?§Nhiệm vụ nhóm ¤{p0Failed}§:"Nhiệm vụ chung",groupEditorDomStats(p0Failed?topicEditors[p0Failed-1]:commonEditor),p0All[p0Failed].reason));}'),
    '      if(!commonResult.ok || topicResults.some(result=>!result.ok)) throw new Error("Nội dung nhiệm vụ vượt giới hạn cho phép.");'
  ],
  // 11. LF: create form pre-save budget, after the final (possibly cloned) values are known and before any write.
  [
    'allowLegacy:true}))) throw new Error("Nội dung sau khi sao chép không đúng phạm vi phiên mới.");' + NL +
    "      groupP0Writes=groupCreateWrites(aRef.id,commonRich,topicRichValues);{const p0Problem=groupBudgetProblem(groupP0Writes);if(p0Problem)throw new Error(p0Problem);}",
    'allowLegacy:true}))) throw new Error("Nội dung sau khi sao chép không đúng phạm vi phiên mới.");'
  ],
  // 12. LF: a failed create never deletes uploaded images; a lost acknowledgement is reconciled with the server.
  [
    '      if(await groupCreateAlreadyCommitted(aRef,e)){committed=true;closeModal();window.location.hash="#/group/"+encodeURIComponent(aRef.id);return;}' + NL +
    "      // GROUP P0: a failed save keeps every uploaded image (the open editors still reference them); see groupCleanupUnsavedCreateImages." + NL +
    '      $("#gCreateErr").textContent=classifyGroupSaveError(e,groupP0Writes);$("#gCreateErr").classList.remove("hidden");',
    "      const leftovers=await rollbackNewGroupAssets(uploadedPaths,aRef.id);" + NL +
    "      uploadedPaths.clear(); leftovers.forEach(path=>uploadedPaths.add(path));" + NL +
    T('      const detail=leftovers.length?§ Tệp thử nghiệm còn sót cần dọn an toàn: ¤{leftovers.join(", ")}§:"";') + NL +
    '      $("#gCreateErr").textContent=mapError(e)+detail;$("#gCreateErr").classList.remove("hidden");'
  ]
];

export const applyP0ContractEdits = (src) => transform(src, CONTRACT_EDITS_P0, "P0 rich-text-contract.mjs", "apply");
export const applyP0RulesEdits = (src) => transform(src, RULES_EDITS_P0, "P0 firestore.rules.production-candidate", "apply");
export const applyP0IndexEdits = (src) => transform(src, INDEX_EDITS_P0, "P0 index.html", "apply");
export const reverseP0ContractEdits = (src) => transform(src, CONTRACT_EDITS_P0, "P0 rich-text-contract.mjs", "reverse");
export const reverseP0RulesEdits = (src) => transform(src, RULES_EDITS_P0, "P0 firestore.rules.production-candidate", "reverse");
export const reverseP0IndexEdits = (src) => transform(src, INDEX_EDITS_P0, "P0 index.html", "reverse");

// ---------------- GROUP P0.1 (incremental normalization) — rich-text-editor.mjs (CRLF) ----------------
// Native typing / deleting inside ONE paragraph or table cell can only change that block, so _handleInput normalizes only
// that block (the same _normalizeBlock the full pass runs). Every other input keeps the full pass. Serializer, renderer,
// contract and the stored JSON are unchanged.
export const EDITOR_EDITS_P01 = [
  [
    "} from \"./rich-text-editor-serializer.mjs\";" + NL + NL +
    "const INCREMENTAL_INPUT_TYPES = new Set([\"insertText\", \"deleteContentBackward\", \"deleteContentForward\", \"deleteWordBackward\", \"deleteWordForward\"]);   // P0.1" + NL +
    "const DEFAULT_RUN_FORMAT = Object.freeze(",
    "} from \"./rich-text-editor-serializer.mjs\";" + NL + NL + "const DEFAULT_RUN_FORMAT = Object.freeze("
  ],
  [
    "      void e;" + NL +
    "      // P0.1: remember whether this input can only touch ONE block (see _incrementalInputContext / _handleInput)." + NL +
    "      this._incrementalInput = this._incrementalInputContext(e);" + NL +
    "    };" + NL + "    this._onKeyDown = (e) => this._handleKeyDown(e);",
    "      void e;" + NL + "    };" + NL + "    this._onKeyDown = (e) => this._handleKeyDown(e);"
  ],
  [
    "  _handleInput() {" + NL + "    if (this._isComposing) return;" + NL + "    const restore = this._captureCaretForNormalize();" + NL +
    "    // P0.1 (incremental normalization): native typing/deleting inside ONE paragraph or cell can only change that block, so" + NL +
    "    // only that block is normalized (the same _normalizeBlock as the full pass). Anything else - paste, a paragraph merge or" + NL +
    "    // split, a multi-block selection, IME composition end, an unknown input type, or any doubt - keeps the full pass." + NL +
    "    const incremental = this._incrementalInput; this._incrementalInput = null;" + NL +
    "    if (incremental && incremental.block.isConnected && restore && restore.block === incremental.block &&" + NL +
    "        this._paragraphCount() === incremental.paragraphs) this._normalizeBlock(incremental.block);" + NL +
    "    else this._normalizeAllBlocks();" + NL +
    "    this._restoreCaretAfterNormalize(restore);",
    "  _handleInput() {" + NL + "    if (this._isComposing) return;" + NL + "    const restore = this._captureCaretForNormalize();" + NL +
    "    this._normalizeAllBlocks();" + NL + "    this._restoreCaretAfterNormalize(restore);"
  ],
  [
    T([
      "  // P0.1: the single block a native input can change, or null when the input may change more than one block (or the",
      "  // input comes from a form control such as an image's alt field). Recorded on beforeinput, consumed by _handleInput.",
      "  _incrementalInputContext(e) {",
      "    if (!e || !INCREMENTAL_INPUT_TYPES.has(e.inputType) || this._isComposing) return null;",
      '    if (e.target && e.target !== this.editableEl && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || "")) return null;',
      "    const sel = this._getSelection();",
      "    if (!sel || sel.rangeCount === 0 || !this._selectionIsInsideEditor(sel)) return null;",
      "    const range = sel.getRangeAt(0);",
      "    const block = this._blockAncestor(range.startContainer);",
      "    if (!block || this._blockAncestor(range.endContainer) !== block) return null;",
      "    return { block, paragraphs: this._paragraphCount() };",
      "  }",
      "",
      "  _paragraphCount() {",
      '    return this.editableEl.querySelectorAll(§[¤{DATA_BLOCK_ATTR}="paragraph"]§).length;',
      "  }",
      "",
      "  // Captures the caret as a block-relative character offset (the same DOM-mutation-independent",
      "  // technique _insertTextAtCaret already uses for paste, via _blockCharOffset/_locateBlockOffset)"
    ].join(NL)),
    "  // Captures the caret as a block-relative character offset (the same DOM-mutation-independent" + NL + "  // technique _insertTextAtCaret already uses for paste, via _blockCharOffset/_locateBlockOffset)"
  ]
];
export const applyP01EditorEdits = (src) => transform(src, EDITOR_EDITS_P01, "P0.1 rich-text-editor.mjs", "apply");
export const reverseP01EditorEdits = (src) => transform(src, EDITOR_EDITS_P01, "P0.1 rich-text-editor.mjs", "reverse");

// ---------------- GROUP P0-RSAFE — rollback-safe Rules artifact (NOT the deployed candidate) ----------------
// Applied to the PREVIOUS ruleset text (= the candidate with the P0 edits reversed = live 02ca5a30, SHA F6B9DE01...).
// New content stays within the previous caps (V1 20 / V2 40); content ALREADY stored with up to 160 blocks can still be
// renamed / opened / closed / edited as long as a write does not grow it beyond its stored block count. Shape, version,
// authorization and every other rule are unchanged; 160 stays an absolute ceiling; creates keep the previous caps.
export const RSAFE_EDITS = [
  [
    "         (value.version == 2 && value.blocks.size() <= 40));" + NL + "    }" + NL +
    "    // GROUP P0-RSAFE: the same structural boundary with the P0 absolute ceiling (160 blocks), for content already stored." + NL +
    "    function isRichTextStoredBoundary(value) {" + NL +
    "      return value is map &&" + NL +
    "        value.keys().hasOnly(['version', 'blocks']) &&" + NL +
    "        value.keys().hasAll(['version', 'blocks']) &&" + NL +
    "        value.version is int && (value.version == 1 || value.version == 2) &&" + NL +
    "        value.blocks is list &&" + NL +
    "        value.blocks.size() >= 1 && value.blocks.size() <= 160;" + NL +
    "    }" + NL +
    "    // GROUP P0-RSAFE: an update of a rich field is accepted within the previous caps, or - for content already stored above" + NL +
    "    // them - when it keeps the shape and does not grow beyond the stored block count (rename / open / close / shorten)." + NL +
    "    function richUpdateRsafe(field) {" + NL +
    "      return !(field in request.resource.data) ||" + NL +
    "        isRichTextV1Boundary(request.resource.data[field]) ||" + NL +
    "        (isRichTextStoredBoundary(request.resource.data[field]) &&" + NL +
    "         field in resource.data && isRichTextStoredBoundary(resource.data[field]) &&" + NL +
    "         request.resource.data[field].blocks.size() <= resource.data[field].blocks.size());" + NL +
    "    }",
    "         (value.version == 2 && value.blocks.size() <= 40));" + NL + "    }"
  ],
  [
    "            richUpdateRsafe('instructionsRich')) ||   // GROUP P0-RSAFE" + NL + "          (isGroupLegacyTimerEdit() &&",
    "            (!('instructionsRich' in request.resource.data) || isRichTextV1Boundary(request.resource.data.instructionsRich))) ||" + NL + "          (isGroupLegacyTimerEdit() &&"
  ],
  [
    "        allow update: if groupActorCanManage(groupActivityData(activityId)) &&" + NL +
    "          richUpdateRsafe('topicRich');   // GROUP P0-RSAFE",
    "        allow update: if groupActorCanManage(groupActivityData(activityId)) &&" + NL +
    "          (!('topicRich' in request.resource.data) || isRichTextV1Boundary(request.resource.data.topicRich));"
  ]
];
export const buildRsafeRules = (previousRules) => transform(previousRules, RSAFE_EDITS, "P0-RSAFE rules", "apply");
export const reverseRsafeRules = (rsafeRules) => transform(rsafeRules, RSAFE_EDITS, "P0-RSAFE rules", "reverse");

// For historical byte-pins: the content a pinned file had BEFORE P0 / P0.1. Only the P0 files and the P0.1 editor are
// reversed (decided by the file name at the end of the path, URL or string); every other file's bytes are returned
// untouched (never re-encoded).
const REVERSERS = [["firestore.rules.production-candidate", reverseP0RulesEdits], ["rich-text-contract.mjs", reverseP0ContractEdits], ["index.html", reverseP0IndexEdits], ["rich-text-editor.mjs", reverseP01EditorEdits]];
const reverserFor = (p) => { const name = String(p && p.href ? p.href : p).split("/").pop(); const hit = REVERSERS.find(([n]) => name === n); return hit ? hit[1] : null; };
export const p0ReversedText = (p, text) => { const r = reverserFor(p); return r ? r(text) : text; };
export const p0ReversedBytes = (p, buf) => { const r = reverserFor(p); return r ? Buffer.from(r(buf.toString("utf8")), "utf8") : buf; };

// ---------------- GENERATED: P0 alignment pins (gen-align-pins.mjs) ----------------
// For every historical test this slice aligned: SHA-256 of its changed (+/-) lines in git diff -U0 --no-color ce89869 -- <file>.
// Pinned by test/group-editor-p0/source-guard.test.mjs, so no aligned test can change further unnoticed.
export const P0_BASE = "50dc011ccc1eba42dfb343071345a62f34e1c124";   // P0-ON-50DC011 (Owner A-1, 2026-11-17): re-based from ce898696 onto main 50dc011 (Mini Game); same edits, same pins except the 3 conflict-resolved guards
export const P0_ALIGNED_TEST_DIFF_SHA = Object.freeze({
  // P0-ON-50DC011: the two Mini Game guards aligned on the re-base (PINS: P0 edits reversed first, timer byte-pinned)
  "test/minigame-r1/source-guard.test.mjs": "97cb8938a93e4ab968659a224cb26d53f956804e1f9d94e4cf73ae4b579a8348",
  "test/minigame-sso-r1/source-guard.test.mjs": "97cb8938a93e4ab968659a224cb26d53f956804e1f9d94e4cf73ae4b579a8348",
  "test/candidate-5b/scope-pin.test.mjs": "21865c85856c97401c7db31ba4a392ad2c69a28d8773ef82363bb2d32d6f911c",
  "test/gate2b-rt-contract/renderer.test.mjs": "37af9d9365e080e5ff27d58f619dce210b3e87dca55a682c9da2ddfe04033a3e",
  "test/gate2b-rt-integration/source-guard.test.mjs": "e8d35cd0e4b77711331083ae33a479b27b885c9edaabd8a54d76afec7b4f575f",
  "test/gate2b-rt-rules/richtext-boundary.test.mjs": "5f61e6ac76a7753c9fdba26abb1e3903e102a314c8c45412d12dd42f9561ec19",
  "test/group-discussion-long-content/serializer.test.mjs": "072e3b783a7a16f679fc8c19b503584686277b6b7311a10c263c999c3263148e",
  "test/library-v2-p1/source-guard.test.mjs": "8a5595b3db505fd8143bc96a516d728dfc585c5d825e4a4df0dd227d4745cf46",
  "test/library-v2-p2-s1/regression.test.mjs": "1b922009d9fe696b91809d9d2bcbc85cba8e8063d319b7a0dfd8c0ebfbb81db6",
  "test/library-v2-p2-s2/contract.rules.test.mjs": "a8024f2fc08edebb502a09b7011f780ba116244833cef139c4d4f59626e166d5",
  "test/library-v2-p2-s2/source-guard.test.mjs": "9355040213b5d4c588a05ff930efe1e00446549a4c43b8cf6f2582773417d26e",
  "test/library-v2-p2-s3/source-guard.test.mjs": "d36ca37dcfb74fa27fb16e54d750b7611ad5248c4fb0127d32eefbd9070afb49",
  "test/library-v2-p2-s4/membership.rules.test.mjs": "05875b593f73cd3e383af5309ddbaa804574c03cc1ab7b8d2f361ad035ad6b79",
  "test/library-v2-p2-s4/source-guard.test.mjs": "d36ca37dcfb74fa27fb16e54d750b7611ad5248c4fb0127d32eefbd9070afb49",
  "test/library-v2-p3-s1/regression.test.mjs": "1b922009d9fe696b91809d9d2bcbc85cba8e8063d319b7a0dfd8c0ebfbb81db6",
  "test/library-v2-p3-s2/contract.rules.test.mjs": "2ab60d4882aeb17ea86d14fe788e857dc8f07b00adfb26b947d97f2f50f576d0",
  "test/library-v2-p3-s2/source-guard.test.mjs": "022003c54de33698aa955fd3902baabee26b4ac5b7060cab2fa0f8f1a103b879",
  "test/library-v2-p3-s3/source-guard.test.mjs": "d36ca37dcfb74fa27fb16e54d750b7611ad5248c4fb0127d32eefbd9070afb49",
  "test/library-v2-p3-s4/source-guard.test.mjs": "99269217f67b125dd15e3eea7a5f61ee8f5227adebc354e5c73ef56efef5ddec",
  "test/library-v2-p3-s5/clone-delete.rules.test.mjs": "0a49ce7eb32b6577d3d0b8d58ae8d4d6bf25ed1daabc1c32730e5886ecfc1b45",
  "test/library-v2-p3-s5/source-guard.test.mjs": "d36ca37dcfb74fa27fb16e54d750b7611ad5248c4fb0127d32eefbd9070afb49",
  "test/library-v2-p4-s2/plan.rules.test.mjs": "b40713fff0636a1f3df7d205c2efd885d8309815ca8c61fbfe6f5c53524796e7",
  "test/library-v2-p4-s2/source-guard.test.mjs": "31ecfc74da203942b51cf609566a6df9168d6bdd1ac6a98d05549c63256917bd",
  "test/library-v2-p4-s3/access.rules.test.mjs": "b5a2d131dd24b5eac3f34ce1fa5dea68722c61f602ec1db5aa9bf7dfba9483b7",
  "test/library-v2-p4-s3/source-guard.test.mjs": "4f74807d23cdaa0080417fec859384bbaadd8f5ef29c6c7ef3818bf9abdbe26b",
  "test/library-v2-p4-s4/helpers.mjs": "1c5b511cc351ad89791c75e933e21117c457f02494aa198f768887aaacbdcfe9",
  "test/library-v2-p4-s4/import-freeze-rules.mjs": "4946a497a4183745fd40834c10c9691292d3b11f8603da9fd68ac31b77015de2",
  "test/library-v2-p4-s4/p4s4-edits.mjs": "149062c3d528e4a98bb270e26707058c86d307c7914da8fae068b940db5a9776",
  "test/library-v2-p4-s4/source-guard.test.mjs": "4e53b2a16983f857494adfa9dfd8e583cb4a9d490e5b1bec039196374072d36f",
  "test/library-v2-p4-s5/historical-guard.negative.test.mjs": "2b5bd49019c7ee6d5dd893c838cadc550bda2b53ef5702828e278dd6dce77cce",
  "test/library-v2-p4-s5/source-guard.test.mjs": "9c618e573d111dc2bff2a8fe5c394fd1bf0efded2b085641ab57041f7729cebe",
  "test/o1-search/search.rules.test.mjs": "05875b593f73cd3e383af5309ddbaa804574c03cc1ab7b8d2f361ad035ad6b79",
  "test/o1-search/source-guard.test.mjs": "022003c54de33698aa955fd3902baabee26b4ac5b7060cab2fa0f8f1a103b879",
  "test/onboarding-o2/enrollment.rules.test.mjs": "05875b593f73cd3e383af5309ddbaa804574c03cc1ab7b8d2f361ad035ad6b79",
  "test/onboarding-o2/source-guard.test.mjs": "19c4a13b37a45fdf944e432ae78c56b54873f12c14d34b735befb575b231c6d5"
});
export const P0_ALIGNED_TESTS = Object.freeze(Object.keys(P0_ALIGNED_TEST_DIFF_SHA));
