import type { ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { LinkIcon } from "../../components/ui/icons";
import type { UserError } from "../../lib/media";

type Props = {
  text: string;
  problem: UserError | null;
  /** Lo que va debajo del campo cuando no hay ningún problema que contar. */
  hint: ReactNode;
  onType: (text: string) => void;
  onSearch: (text: string) => void;
  onPaste: () => void;
};

/** Primer paso: el enlace. Pegarlo ya lo busca; escrito a mano, con Intro o con el botón. */
export function LinkPanel({ text, problem, hint, onType, onSearch, onPaste }: Props) {
  return (
    <div className="panel">
      <h1>
        <label htmlFor="link">Pega el enlace de un vídeo de YouTube</label>
      </h1>
      <form
        className="link-field"
        onSubmit={(event) => {
          event.preventDefault();
          if (text) onSearch(text);
          else onPaste();
        }}
      >
        <LinkIcon />
        <input
          id="link"
          value={text}
          placeholder="https://youtube.com/…"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          aria-invalid={problem !== null}
          aria-describedby="link-hint"
          onChange={(event) => onType(event.target.value)}
          onPaste={(event) => {
            event.preventDefault();
            onSearch(event.clipboardData.getData("text"));
          }}
        />
        <Button type="submit" variant="solid">
          {text ? "Buscar" : "Pegar"}
        </Button>
      </form>
      <div id="link-hint" className="hint">
        {problem ? (
          <p role="alert">
            <b className="warning">{problem.title}.</b> {problem.message}
          </p>
        ) : (
          hint
        )}
      </div>
    </div>
  );
}

export function SearchingPanel({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="panel" role="status">
      <h1>Buscando el vídeo</h1>
      <div className="row">
        <p className="soft">Suele tardar unos segundos.</p>
        <Button variant="link" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
