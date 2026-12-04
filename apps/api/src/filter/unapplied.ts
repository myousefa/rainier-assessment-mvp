// Phrases the filter couldn't express (docs/design.md §3, §6). The model lists each one in
// `unapplied` and marks where it sat in `where` with {"unapplied": i}. Code, not the model,
// decides what leaving it out does to the result:
//   - an instruction, or an ordering or limit, sits nowhere and always makes it unsupported;
//   - any other phrase sits in `where` exactly once. Under only `and`s and `exists`
//     relations, leaving it out can only add rows, so the result is partial. Under an `or`,
//     a `not`, or a `not_exists` or `count` relation, it could also remove rows, so the
//     result is unsupported.

import type { DraftValue, FilterDraft, Unapplied, UnappliedRef, Where } from "@app/shared";
import { type CheckError, checkError } from "./errors.ts";

type Marker = {
  /** The phrase's index in `unapplied`, as the model wrote it. */
  index: number;
  path: string;
  /** Every step from the root is an `and` or an `exists` relation. */
  droppable: boolean;
};

export type UnappliedOutcome =
  | { status: "ok" | "partial" }
  /** `causes` are the phrases that can't be left out safely. */
  | { status: "unsupported"; causes: Unapplied[] };

/**
 * What the unapplied phrases do to a draft's result. The draft must have passed
 * `checkUnappliedPlacement`, so every phrase that belongs in `where` is marked once.
 */
export function unappliedOutcome(draft: FilterDraft): UnappliedOutcome {
  if (draft.unapplied.length === 0) return { status: "ok" };
  const undroppable = new Set(
    markersIn(draft.where)
      .filter((marker) => !marker.droppable)
      .map((marker) => marker.index),
  );
  const causes = draft.unapplied.filter(
    (phrase, index) => sitsNowhere(phrase) || undroppable.has(index),
  );
  return causes.length > 0 ? { status: "unsupported", causes } : { status: "partial" };
}

/**
 * The tree with every marker left out: what runs when the result is partial. An `and` or a
 * relation's `where` left empty goes too, so an `exists` then matches any related record.
 */
export function withoutUnapplied(
  where: Where<DraftValue, UnappliedRef>,
): Where<DraftValue> | undefined {
  if ("unapplied" in where) return undefined;
  if ("and" in where) {
    const and = where.and.flatMap((child) => withoutUnapplied(child) ?? []);
    return and.length > 0 ? { and } : undefined;
  }
  if ("or" in where) {
    const or = where.or.flatMap((child) => withoutUnapplied(child) ?? []);
    return or.length > 0 ? { or } : undefined;
  }
  // Never reached with a marker under it: such a draft is unsupported, not partial.
  if ("not" in where) {
    const not = withoutUnapplied(where.not);
    return not && { not };
  }
  if ("relation" in where) {
    const { where: inner, ...relation } = where;
    const kept = inner && withoutUnapplied(inner);
    return kept ? { ...relation, where: kept } : relation;
  }
  return where;
}

/** Every phrase sits in `where` exactly once, except those that sit nowhere. */
export function checkUnappliedPlacement(draft: FilterDraft): CheckError[] {
  const errors: CheckError[] = [];
  const markedAt = new Map<number, string>();

  for (const { index, path } of markersIn(draft.where)) {
    const phrase = draft.unapplied[index];
    const earlier = markedAt.get(index);
    if (!phrase) {
      errors.push(checkError("unapplied", path, `there is no unapplied[${index}]`));
    } else if (sitsNowhere(phrase)) {
      errors.push(
        checkError(
          "unapplied",
          path,
          `${describe(phrase, index)} has reason ${phrase.reason}, which is never marked in where`,
        ),
      );
    } else if (earlier !== undefined) {
      errors.push(
        checkError("unapplied", path, `${describe(phrase, index)} is already marked at ${earlier}`),
      );
    } else {
      markedAt.set(index, path);
    }
  }

  draft.unapplied.forEach((phrase, index) => {
    if (!sitsNowhere(phrase) && !markedAt.has(index)) {
      errors.push(
        checkError(
          "unapplied",
          `unapplied[${index}]`,
          `${describe(phrase, index)} is not marked in where. ` +
            `Put {"unapplied": ${index}} where the phrase applies.`,
        ),
      );
    }
  });
  return errors;
}

/** Instructions, orderings, and limits are not conditions, so they have no place in `where`. */
function sitsNowhere(phrase: Unapplied): boolean {
  return phrase.reason === "instruction" || phrase.reason === "sort_or_limit";
}

/** The markers under `where`; `droppable` says whether every step so far allows dropping. */
function markersIn(
  where: Where<DraftValue, UnappliedRef> | undefined,
  path = "where",
  droppable = true,
): Marker[] {
  if (!where) return [];
  if ("unapplied" in where) return [{ index: where.unapplied, path, droppable }];
  if ("and" in where) {
    return where.and.flatMap((child, i) => markersIn(child, `${path}.and[${i}]`, droppable));
  }
  if ("or" in where) {
    return where.or.flatMap((child, i) => markersIn(child, `${path}.or[${i}]`, false));
  }
  if ("not" in where) return markersIn(where.not, `${path}.not`, false);
  if ("relation" in where) {
    const exists = where.quantifier === "exists";
    return markersIn(where.where, `${path}.where`, droppable && exists);
  }
  return [];
}

function describe(phrase: Unapplied, index: number): string {
  return `unapplied phrase ${index} ("${phrase.text}")`;
}
