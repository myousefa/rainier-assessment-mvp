import type { EntityInfo } from "@app/shared";
import { type RefObject, useId, useState } from "react";
import type { Exchange } from "../hooks/useSearch.ts";
import { ChatIcon, SendIcon } from "../icons.tsx";
import { SearchReply } from "./SearchReply.tsx";

/** The API rejects longer sentences (design.md §2, step 1). */
const MAX_SENTENCE = 500;
/** The character count shows from here on, so it appears only near the limit. */
const COUNT_FROM = 450;

const EXAMPLES = [
  "Funds from Kestrel Partners with a net IRR of at least 15%",
  "Assets we hold through Alder Holdings that have not been valued since March",
  "Firms that manage more than one buyout fund",
];

type Props = {
  exchange: Exchange | null;
  entities: EntityInfo[];
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onAsk: (sentence: string) => void;
};

/** Characters as a person counts them (code points), without the surrounding spaces. */
function sentenceLength(sentence: string): number {
  return Array.from(sentence.trim()).length;
}

/**
 * AI search, at the bottom of the filter popover: examples or the last exchange, then the box.
 * A sentence over the limit is never cut: the count turns red and Send stays off until it fits.
 */
export function AiSearch({ exchange, entities, inputRef, onAsk }: Props) {
  const [text, setText] = useState("");
  const countId = useId();
  const busy = exchange?.state === "working";
  const length = sentenceLength(text);
  const tooLong = length > MAX_SENTENCE;
  const showCount = length >= COUNT_FROM;

  function submit(sentence: string) {
    const trimmed = sentence.trim();
    if (trimmed === "" || busy || sentenceLength(trimmed) > MAX_SENTENCE) return;
    onAsk(trimmed);
    setText("");
  }

  const rephrase =
    exchange?.state === "answered" && exchange.response.status === "invalid"
      ? "Rephrase with the full name"
      : "Ask something new";

  return (
    <section className="ai-panel" aria-label="AI search">
      <div className="ai-head">
        <span className="ai-icon">
          <ChatIcon />
        </span>
        <h3>AI search</h3>
        {exchange === null ? (
          <span className="muted small">Describe the records you want.</span>
        ) : null}
      </div>
      {exchange === null ? (
        <div className="examples">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="example" onClick={() => submit(example)}>
              {example}
            </button>
          ))}
        </div>
      ) : (
        <div className="thread" aria-live="polite">
          <p className="bubble">{exchange.sentence}</p>
          <SearchReply exchange={exchange} entities={entities} />
        </div>
      )}
      <form
        className="ai-box"
        onSubmit={(event) => {
          event.preventDefault();
          submit(text);
        }}
      >
        <label className="ai-label">
          <span className="visually-hidden">Describe the records you want</span>
          <textarea
            ref={inputRef}
            rows={2}
            aria-invalid={tooLong}
            aria-describedby={showCount ? countId : undefined}
            placeholder={exchange === null ? `e.g. ${EXAMPLES[0]}` : rephrase}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends; Shift+Enter starts a new line.
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(text);
              }
            }}
          />
        </label>
        <button
          type="submit"
          className="send"
          aria-label="Run AI search"
          disabled={text.trim() === "" || busy || tooLong}
        >
          <SendIcon />
        </button>
      </form>
      {showCount ? (
        <p id={countId} className={tooLong ? "ai-count over" : "ai-count"}>
          {length} of {MAX_SENTENCE} characters{tooLong ? ". Shorten the sentence to send it." : ""}
        </p>
      ) : null}
    </section>
  );
}
