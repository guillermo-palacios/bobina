import { useRef } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { warn as logWarn } from "@tauri-apps/plugin-log";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { AlertIcon, CheckCircleIcon, InfoIcon, LinkIcon, PasteIcon, XIcon } from "../../components/ui/icons";
import { cx } from "../../lib/cx";
import { linkState, shortLink, type LinkState } from "../../lib/links";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Enlace de YouTube que hay en el portapapeles, para ofrecerlo (ver `useClipboardLink`). */
  suggestion: string | null;
  onDismissSuggestion: () => void;
};

/** Campo del enlace: pegar con un botón, ayuda contextual y sugerencia del enlace ya copiado. */
export function LinkField({ value, onChange, suggestion, onDismissSuggestion }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const empty = value.trim() === "";
  const state = linkState(value);

  const fill = (text: string) => {
    onChange(text);
    inputRef.current?.focus();
  };

  const paste = async () => {
    try {
      const text = (await readText()).trim();
      if (text) fill(text);
    } catch (err) {
      // Portapapeles vacío o con una imagen: no hay nada que pegar.
      void logWarn(`No se pudo leer el portapapeles: ${err}`);
    }
  };

  const acceptSuggestion = () => {
    if (suggestion) fill(suggestion);
  };

  return (
    <div className="space-y-2.5">
      <label htmlFor="link" className="sr-only">
        Enlace del video
      </label>
      <div
        className={cx(
          "group glass flex items-center gap-3 rounded-2xl p-2 pl-5 transition-shadow duration-300",
          "focus-within:shadow-[0_0_0_2px_rgb(139_92_246/0.55),0_0_48px_-12px_rgb(56_189_248/0.6)]",
          state === "invalid" && "shadow-[0_0_0_1px_rgb(251_191_36/0.5)]",
        )}
      >
        <LinkIcon className="size-5 shrink-0 text-zinc-500 transition-colors group-focus-within:text-sky-400" />
        <input
          ref={inputRef}
          id="link"
          type="text"
          inputMode="url"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Pega aquí el enlace de YouTube"
          aria-describedby="link-hint"
          aria-invalid={state === "invalid"}
          className="h-12 min-w-0 flex-1 bg-transparent text-lg text-zinc-50 outline-none placeholder:text-zinc-500"
        />
        {!empty && (
          <IconButton label="Borrar el enlace" onClick={() => fill("")}>
            <XIcon className="size-4" />
          </IconButton>
        )}
        {/* Con el campo vacío, pegar es lo principal; después, pasa a segundo plano */}
        <Button variant={empty ? "primary" : "secondary"} icon={<PasteIcon className="size-5" />} onClick={paste}>
          Pegar
        </Button>
      </div>

      <div id="link-hint" className="min-h-9 px-1">
        {suggestion ? (
          <ClipboardSuggestion link={suggestion} onUse={acceptSuggestion} onDismiss={onDismissSuggestion} />
        ) : (
          <LinkHint state={state} />
        )}
      </div>
    </div>
  );
}

const HINTS: Record<LinkState, { icon: typeof InfoIcon; tone: string; text: string }> = {
  empty: {
    icon: InfoIcon,
    tone: "text-zinc-400",
    text: "En YouTube, pulsa «Compartir» y después «Copiar». Luego vuelve aquí y pulsa «Pegar».",
  },
  youtube: {
    icon: CheckCircleIcon,
    tone: "text-emerald-300",
    text: "Enlace de YouTube listo. Elige cómo quieres guardarlo.",
  },
  web: {
    icon: CheckCircleIcon,
    tone: "text-emerald-300",
    text: "Enlace listo. Elige cómo quieres guardarlo.",
  },
  invalid: {
    icon: AlertIcon,
    tone: "text-amber-300",
    text: "Esto no parece un enlace. Cópialo de nuevo desde YouTube.",
  },
};

function LinkHint({ state }: { state: LinkState }) {
  const { icon: Icon, tone, text } = HINTS[state];
  return (
    <p key={state} className={cx("animate-enter flex items-start gap-2 pt-1.5 text-sm", tone)}>
      <Icon className="mt-px size-4 shrink-0" />
      {text}
    </p>
  );
}

type SuggestionProps = { link: string; onUse: () => void; onDismiss: () => void };

function ClipboardSuggestion({ link, onUse, onDismiss }: SuggestionProps) {
  return (
    <div className="animate-enter flex items-center gap-3 rounded-xl border border-sky-400/25 bg-sky-400/[0.07] py-1.5 pr-1.5 pl-3 text-sm">
      <PasteIcon className="size-4 shrink-0 text-sky-300" />
      <p className="min-w-0 flex-1 truncate text-zinc-300">
        Tienes un enlace copiado: <span className="font-medium text-zinc-100">{shortLink(link)}</span>
      </p>
      <Button size="sm" variant="primary" onClick={onUse}>
        Usar este enlace
      </Button>
      <IconButton label="No, gracias" className="size-8" onClick={onDismiss}>
        <XIcon className="size-4" />
      </IconButton>
    </div>
  );
}
