/**
 * BSON value helpers for the browser: type detection, one-line preview, and
 * mongosh-style text that the server parses back with exact types.
 */
export type BsonKind =
  | "ObjectId" | "String" | "Int32" | "Double" | "Long" | "Decimal128" | "Boolean" | "Date" | "Null"
  | "Undefined" | "Array" | "Object" | "Binary" | "UUID" | "RegExp" | "Timestamp" | "MinKey" | "MaxKey" | "Code" | "Symbol";

export function kindOf(v: unknown): BsonKind {
  if (v === null) return "Null";
  if (v === undefined) return "Undefined";
  if (typeof v === "string") return "String";
  if (typeof v === "boolean") return "Boolean";
  if (typeof v === "number") return Number.isInteger(v) ? "Int32" : "Double";
  if (v instanceof Date) return "Date";
  if (v instanceof RegExp) return "RegExp";
  if (Array.isArray(v)) return "Array";
  const t = (v as { _bsontype?: string })._bsontype;
  if (t === "ObjectId" || t === "ObjectID") return "ObjectId";
  if (t === "Int32") return "Int32";
  if (t === "Double") return "Double";
  if (t === "Long") return "Long";
  if (t === "Decimal128") return "Decimal128";
  if (t === "Binary") return (v as { sub_type: number }).sub_type === 4 ? "UUID" : "Binary";
  if (t === "BSONRegExp") return "RegExp";
  if (t === "Timestamp") return "Timestamp";
  if (t === "MinKey") return "MinKey";
  if (t === "MaxKey") return "MaxKey";
  if (t === "Code") return "Code";
  if (t === "BSONSymbol" || t === "Symbol") return "Symbol";
  return "Object";
}

export const TYPE_CLASS: Partial<Record<BsonKind, string>> = {
  String: "t-string", Int32: "t-number", Double: "t-number", Long: "t-number", Decimal128: "t-number",
  Boolean: "t-bool", Date: "t-date", Timestamp: "t-date", ObjectId: "t-oid", UUID: "t-oid", Binary: "t-oid",
  Null: "t-null", Undefined: "t-null", RegExp: "t-string", MinKey: "t-null", MaxKey: "t-null",
};

const numVal = (v: unknown) => (v as { valueOf(): number }).valueOf();

function dateIso(d: Date) {
  return Number.isNaN(d.getTime()) ? "Invalid Date" : d.toISOString();
}

/** Short display string for a scalar (used in list/table cells). */
export function preview(v: unknown): string {
  const k = kindOf(v);
  switch (k) {
    case "String": return JSON.stringify(v);
    case "Int32": case "Double": return String(numVal(v));
    case "Long": case "Decimal128": return (v as { toString(): string }).toString();
    case "Boolean": return String(v);
    case "Null": return "null";
    case "Undefined": return "undefined";
    case "Date": return dateIso(v as Date);
    case "ObjectId": return `ObjectId('${(v as { toHexString(): string }).toHexString()}')`;
    case "UUID": return `UUID('${(v as { toUUID(): { toString(): string } }).toUUID().toString()}')`;
    case "Binary": return `Binary(${(v as { sub_type: number }).sub_type}, '${(v as { toString(e: string): string }).toString("base64").slice(0, 24)}…')`;
    case "RegExp": return v instanceof RegExp ? String(v) : `/${(v as { pattern: string }).pattern}/${(v as { options: string }).options}`;
    case "Timestamp": return `Timestamp({ t: ${(v as { high: number }).high}, i: ${(v as { low: number }).low} })`;
    case "Array": return `Array (${(v as unknown[]).length})`;
    case "Object": return `Object (${Object.keys(v as object).length})`;
    default: return k;
  }
}

/** mongosh-style source for a value. Round-trips through the server's shell parser with exact types. */
export function toShell(v: unknown, indent = 0): string {
  const pad = "  ".repeat(indent + 1);
  const end = "  ".repeat(indent);
  const k = kindOf(v);
  switch (k) {
    case "String": return JSON.stringify(v);
    case "Int32": { const n = numVal(v); return Number.isInteger(n) && Math.abs(n) <= 2147483647 ? String(n) : `NumberInt(${n})`; }
    case "Double": { const n = numVal(v); return Number.isInteger(n) ? `Double(${n})` : String(n); }
    case "Long": return `NumberLong('${(v as { toString(): string }).toString()}')`;
    case "Decimal128": return `NumberDecimal('${(v as { toString(): string }).toString()}')`;
    case "Boolean": return String(v);
    case "Null": return "null";
    case "Undefined": return "undefined";
    case "Date": return `ISODate('${dateIso(v as Date)}')`;
    case "ObjectId": return `ObjectId('${(v as { toHexString(): string }).toHexString()}')`;
    case "UUID": return `UUID('${(v as { toUUID(): { toString(): string } }).toUUID().toString()}')`;
    case "Binary": return `BinData(${(v as { sub_type: number }).sub_type}, '${(v as { toString(e: string): string }).toString("base64")}')`;
    case "RegExp": return v instanceof RegExp ? String(v) : `/${(v as { pattern: string }).pattern}/${(v as { options: string }).options}`;
    case "Timestamp": return `Timestamp({ t: ${(v as { high: number }).high}, i: ${(v as { low: number }).low} })`;
    case "MinKey": return "MinKey()";
    case "MaxKey": return "MaxKey()";
    case "Array": {
      const a = v as unknown[];
      if (a.length === 0) return "[]";
      return `[\n${a.map((x) => pad + toShell(x, indent + 1)).join(",\n")}\n${end}]`;
    }
    case "Object": {
      const entries = Object.entries(v as object);
      if (entries.length === 0) return "{}";
      return `{\n${entries.map(([key, x]) => `${pad}${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}: ${toShell(x, indent + 1)}`).join(",\n")}\n${end}}`;
    }
    default: return JSON.stringify(String(v));
  }
}

export const isContainer = (v: unknown) => {
  const k = kindOf(v);
  return k === "Object" || k === "Array";
};

/** One-line inline preview of nested values for table cells: ["a", "b"], { city: "X", age: 3 }. */
export function inlinePreview(v: unknown, max = 60): string {
  const k = kindOf(v);
  let out: string;
  if (k === "Array") out = `[${(v as unknown[]).map((x) => (isContainer(x) ? (kindOf(x) === "Array" ? "[…]" : "{…}") : preview(x))).join(", ")}]`;
  else if (k === "Object") out = `{ ${Object.entries(v as object).map(([key, x]) => `${key}: ${isContainer(x) ? (kindOf(x) === "Array" ? "[…]" : "{…}") : preview(x)}`).join(", ")} }`;
  else out = preview(v);
  return out.length > max ? out.slice(0, max - 1) + "…" : out;
}
