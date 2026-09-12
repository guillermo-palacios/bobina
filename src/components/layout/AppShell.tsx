import type { ReactNode } from "react";
import { Backdrop } from "./Backdrop";
import { TitleBar } from "./TitleBar";

/** Marco común de todas las pantallas: fondo de ambiente, barra de título y contenido desplazable. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate flex h-full flex-col">
      <Backdrop />
      <TitleBar />
      <main className="flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col px-8 py-6">
          {/* `my-auto` centra en vertical cuando sobra espacio y no estorba cuando falta */}
          <div className="mx-auto my-auto w-full max-w-2xl">{children}</div>
        </div>
      </main>
    </div>
  );
}
