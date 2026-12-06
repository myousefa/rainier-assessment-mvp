import type { Entity, EntityInfo } from "@app/shared";
import { TableIcon } from "../icons.tsx";

type Props = {
  entities: EntityInfo[];
  selected: Entity;
  onSelect: (entity: EntityInfo) => void;
};

/** One tab per record type in the catalog. */
export function EntityTabs({ entities, selected, onSelect }: Props) {
  return (
    <nav aria-label="Record types" className="tabs">
      {entities.map((info) => (
        <button
          key={info.entity}
          type="button"
          className="tab"
          aria-pressed={info.entity === selected}
          onClick={() => onSelect(info)}
        >
          <TableIcon />
          {info.pluralLabel}
        </button>
      ))}
    </nav>
  );
}
