import type { EntityInfo, MatchedName, SearchResponse, Unapplied } from "@app/shared";
import type { ApiError } from "../api.ts";
import type { RowsReading } from "../hooks/useRecords.ts";
import type { Exchange, SearchAnswer } from "../hooks/useSearch.ts";
import { WhichDidYouMean } from "./WhichDidYouMean.tsx";

type Rejected = Extract<SearchResponse, { status: "uninterpretable" | "unsupported" }>;

const UNCHANGED = "No rows came back: the table and filters are as they were.";

const REASONS: Record<Unapplied["reason"], string> = {
  no_matching_field: "no field holds this",
  vague: "too vague to apply",
  out_of_scope: "outside what the Library covers",
  sort_or_limit: "orderings and limits aren't supported",
  instruction: "an instruction, not a description of records",
};

type Props = {
  exchange: Exchange;
  /** How the API read the filter rows after they were edited by hand, if they were. */
  rowsReading: RowsReading | null;
  entities: EntityInfo[];
};

/** What AI search made of the sentence (design.md §6: every outcome). */
export function SearchReply({ exchange, rowsReading, entities }: Props) {
  switch (exchange.state) {
    case "working":
      return <p className="reply-card muted">Working…</p>;
    case "failed":
      return <SearchError error={exchange.error} />;
    case "answered": {
      const { response } = exchange;
      switch (response.status) {
        case "ok":
        case "partial":
          return <Answer answer={response} rowsReading={rowsReading} />;
        case "uninterpretable":
        case "unsupported":
          return <Rejection response={response} />;
        case "invalid":
          return <WhichDidYouMean response={response} entities={entities} />;
      }
    }
  }
}

/**
 * Rows came back: what the sentence was read as, the names it matched, and what it assumed. Once
 * the rows are edited by hand, the title says how the API read the edited filter instead.
 */
function Answer({ answer, rowsReading }: Pick<Props, "rowsReading"> & { answer: SearchAnswer }) {
  return (
    <div className="reply-card">
      {rowsReading ? (
        <>
          <ReadingOfRows reading={rowsReading} />
          <p className="muted small">Filter rows edited since this search.</p>
        </>
      ) : (
        <p className="reply-title">{answer.interpretation}</p>
      )}
      {answer.matchedNames.length > 0 ? (
        <ul className="name-chips" aria-label="Names matched">
          {answer.matchedNames.map((name) => (
            <MatchedNameChip key={`${name.text}:${name.record.id}`} name={name} />
          ))}
        </ul>
      ) : null}
      {answer.assumptions.length > 0 || answer.status === "partial" ? (
        <ul className="reply-list">
          {answer.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
          {answer.status === "partial" ? (
            <li className="warn-text">
              Not applied: <PhraseList phrases={answer.unapplied} />. Leaving it out can only add
              rows, so some results may not match it.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/** The title for edited rows: never an older run's reading, and the error if their run failed. */
export function ReadingOfRows({ reading }: { reading: RowsReading }) {
  switch (reading.state) {
    case "running":
      return <p className="reply-title muted">Reading your filter rows…</p>;
    case "failed":
      return <p className="reply-title">Your filter rows couldn't be run. {reading.error}</p>;
    case "read":
      return <p className="reply-title">{reading.text}</p>;
  }
}

function MatchedNameChip({ name }: { name: MatchedName }) {
  const near = name.alternatives.map((alternative) => alternative.name).join(", ");
  const title = `You wrote “${name.text}”.${near ? ` Near names: ${near}.` : ""}`;
  return (
    <li className="chip name-chip" title={title}>
      Matched <strong>{name.record.name}</strong>
      {name.alternatives.length > 0 ? (
        <span className="muted">+{name.alternatives.length} near</span>
      ) : null}
    </li>
  );
}

/** No rows: the sentence couldn't be read, or it asked for something the filter can't apply. */
function Rejection({ response }: { response: Rejected }) {
  return (
    <div className="reply-card">
      <p className="reply-title">{response.message}</p>
      {response.problems.length > 0 || response.unapplied.length > 0 ? (
        <ul className="reply-list">
          {response.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
          {response.unapplied.map((phrase) => (
            <li key={phrase.text}>
              “{phrase.text}”: {REASONS[phrase.reason]}.
            </li>
          ))}
        </ul>
      ) : null}
      <p className="muted small">{UNCHANGED}</p>
    </div>
  );
}

const ERROR_TITLES: Partial<Record<ApiError["code"], string>> = {
  bad_request: "That sentence can't be searched.",
  model_unavailable: "AI search is unavailable right now.",
  query_timeout: "That search took too long to run.",
};

const ERROR_HINTS: Partial<Record<ApiError["code"], string>> = {
  bad_request: "Write one sentence of up to 500 characters.",
  model_unavailable: "Try again in a moment, or use the filter rows, which don't need AI.",
  query_timeout: "Searches stop after 3 seconds. Try a narrower sentence.",
};

function SearchError({ error }: { error: ApiError }) {
  return (
    <div className="banner reply-banner" role="alert">
      <p>
        <strong>{ERROR_TITLES[error.code] ?? "AI search failed."}</strong> {error.message}
      </p>
      <p className="muted small">
        {ERROR_HINTS[error.code] ? `${ERROR_HINTS[error.code]} ` : ""}
        {UNCHANGED}
      </p>
    </div>
  );
}

function PhraseList({ phrases }: { phrases: Unapplied[] }) {
  return phrases.map((phrase, index) => (
    <span key={phrase.text}>
      {index > 0 ? ", " : ""}“{phrase.text}” ({REASONS[phrase.reason]})
    </span>
  ));
}
