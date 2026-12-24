import { useCallback, useEffect, useMemo, useState } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { Button } from "../../components/ui/Button";
import { FolderIcon, PlayIcon, SearchIcon } from "../../components/ui/icons";
import { Segmented } from "../../components/ui/Segmented";
import { Thumbnail } from "../../components/ui/Thumbnail";
import { formatDuration } from "../../lib/format";
import { useFileActions } from "../../lib/useFileActions";
import { listLibrary, onLibraryChanged, removeFromLibrary, type ListedEntry } from "./api";
import { filterEntries, groupByPeriod, type LibraryFilter } from "./search";

/** Todo lo guardado, al día: se vuelve a leer al terminar una descarga y al volver a la ventana. */
function useLibrary() {
  const [entries, setEntries] = useState<ListedEntry[] | null>(null);
  const refresh = useCallback(() => {
    listLibrary()
      .then(setEntries)
      .catch((err) => logError(`No se pudo leer la biblioteca: ${err}`));
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    const unlisten = onLibraryChanged(refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      void unlisten.then((stop) => stop());
    };
  }, [refresh]);

  const remove = useCallback((path: string) => void removeFromLibrary(path).then(refresh), [refresh]);
  return { entries, remove };
}

export function LibraryView() {
  const { entries, remove } = useLibrary();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const groups = useMemo(() => groupByPeriod(filterEntries(entries ?? [], query, filter)), [entries, query, filter]);

  if (!entries) return <div className="page" />;
  if (entries.length === 0) {
    return (
      <div className="page page-empty">
        <h1>Aquí aparecerá lo que guardes</h1>
        <p className="soft">Vídeos y audios, con un buscador para encontrarlos.</p>
      </div>
    );
  }
  return (
    <div className="page">
      <div className="toolbar">
        <label className="search">
          <SearchIcon />
          <input
            type="search"
            value={query}
            placeholder="Buscar por título"
            aria-label="Buscar por título"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <Segmented
          label="Qué mostrar"
          options={[
            { value: "all", name: "Todo" },
            { value: "video", name: "Vídeos" },
            { value: "audio", name: "Audios" },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      {groups.length === 0 && <Nothing entries={entries} query={query} filter={filter} onFilter={setFilter} />}
      {groups.map((group) => (
        <section key={group.period}>
          <h2 className="period">{group.period}</h2>
          <ul className="rows">
            {group.entries.map((entry) => (
              <Row key={entry.path} entry={entry} onRemove={remove} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

type NothingProps = { entries: ListedEntry[]; query: string; filter: LibraryFilter; onFilter: (filter: LibraryFilter) => void };

/** Si lo que se busca está guardado con el otro formato, se dice: un videoclip también es una canción. */
function Nothing({ entries, query, filter, onFilter }: NothingProps) {
  const [here, other, name] = filter === "audio" ? ["audios", "video" as const, "vídeos"] : ["vídeos", "audio" as const, "audios"];
  if (query && filter !== "all" && filterEntries(entries, query, other).length > 0) {
    return (
      <div className="nothing" role="status">
        <p className="soft">No está entre los {here}, pero sí entre los {name}.</p>
        <Button variant="link" onClick={() => onFilter(other)}>
          Ver en {name}
        </Button>
      </div>
    );
  }
  return (
    <p className="nothing soft" role="status">
      {query ? "No hay nada con ese nombre. Prueba con otra palabra." : `Todavía no has guardado ${here}.`}
    </p>
  );
}

function Row({ entry, onRemove }: { entry: ListedEntry; onRemove: (path: string) => void }) {
  const { problem, open, reveal } = useFileActions(entry.path);
  const isVideo = entry.format === "video";
  const kind = [isVideo ? "Vídeo" : "Audio", formatDuration(entry.duration)].filter(Boolean).join(" · ");
  const play = isVideo ? "Ver" : "Escuchar";
  return (
    <li className={entry.missing ? "missing" : undefined}>
      <Thumbnail src={entry.thumbnail} format={entry.format} />
      <div className="grow">
        <p className="one-line" title={entry.title}>
          <b>{entry.title}</b>
        </p>
        {entry.missing ? (
          <p className="soft one-line">Ya no está en su carpeta</p>
        ) : (
          <p className={problem ? "warning one-line" : "soft one-line"}>{problem ?? kind}</p>
        )}
      </div>
      {entry.missing ? (
        <Button aria-label={`Quitar ${entry.title} de la biblioteca`} onClick={() => onRemove(entry.path)}>
          Quitar
        </Button>
      ) : (
        <>
          <Button className="play" icon={<PlayIcon />} aria-label={`${play}: ${entry.title}`} onClick={open}>
            {play}
          </Button>
          <Button icon={<FolderIcon />} aria-label={`Abrir la carpeta de ${entry.title}`} onClick={reveal}>
            Carpeta
          </Button>
        </>
      )}
    </li>
  );
}
