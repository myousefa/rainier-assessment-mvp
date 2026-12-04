import type { BoundFilter, Page } from "@app/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Api, errorMessage } from "../api.ts";

export type RecordsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; page: Page; loadingMore: boolean; moreError: string | null };

/** The records matching a filter. "Load more" appends the next page to the rows already shown. */
export function useRecords(api: Api, filter: BoundFilter) {
  const [state, setState] = useState<RecordsState>({ status: "loading" });
  // Bumped by each first-page load. Any reply to an older load, first page or "Load more", is
  // dropped, so rows for a filter that is no longer current never reach the table.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setState({ status: "loading" });
    try {
      const { page } = await api.records({ filter });
      if (request !== latest.current) return;
      setState({ status: "ready", page, loadingMore: false, moreError: null });
    } catch (error) {
      if (request !== latest.current) return;
      setState({ status: "error", message: errorMessage(error) });
    }
  }, [api, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = useCallback(async () => {
    if (state.status !== "ready" || state.loadingMore || state.page.nextCursor === null) return;
    const request = latest.current;
    const shown = state.page;
    setState({ ...state, loadingMore: true, moreError: null });
    try {
      // The cursor is only valid with the filter that produced it.
      const { page } = await api.records({ filter, cursor: shown.nextCursor });
      if (request !== latest.current) return;
      const rows = [...shown.rows, ...page.rows];
      setState({ status: "ready", page: { ...page, rows }, loadingMore: false, moreError: null });
    } catch (error) {
      if (request !== latest.current) return;
      setState({ ...state, loadingMore: false, moreError: errorMessage(error) });
    }
  }, [api, filter, state]);

  return { state, loadMore: () => void loadMore(), retry: () => void load() };
}
