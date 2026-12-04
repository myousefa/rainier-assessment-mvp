import type { SearchResponse } from "@app/shared";
import { useEffect, useRef, useState } from "react";
import { type Api, type ApiError, toApiError } from "../api.ts";

/** A search that brought rows. */
export type SearchAnswer = Extract<SearchResponse, { status: "ok" | "partial" }>;

/** The last sentence sent to AI search and what came of it. */
export type Exchange =
  | { sentence: string; state: "working" }
  | { sentence: string; state: "answered"; response: SearchResponse }
  | { sentence: string; state: "failed"; error: ApiError };

/** AI search: one sentence at a time. An answer with rows is handed to `onAnswer`. */
export function useSearch(api: Api, onAnswer: (answer: SearchAnswer) => void) {
  const [exchange, setExchange] = useState<Exchange | null>(null);
  // Only the newest sentence counts: an older reply, or one arriving after `clear`, is dropped.
  const latest = useRef(0);

  // After unmounting (an organization switch), a late reply must not reach the page.
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  async function ask(sentence: string) {
    const call = ++latest.current;
    setExchange({ sentence, state: "working" });
    try {
      const response = await api.search({ sentence });
      if (call !== latest.current) return;
      setExchange({ sentence, state: "answered", response });
      if (response.status === "ok" || response.status === "partial") onAnswer(response);
    } catch (error) {
      if (call !== latest.current) return;
      setExchange({ sentence, state: "failed", error: toApiError(error) });
    }
  }

  function clear() {
    latest.current += 1;
    setExchange(null);
  }

  return { exchange, ask: (sentence: string) => void ask(sentence), clear };
}
