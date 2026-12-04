import type { Entity } from "@app/shared";
import type { Api } from "../api.ts";
import { useRequest } from "../hooks/useRequest.ts";
import { Workspace } from "./Workspace.tsx";

type Props = {
  api: Api;
  /** The tab to open on, when the catalog has it. */
  initialEntity: Entity | null;
  onEntityChange: (entity: Entity) => void;
};

/** One organization's Library: loads the catalog, then shows the record types and their records. */
export function Library({ api, initialEntity, onEntityChange }: Props) {
  const { state, retry } = useRequest(api.catalog);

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

  const { entities } = state.data;
  const initial = entities.find((info) => info.entity === initialEntity) ?? entities[0];
  if (!initial) return <p className="table-message">There are no record types to show.</p>;
  return (
    <Workspace
      api={api}
      entities={entities}
      initialEntity={initial}
      onEntityChange={onEntityChange}
    />
  );
}
