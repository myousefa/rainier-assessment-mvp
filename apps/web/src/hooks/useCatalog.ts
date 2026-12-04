import type { CatalogResponse } from "@app/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Api, errorMessage } from "../api.ts";

export type CatalogState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; catalog: CatalogResponse };

/** The catalog: the record types, their fields, and their table columns. */
export function useCatalog(api: Api): { state: CatalogState; retry: () => void } {
  const [state, setState] = useState<CatalogState>({ status: "loading" });
  // Only the newest request may set state, so an older, slower reply never overwrites it.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setState({ status: "loading" });
    try {
      const catalog = await api.catalog();
      if (request === latest.current) setState({ status: "ready", catalog });
    } catch (error) {
      if (request === latest.current) setState({ status: "error", message: errorMessage(error) });
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  return { state, retry: () => void load() };
}
