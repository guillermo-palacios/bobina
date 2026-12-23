type Props<T> = {
  /** Nombre del grupo, para lectores de pantalla. */
  label: string;
  options: Array<{ value: T; name: string }>;
  value: T;
  onChange: (value: T) => void;
};

/** Elegir una opción entre pocas, todas a la vista. */
export function Segmented<T extends string | number | boolean>({ label, options, value, onChange }: Props<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.name}
        </button>
      ))}
    </div>
  );
}
