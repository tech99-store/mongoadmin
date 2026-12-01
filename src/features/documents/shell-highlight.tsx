import { memo, type ReactNode } from "react";

/**
 * Tiny, fast syntax highlighter for mongosh-style text produced by `toShell`.
 * One regex pass, no editor instance — cheap enough to render hundreds of documents.
 */
const TOKEN =
  /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(ObjectId|ISODate|NumberLong|NumberDecimal|NumberInt|Double|UUID|BinData|Timestamp|MinKey|MaxKey)\b|(-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)|\b(true|false)\b|\b(null|undefined)\b|([A-Za-z_$][\w$]*)(?=\s*:)|([{}[\](),:])/g;

const KEY_LIKE_STRING = /^\s*:/; // a "quoted key": followed by a colon

export const ShellHighlight = memo(function ShellHighlight({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [tok, str, fn, num, bool, nil, key, punct] = m;
    let cls = "";
    if (str !== undefined) cls = KEY_LIKE_STRING.test(text.slice(m.index + tok.length)) ? "t-key font-semibold" : "t-string";
    else if (fn) cls = fn === "ISODate" || fn === "Timestamp" ? "t-date" : fn.startsWith("Number") || fn === "Double" ? "t-number" : "t-oid";
    else if (num) cls = "t-number";
    else if (bool) cls = "t-bool";
    else if (nil) cls = "t-null";
    else if (key) cls = "t-key font-semibold";
    else if (punct) cls = "text-fg-subtle";
    out.push(<span key={i++} className={cls}>{tok}</span>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
});
