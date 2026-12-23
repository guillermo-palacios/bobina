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
        <p className="soft">Vídeos y música, con un buscador para encontrarlos.</p>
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
            { value: "audio", name: "Música" },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      {groups.length === 0 && (
        <p className="nothing soft" role="status">
          {query ? "No hay nada con ese nombre. Prueba con otra palabra." : filter === "audio" ? "Todavía no has guardado música." : "Todavía no has guardado vídeos."}
        </p>
      )}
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

function Row({ entry, onRemove }: { entry: ListedEntry; onRemove: (path: string) => void }) {
  const { problem, open, reveal } = useFileActions(entry.path);
  const isVideo = entry.format === "video";
  const kind = [isVideo ? "Vídeo" : "Música", formatDuration(entry.duration)].filter(Boolean).join(" · ");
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
