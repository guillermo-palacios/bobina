import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/hanken-grotesk";
import { App } from "./App";
import { importFromGrabo } from "./features/library/importFromGrabo";
import "./styles/app.css";

// En la app instalada no tiene sentido el menú contextual del navegador (Recargar, Imprimir...),
// salvo en los campos de texto, donde copiar y pegar sí es útil.
if (import.meta.env.PROD) {
  document.addEventListener("contextmenu", (event) => {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  });
}

const root = createRoot(document.getElementById("root") as HTMLElement);
void importFromGrabo().finally(() =>
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
