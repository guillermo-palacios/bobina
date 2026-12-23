import { useEffect, useRef, useState } from "react";
import { ChevronIcon } from "../../components/ui/icons";
import { QUALITIES, type Quality } from "../../lib/media";

type Props = { value: Quality; onChange: (quality: Quality) => void };

/** Calidad de esta descarga, con lo que significa cada una. */
export function QualityMenu({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      ref={root}
      className="quality"
      onKeyDown={(event) => {
        if (open && (event.key === "Escape" || event.key === "Enter")) {
          event.preventDefault();
          close();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={trigger} type="button" className="option" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="soft">Calidad</span> <b>{QUALITIES.find((quality) => quality.value === value)?.name}</b>
        <ChevronIcon />
      </button>
      {open && (
        <div className="menu" role="radiogroup" aria-label="Calidad">
          {QUALITIES.map((quality) => (
            <label
              key={quality.value}
              onClick={(event) => {
                // Con el ratón, elegir ya cierra; con las flechas se puede ir probando (detail es 0).
                if (event.detail === 0) return;
                event.preventDefault();
                onChange(quality.value);
                close();
              }}
            >
              <input
                type="radio"
                name="quality"
                value={quality.value}
                checked={quality.value === value}
                onChange={() => onChange(quality.value)}
              />
              <span>
                <b>{quality.name}</b>
                <br />
                <span className="soft">{quality.detail}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
