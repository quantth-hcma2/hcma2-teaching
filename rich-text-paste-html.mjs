import {
  ALIGN_TOKENS, SIZE_TOKENS, MAX_INDENT_LEVEL, MAX_RUNS_PER_BLOCK,
  MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, MAX_TABLE_CELL_LENGTH, MAX_IMAGE_BYTES, MAX_IMAGES
} from "./rich-text-contract.mjs";
import { COLOR_CSS_MAP } from "./rich-text-renderer.mjs";

const PARAGRAPH = /^(?:p|h[1-6]|div|li|blockquote)$/;
const OMIT = /^(?:style|script|meta|link|base|template|iframe|object|embed|[ovw]:.*)$/;
const tag = node => node.localName?.toLowerCase() || "";
const hexRGB = hex => hex.match(/../g).map(value => parseInt(value, 16));
const palette = Object.entries(COLOR_CSS_MAP).filter(([, css]) => css)
  .map(([token, css]) => [token, hexRGB(css.slice(1))]);

function declarations(el) {
  const style = Object.create(null);
  for (const declaration of (el.getAttribute("style") || "").split(";")) {
    const colon = declaration.indexOf(":");
    if (colon > 0) {
      style[declaration.slice(0, colon).trim().toLowerCase()] =
        declaration.slice(colon + 1).replace(/\s*!important\s*$/i, "").trim().toLowerCase();
    }
  }
  return style;
}

function hidden(el, style) {
  return OMIT.test(tag(el)) || el.hasAttribute("hidden") ||
    style.display === "none" || style.visibility === "hidden" ||
    /^ignore\b/i.test(style["mso-list"] || "");
}

function pixels(value) {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(pt|px)$/.exec(value || "");
  return match ? Number(match[1]) * (match[2] === "pt" ? 4 / 3 : 1) : undefined;
}

