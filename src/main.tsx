import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// En la app instalada no tiene sentido el menú contextual del navegador (Recargar, Imprimir...),
// salvo en los campos de texto, donde copiar y pegar sí es útil.
if (import.meta.env.PROD) {
  document.addEventListener("contextmenu", (event) => {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
