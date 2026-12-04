import type { EntityInfo } from "@app/shared";
import { useState } from "react";
import type { Api } from "../api.ts";
import { EntityTabs } from "./EntityTabs.tsx";

type Props = {
  api: Api;
  entities: EntityInfo[];
  defaultEntity: EntityInfo;
};

/** The record-type tabs and the selected type's records. */
export function Workspace({ entities, defaultEntity }: Props) {
  const [current, setCurrent] = useState(defaultEntity);

  return (
    <div className="workspace">
      <div className="toolbar">
        <EntityTabs entities={entities} selected={current.entity} onSelect={setCurrent} />
      </div>
    </div>
  );
}
