import { useEffect, useRef } from "react";
import { Button } from "../../components/ui/Button";
import { onCloseRequested, quit } from "./api";

/** Pregunta antes de cerrar la app con descargas a medias. */
export function CloseDialog() {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const unlisten = onCloseRequested(() => {
      if (!dialog.current?.open) dialog.current?.showModal();
    });
    return () => void unlisten.then((stop) => stop());
  }, []);

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="close-title">
      <h1 id="close-title">Hay descargas a medias</h1>
      <p>Si cierras ahora, lo que falta no se guardará.</p>
      <div className="row">
        <Button variant="solid" autoFocus onClick={() => dialog.current?.close()}>
          Seguir descargando
        </Button>
        <Button onClick={() => void quit()}>Cerrar Bobina</Button>
      </div>
    </dialog>
  );
}
