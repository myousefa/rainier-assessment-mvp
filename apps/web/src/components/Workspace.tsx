import type { Entity, EntityInfo } from "@app/shared";
import { useState } from "react";
import type { Api } from "../api.ts";
import { EntityRecords } from "./EntityRecords.tsx";
import { EntityTabs } from "./EntityTabs.tsx";

type Props = {
  api: Api;
  entities: EntityInfo[];
  initialEntity: EntityInfo;
  onEntityChange: (entity: Entity) => void;
};

/** The record-type tabs and the selected type's records. */
export function Workspace({ api, entities, initialEntity, onEntityChange }: Props) {
  const [current, setCurrent] = useState(initialEntity);

  function selectTab(info: EntityInfo) {
    setCurrent(info);
    onEntityChange(info.entity);
  }

  return (
    <div className="workspace">
      <div className="toolbar">
        <EntityTabs entities={entities} selected={current.entity} onSelect={selectTab} />
      </div>
      {/* A new key per record type starts its records afresh, so one type's rows never
          appear, even for a moment, under another type's tab. */}
      <EntityRecords key={current.entity} api={api} entity={current} />
    </div>
  );
}
