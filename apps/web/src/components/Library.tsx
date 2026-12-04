import type { Api } from "../api.ts";
import { useCatalog } from "../hooks/useCatalog.ts";
import { Workspace } from "./Workspace.tsx";

/** One organization's Library: loads the catalog, then shows the record types and their records. */
export function Library({ api }: { api: Api }) {
  const { state, retry } = useCatalog(api);

  if (state.status === "loading") {
    return <p className="table-message">Loading the library…</p>;
  }
  if (state.status === "error") {
    return (
      <div className="banner" role="alert">
        <span>Could not load the library. {state.message}</span>
        <button type="button" className="btn" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  const { entities } = state.catalog;
  const [first] = entities;
  if (!first) return <p className="table-message">There are no record types to show.</p>;
  return <Workspace api={api} entities={entities} defaultEntity={first} />;
}
