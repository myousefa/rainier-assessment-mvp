import type { EntityInfo, NameProblem, SearchResponse } from "@app/shared";

type Invalid = Extract<SearchResponse, { status: "invalid" }>;

type Props = { response: Invalid; entities: EntityInfo[] };

/**
 * A name matched several records or none, so no rows came back. The candidates are listed for
 * reading only: in the MVP the user rephrases with the full name (design.md §5).
 */
export function WhichDidYouMean({ response, entities }: Props) {
  const typeLabel = (type: string) => entities.find((info) => info.entity === type)?.label ?? type;
  const identicalNames = response.names.some(hasIdenticalNames);

  return (
    <div className="reply-card">
      <p className="reply-title">Which did you mean?</p>
      <p className="muted small">{response.message}</p>
      {response.names.map((name) => (
        <section key={name.text} className="question" aria-label={`Matches for “${name.text}”`}>
          <p className="small">{question(name)}</p>
          {name.candidates.length > 0 ? (
            <ul className="candidates">
              {name.candidates.map((candidate) => (
                <li key={candidate.id} className="candidate">
                  <span className="candidate-name">{candidate.name}</span>
                  <span className="candidate-meta">
                    {typeLabel(candidate.type)} · {candidate.detail}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
      <p className="muted small">
        Rephrase the sentence with the full name you mean.
        {identicalNames
          ? " Records with identical names can't be told apart by rewording yet."
          : ""}
      </p>
    </div>
  );
}

function question({ text, problem, candidates }: NameProblem): string {
  if (problem === "ambiguous") return `“${text}” matches ${candidates.length} records:`;
  const suggestions = candidates.length > 0 ? " Similar names:" : "";
  return `Nothing in your library is called “${text}”.${suggestions}`;
}

function hasIdenticalNames({ candidates }: NameProblem): boolean {
  return new Set(candidates.map((candidate) => candidate.name)).size < candidates.length;
}
