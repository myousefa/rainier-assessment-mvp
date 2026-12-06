import type { BoundFilter, Page } from "@app/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Api, errorMessage } from "../api.ts";

/** What the table shows: a filter, and its first page when AI search already brought it. */
export type RecordsQuery = { filter: BoundFilter; firstPage?: Page };

export type RecordsState = {
  /** The rows on screen. While another filter loads, they stay (dimmed) until its rows arrive. */
  page: Page | null;
  /** The filter that produced `page`. Its cursor goes back with this filter, never another. */
  filter: BoundFilter | null;
  /** How the API read `filter`. Null for a page that came with a search answer, which has its own. */
  interpretation: string | null;
  loading: boolean;
  error: string | null;
  loadingMore: boolean;
  moreError: string | null;
};

/** How the API read the filter rows edited by hand: pending, read, or the run failed. */
export type RowsReading =
  | { state: "running" }
  | { state: "read"; text: string }
  | { state: "failed"; error: string };

/**
 * The reading of `filter`, the one the rows now ask for. Until its own run answers, an older
 * run's reading would describe other rows, so it is pending instead.
 */
export function rowsReadingOf(state: RecordsState, filter: BoundFilter): RowsReading {
  if (state.error !== null) return { state: "failed", error: state.error };
  if (state.loading || state.filter !== filter || state.interpretation === null) {
    return { state: "running" };
  }
  return { state: "read", text: state.interpretation };
}

const INITIAL: RecordsState = {
  page: null,
  filter: null,
  interpretation: null,
  loading: true,
  error: null,
  loadingMore: false,
  moreError: null,
};

/**
 * The records for a query, reloaded whenever the query object changes. "Load more" appends the
 * next page. Each new query is a fresh run, so it sends no cursor.
 */
export function useRecords(api: Api, query: RecordsQuery) {
  const [state, setState] = useState<RecordsState>(INITIAL);
  // Bumped by each run. Any reply to an older run, first page or "Load more", is dropped, so rows
  // for a filter that is no longer current never reach the table.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const run = ++latest.current;
    if (query.firstPage) {
      setState({ ...INITIAL, page: query.firstPage, filter: query.filter, loading: false });
      return;
    }
    setState((current) => ({ ...current, loading: true, error: null, moreError: null }));
    try {
      const { page, interpretation } = await api.records({ filter: query.filter });
      if (run === latest.current) {
        setState({ ...INITIAL, page, filter: query.filter, interpretation, loading: false });
      }
    } catch (error) {
      if (run === latest.current) {
        setState({ ...INITIAL, loading: false, error: errorMessage(error) });
      }
    }
  }, [api, query]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = useCallback(async () => {
    const { page, filter } = state;
    if (!page?.nextCursor || !filter || state.loading || state.loadingMore) return;
    const run = latest.current;
    setState({ ...state, loadingMore: true, moreError: null });
    try {
      // A cursor is signed over the filter that produced it, so it goes back with that filter.
      const next = await api.records({ filter, cursor: page.nextCursor });
      if (run !== latest.current) return;
      const rows = [...page.rows, ...next.page.rows];
      setState({ ...state, page: { ...next.page, rows }, loadingMore: false, moreError: null });
    } catch (error) {
      if (run !== latest.current) return;
      setState({ ...state, loadingMore: false, moreError: errorMessage(error) });
    }
  }, [api, state]);

  return { state, loadMore: () => void loadMore(), retry: () => void load() };
}
