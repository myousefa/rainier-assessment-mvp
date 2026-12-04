import type { EntityInfo } from "@app/shared";
import { useState } from "react";
import type { Api } from "../api.ts";
import { EntityRecords } from "./EntityRecords.tsx";
import { EntityTabs } from "./EntityTabs.tsx";

type Props = {
  api: Api;
  entities: EntityInfo[];
  defaultEntity: EntityInfo;
};

/** The record-type tabs and the selected type's records. */
export function Workspace({ api, entities, defaultEntity }: Props) {
  const [current, setCurrent] = useState(defaultEntity);

  return (
    <div className="workspace">
      <div className="toolbar">
        <EntityTabs entities={entities} selected={current.entity} onSelect={setCurrent} />
      </div>
      {/* A new key per record type starts its records afresh, so one type's rows never
          appear, even for a moment, under another type's tab. */}
      <EntityRecords key={current.entity} api={api} entity={current} />
    </div>
  );
}