function colorToken(value) {
  let rgb;
  if (/^#[0-9a-f]{6}$/i.test(value)) rgb = hexRGB(value.slice(1));
  else if (/^#[0-9a-f]{3}$/i.test(value)) rgb = hexRGB(value.slice(1).replace(/./g, ch => ch + ch));
  else {
    const match = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(value);
    const named = { red: "ff0000", blue: "0000ff", green: "008000", orange: "ffa500", purple: "800080" };
    if (match) rgb = match.slice(1).map(channel => Math.min(255, Number(channel)));
    else if (Object.hasOwn(named, value)) rgb = hexRGB(named[value]);
  }
  if (!rgb || Math.max(...rgb) < 55 || Math.max(...rgb) - Math.min(...rgb) < 25) return "default";
  const distance = ref => ref.reduce((sum, channel, i) => sum + (channel - rgb[i]) ** 2, 0);
  return palette.reduce((best, item) => distance(item[1]) < distance(best[1]) ? item : best)[0];
}

function formatFor(el, style, inherited) {
  const format = { ...inherited };
  const name = tag(el);
  const weight = style["font-weight"];
  if (/^(b|strong)$/.test(name) || weight === "bold" || Number(weight) >= 600) format.bold = true;
  else if (weight === "normal" || /^\d+$/.test(weight || "")) delete format.bold;
  if (/^(i|em)$/.test(name) || style["font-style"] === "italic") format.italic = true;
  else if (style["font-style"] === "normal") delete format.italic;
  const decoration = style["text-decoration-line"] || style["text-decoration"] || "";
  if (name === "u" || /\bunderline\b/.test(decoration)) format.underline = true;
  if (/^(s|strike|del)$/.test(name) || /\bline-through\b/.test(decoration)) format.strike = true;
  const family = style["font-family"] || el.getAttribute("face")?.toLowerCase();
  if (family) {
    delete format.font;
    for (const font of ["times", "arial", "roboto"]) {
      if (family.includes(font)) { format.font = font; break; }
    }
  }
  const size = pixels(style["font-size"]) ?? ({ h1: 24, h2: 20, h3: 18 })[name];
  if (size !== undefined) {
    const token = SIZE_TOKENS.reduce((best, n) => Math.abs(n - size) < Math.abs(best - size) ? n : best);
    if (token === 16) delete format.size;
    else format.size = token;
  }
  const color = style.color || el.getAttribute("color")?.toLowerCase();
  if (color) {
    const token = colorToken(color);
    if (token === "default") delete format.color;
    else format.color = token;
  }
  return format;
}

function appendRun(runs, text, format = {}) {
  if (!text) return;
  const previous = runs.at(-1);
  const keys = Object.keys(format);
  if (previous && Object.keys(previous).length === keys.length + 1 &&
      keys.every(key => previous[key] === format[key])) previous.text += text;
  else runs.push({ text, ...format });
}

function finishRuns(runs, notices, limit = Infinity) {
  let remaining = limit;
  const limited = [];
  for (const run of runs) {
    if (limit === Infinity) { limited.push(run); continue; }
    const points = Array.from(run.text);
    if (points.length > remaining) notices.add("Một số ô bảng đã được cắt ngắn.");
    if (remaining > 0) limited.push({ ...run, text: points.slice(0, remaining).join("") });
    remaining -= Math.min(points.length, remaining);
  }
  if (limited.length > MAX_RUNS_PER_BLOCK) {
    const tail = limited.splice(MAX_RUNS_PER_BLOCK - 1);
    appendRun(limited, tail.map(run => run.text).join(""));
    notices.add("Một số định dạng đã được đơn giản hóa");
  }
  return limited;
}

function wordListLabel(el, parser) {
  const marker = Array.from(el.querySelectorAll("span"))
    .find(span => /^ignore\b/i.test(declarations(span)["mso-list"] || ""));
  if (marker) return marker.textContent.trim();
  // Some Word versions wrap the entire marker in a conditional comment.
  for (const node of el.childNodes) {
    if (node.nodeType !== 8) continue;
    const comment = /^\[if !supportLists\]>([\s\S]*?)<!\[endif\]$/i.exec(node.nodeValue.trim());
    if (!comment) continue;
    return parser.parseFromString(comment[1], "text/html").body.textContent.trim();
  }
  return "";
}

function paragraphOptions(el, style, state, lists, parser) {
  const align = style["text-align"] || el.getAttribute("align")?.toLowerCase();
  const margin = pixels(style["margin-left"]);
  const options = { ...state };
  if (tag(el) === "ul" || tag(el) === "ol") delete options.list;
  if (ALIGN_TOKENS.includes(align)) options.align = align;
  if (margin !== undefined) options.indent = Math.max(0, Math.round(margin / 48));
  const level = /\bl\d+\s+level(\d+)/i.exec(style["mso-list"] || "");
  if (level) {
    const label = wordListLabel(el, parser);
    options.list = /^(?:\(?[0-9]+(?:\.[0-9]+)*|\(?[a-z]|\(?[ivxlcdm]+)[.)]?$/i.test(label) ? "number" : "bullet";
    options.indent = Math.max(0, Number(level[1]) - 1);
  } else if (tag(el) === "li" && lists.length) {
    options.list = lists.at(-1);
    options.indent = Math.max(options.indent || 0, lists.length - 1);
  }
  if (options.indent) options.indent = Math.min(MAX_INDENT_LEVEL, options.indent);
  else delete options.indent;
  return options;
}

// Scan RTF groups without treating escaped braces or binary payloads as group boundaries.
function rtfPictures(rtf) {
  const stack = [];
  const pictures = [];
  const tokens = /[{}]|\\([a-z]+)(-?\d*) ?|\\(?:'[0-9a-f]{2}|[^a-z])/gi;
  for (let match; (match = tokens.exec(rtf));) {
    const token = match[0];
    if (token === "{") {
      const head = /^\\(?:\*\\)?(nonshppict|pict)\b/i.exec(rtf.slice(tokens.lastIndex, tokens.lastIndex + 32));
      const kind = head?.[1].toLowerCase();
      stack.push({ start: tokens.lastIndex, kind, ignored: kind === "nonshppict" || stack.at(-1)?.ignored });
    } else if (token === "}") {
      const group = stack.pop();
      if (group?.kind !== "pict" || group.ignored) continue;
      const pict = rtf.slice(group.start, match.index);
      const mime = /\\(png|jpeg)blip\b/i.exec(pict);
      if (!mime) continue;
      // Strip nested metadata groups (e.g. blipuid) and picture control words before reading hex.
      const hex = pict.replace(/\{[^{}]*\}/g, "").replace(/\\[a-z]+-?\d* ?/gi, "").replace(/\s+/g, "");
      const valid = hex.length > 0 && hex.length <= MAX_IMAGE_BYTES * 2 &&
        hex.length % 2 === 0 && /^[0-9a-f]+$/i.test(hex);
      pictures.push(valid ? { hex, mimeType: "image/" + mime[1].toLowerCase() } : null);
    } else if (match[1]?.toLowerCase() === "bin") {
      tokens.lastIndex += Math.max(0, Number(match[2]));
    }
  }
  return pictures;
}

function decodeRtfPicture(picture) {
  if (!picture) return null;
  const bytes = new Uint8Array(picture.hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(picture.hex.slice(index * 2, index * 2 + 2), 16);
  }
  return { bytes, mimeType: picture.mimeType };
}

function dataPicture(src) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=\s]+)$/i.exec(src);
  if (!match) return null;
  const encoded = match[2].replace(/\s+/g, "");
  if (encoded.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return null;
  try {
    const data = atob(encoded);
    if (data.length && data.length <= MAX_IMAGE_BYTES) {
      return { bytes: Uint8Array.from(data, byte => byte.charCodeAt(0)), mimeType: match[1].toLowerCase() };
    }
  } catch { /* Invalid base64 is an unavailable image. */ }
  return null;
}

function cellRuns(cell, format, notices, skipImage) {
  const runs = [];
  let pendingBreak = false;
  function visit(node, inherited) {
    if (node.nodeType === 3) {
      const text = node.nodeValue.replace(/[\t\r\n ]+/g, " ");
      if (!text.trim() && (!runs.length || pendingBreak)) return;
      if (pendingBreak && runs.length) appendRun(runs, "\n");
      pendingBreak = false;
      appendRun(runs, text, inherited);
      return;
    }
    if (node.nodeType !== 1) return;
    const style = declarations(node);
    if (hidden(node, style)) return;
    const name = tag(node);
    if (name === "img") { skipImage(node); return; }
    if (name === "br") { appendRun(runs, "\n"); pendingBreak = false; return; }
    const boundary = PARAGRAPH.test(name) || name === "tr";
    if (boundary && runs.length) pendingBreak = true;
    const next = formatFor(node, style, inherited);
    for (const child of node.childNodes) visit(child, next);
    if (boundary && runs.length) pendingBreak = true;
  }
  visit(cell, format);
  return finishRuns(runs, notices, MAX_TABLE_CELL_LENGTH);
}

function tableBlocks(table, format, notices, skipImage) {
  const rows = Array.from(table.rows || []).filter(row => !hidden(row, declarations(row)) &&
    (row.parentNode === table || !hidden(row.parentNode, declarations(row.parentNode))));
  const grid = rows.map(() => []);
  const empty = () => ({ runs: [] });
  let width = 0;
  let groupEnd = 0;
  for (const [rowIndex, row] of rows.entries()) {
    const group = row.parentElement;
    if (rowIndex === groupEnd) {
      while (groupEnd < rows.length && rows[groupEnd].parentElement === group) groupEnd++;
    }
    const remaining = groupEnd - rowIndex;
    const sectionFormat = group === table ? format : formatFor(group, declarations(group), format);
    const rowFormat = formatFor(row, declarations(row), sectionFormat);
    let column = 0;
    for (const cell of row.cells) {
      if (hidden(cell, declarations(cell))) continue;
      while (grid[rowIndex][column]) column++;
      const columns = Math.max(1, cell.colSpan);
      if (column + columns > MAX_TABLE_COLUMNS) notices.add("Một số cột bảng đã được cắt bớt.");
      const content = cellRuns(cell, rowFormat, notices, skipImage);
      if (column >= MAX_TABLE_COLUMNS) continue;
      const height = Math.min(cell.rowSpan || remaining, remaining);
      for (let y = rowIndex; y < rowIndex + height; y++) {
        for (let x = column; x < Math.min(MAX_TABLE_COLUMNS, column + columns); x++) {
          grid[y][x] ??= y === rowIndex && x === column ? { runs: content } : empty();
        }
      }
      width = Math.max(width, grid[rowIndex].length);
      column += columns;
    }
  }
  if (!width) return [];
  const rectangular = grid.map(row => ({ cells: Array.from({ length: width }, (_, col) => row[col] || empty()) }));
  const header = tag(rows[0].parentElement) === "thead" || Array.from(rows[0].cells).some(cell => tag(cell) === "th");
  const blocks = [];
  for (let offset = 0; offset < rectangular.length;) {
    const repeat = offset > 0 && header;
    const slice = rectangular.slice(offset, offset + MAX_TABLE_ROWS - Number(repeat));
    blocks.push({ type: "table", rows: repeat ? [rectangular[0], ...slice] : slice });
    offset += slice.length;
  }
  return blocks;
}

export function htmlToRichBlocks(doc, html, { rtf = "" } = {}) {
  if (!html?.trim()) return null;
  const parser = new doc.defaultView.DOMParser();
  const parsed = parser.parseFromString(html, "text/html");
  const blocks = [];
  const images = [];
  const notices = new Set();
  let pictures;
  let fileIndex = 0;
  let skipped = 0;
  let runs = [];
  let options = {};
  function flush(force = false) {
    if (force || runs.some(run => run.text.trim())) {
      blocks.push({ type: "paragraph", ...options, runs: finishRuns(runs, notices) });
    }
    runs = [];
  }
  function skipImage(node) {
    if (/^file:\/\//i.test(node.getAttribute("src") || "")) fileIndex++;
    skipped++;
  }
  function image(node) {
    const src = node.getAttribute("src") || "";
    const local = /^file:\/\//i.test(src);
    const position = local ? fileIndex++ : -1;
    if (images.length >= MAX_IMAGES) { skipped++; return; }
    if (local) pictures ??= rtfPictures(rtf);
    const picture = local ? decodeRtfPicture(pictures[position]) : dataPicture(src);
    if (!picture) { skipped++; return; }
    flush();
    const index = images.length;
    images.push({ index, ...picture });
    blocks.push({ type: "__image", index });
  }
  function visit(node, inherited, state, lists) {
    if (node.nodeType === 3) {
      const text = node.nodeValue.replace(/[\t\r\n ]+/g, " ");
      if (runs.length || text.trim()) appendRun(runs, text, inherited);
      return;
    }
    if (node.nodeType !== 1) return;
    const style = declarations(node);
    if (hidden(node, style)) return;
    const name = tag(node);
    const format = formatFor(node, style, inherited);
    const next = paragraphOptions(node, style, state, lists, parser);
    if (name === "img") { image(node); return; }
    if (name === "table") { flush(); blocks.push(...tableBlocks(node, format, notices, skipImage)); return; }
    if (name === "br") { flush(true); return; }
    const boundary = PARAGRAPH.test(name) || name === "ol" || name === "ul";
    if (boundary) flush();
    const childrenLists = name === "ol" || name === "ul" ? [...lists, name === "ol" ? "number" : "bullet"] : lists;
    const previous = options;
    if (boundary || !runs.length) options = next;
    for (const child of node.childNodes) visit(child, format, next, childrenLists);
    if (boundary) flush();
    if (boundary || !runs.length) options = previous;
  }
  visit(parsed.body, {}, {}, []);
  flush();
  if (skipped) notices.add(`Có ${skipped} ảnh không dán được, vui lòng chèn bằng nút Chèn ảnh`);
  return blocks.length || notices.size ? { blocks, images, notices: [...notices] } : null;
}
