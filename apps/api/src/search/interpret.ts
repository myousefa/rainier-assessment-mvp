// A sentence to a checked draft (docs/design.md §4, §6): the model's answer is parsed and
// checked against the field list and the sentence. Problems the model can fix get exactly
// one repair round; anything still wrong rejects the sentence as uninterpretable. Then the
// unapplied phrases decide between ok, partial, and unsupported. Pure apart from the model.
//
// Names are still mention text and dates still periods: binding them needs the database
// and the reference date, and happens after this.

import type { DraftValue, FilterDraft, SearchResponse, Unapplied, Where } from "@app/shared";
import { checkDraftFields } from "../filter/check-fields.ts";
import { checkAgainstSentence, type SentenceCheck } from "../filter/check-sentence.ts";
import { type CheckError, checkError, formatCheckError } from "../filter/errors.ts";
import { parseFilterDraft } from "../filter/parse.ts";
import { unappliedOutcome, withoutUnapplied } from "../filter/unapplied.ts";
import type { Log, ModelClient } from "../model/index.ts";
import { repairMessage } from "../model/prompt.ts";

/** A draft that passed every check, with its unapplied markers left out of the tree. */
export type CheckedDraft = Omit<FilterDraft, "where" | "unapplied"> & {
  where?: Where<DraftValue>;
};

/** A sentence turned away before any record is read. The route adds the query id and sentence. */
export type Rejection = Omit<
  Extract<SearchResponse, { status: "uninterpretable" | "unsupported" }>,
  "queryId" | "sentence"
>;

export type Interpretation =
  | {
      status: "ok" | "partial";
      draft: CheckedDraft;
      assumptions: string[];
      /** The phrases left out of a partial result. */
      unapplied: Unapplied[];
    }
  | Rejection;

const DECLINED = "The model declined this sentence.";

/**
 * Throws the model client's ModelUnavailableError when the model can't answer. Failed checks
 * are logged with their codes and paths; the person reading the response gets the messages.
 */
export async function interpret(
  sentence: string,
  model: ModelClient,
  log: Log,
): Promise<Interpretation> {
  const first = await model.reply({ sentence });
  if (first.kind === "refused") return uninterpretable([DECLINED]);
  const checked = check(first.text, sentence);
  if (checked.ok || !checked.repairable) return conclude(checked, log);

  const repair = { previousAnswer: first.text, problems: repairMessage(checked.errors) };
  const second = await model.reply({ sentence, repair });
  if (second.kind === "refused") return uninterpretable([DECLINED]);
  return conclude(check(second.text, sentence), log);
}

/** Every check on one answer. The operators in a passing draft are the sentence's, not the model's. */
function check(answer: string, sentence: string): SentenceCheck {
  let json: unknown;
  try {
    json = JSON.parse(answer);
  } catch {
    const error = checkError("shape", "filter", "The answer is not valid JSON.");
    return { ok: false, repairable: true, errors: [error] };
  }
  const parsed = parseFilterDraft(json);
  if (!parsed.ok) return { ok: false, repairable: true, errors: parsed.errors };

  // Both checks run even when the first fails, so the one repair round hears every problem.
  const fields = checkDraftFields(parsed.value);
  const bySentence = checkAgainstSentence(fields.ok ? fields.value : parsed.value, sentence);
  if (fields.ok || (!bySentence.ok && !bySentence.repairable)) return bySentence;
  const sentenceErrors = bySentence.ok ? [] : bySentence.errors;
  return { ok: false, repairable: true, errors: [...fields.errors, ...sentenceErrors] };
}

function conclude(checked: SentenceCheck, log: Log): Interpretation {
  if (!checked.ok) {
    for (const error of checked.errors) log.info(`Check failed: ${formatCheckError(error)}`);
    return uninterpretable(readable(checked.errors));
  }

  const { where, unapplied, ...draft } = checked.draft;
  const outcome = unappliedOutcome(checked.draft);
  if (outcome.status === "unsupported") {
    return {
      status: "unsupported",
      message:
        "Part of this sentence can't be applied, and leaving it out could change which " +
        "records match, so no records are shown.",
      problems: outcome.causes.map(whyUnsupported),
      unapplied: outcome.causes,
    };
  }
  // Only a partial draft has markers to leave out. An ok draft has none, so its tree runs as
  // checked: dropping anything from it, even an empty list, could widen the result.
  const kept =
    outcome.status === "partial"
      ? where && withoutUnapplied(where)
      : (where as Where<DraftValue> | undefined);
  return {
    status: outcome.status,
    draft: { ...draft, where: kept },
    assumptions: kept && hasNot(kept) ? [NOT_INCLUDES_UNKNOWN] : [],
    unapplied,
  };
}

function uninterpretable(problems: string[]): Rejection {
  return {
    status: "uninterpretable",
    message: "This sentence couldn't be turned into a filter.",
    problems,
    unapplied: [],
  };
}

/** The messages without their codes and paths, which only mean something to a developer. */
function readable(errors: CheckError[]): string[] {
  return [...new Set(errors.map((error) => error.message))];
}

function whyUnsupported({ text, reason }: Unapplied): string {
  if (reason === "instruction") return `"${text}" is an instruction, which is never followed.`;
  if (reason === "sort_or_limit") {
    return `"${text}" asks for an order or a limit that can't be applied.`;
  }
  return (
    `"${text}" can't be applied, and it sits inside an "or", a "not", or a negated or ` +
    "counted relation, so leaving it out could remove records as well as add them."
  );
}

// design.md §3: an unknown value never matches a condition, so `not` includes it.
const NOT_INCLUDES_UNKNOWN = "A negated condition also matches records where the value is unknown.";

function hasNot(where: Where<DraftValue>): boolean {
  if ("not" in where) return true;
  if ("and" in where) return where.and.some(hasNot);
  if ("or" in where) return where.or.some(hasNot);
  if ("relation" in where) return where.where !== undefined && hasNot(where.where);
  return false;
}
