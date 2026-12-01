import "server-only";
import {
  parseFilter,
  parseProject,
  parseSort,
  parseCollation,
  isFilterValid,
} from "mongodb-query-parser";
import { parse as parseShell } from "@mongodb-js/shell-bson-parser";
import { badRequest } from "@/server/http/errors";
import type { Document } from "mongodb";

/** Compass-compatible query text (shell syntax: ObjectId(), ISODate(), /regex/) -> BSON. */
export function filterFrom(text: string | null | undefined): Document {
  const t = (text ?? "").trim();
  if (!t || t === "{}") return {};
  if (isFilterValid(t) === false) throw badRequest("Filter is not valid. Example: { name: 'Asha', age: { $gt: 18 } }");
  return parseFilter(t) as Document;
}

export function projectFrom(text: string | null | undefined): Document | undefined {
  const t = (text ?? "").trim();
  if (!t || t === "{}") return undefined;
  try {
    return parseProject(t) as Document;
  } catch {
    throw badRequest("Project is not valid. Example: { name: 1, email: 1 }");
  }
}

export function sortFrom(text: string | null | undefined): Document | undefined {
  const t = (text ?? "").trim();
  if (!t || t === "{}") return undefined;
  try {
    return parseSort(t) as Document;
  } catch {
    throw badRequest("Sort is not valid. Example: { createdAt: -1 }");
  }
}

export function collationFrom(text: string | null | undefined): Document | undefined {
  const t = (text ?? "").trim();
  if (!t) return undefined;
  try {
    return parseCollation(t) as Document;
  } catch {
    throw badRequest("Collation is not valid. Example: { locale: 'en', strength: 2 }");
  }
}

/** Any shell-syntax value (object, array, pipeline). Runs in a sandboxed parser, not eval. */
export async function shellValue<T = unknown>(text: string, what = "value"): Promise<T> {
  try {
    return (await parseShell(text)) as T;
  } catch (e) {
    throw badRequest(`Could not parse ${what}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
