import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../api.ts";

export type RequestState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

/** Runs a GET-style request whenever the function changes (a new API key), with a retry. */
export function useRequest<T>(request: () => Promise<T>): {
  state: RequestState<T>;
  retry: () => void;
} {
  const [state, setState] = useState<RequestState<T>>({ status: "loading" });
  // Only the newest call may set state, so an older, slower reply never overwrites it.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const call = ++latest.current;
    setState({ status: "loading" });
    try {
      const data = await request();
      if (call === latest.current) setState({ status: "ready", data });
    } catch (error) {
      if (call === latest.current) setState({ status: "error", message: errorMessage(error) });
    }
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  return { state, retry: () => void load() };
}
