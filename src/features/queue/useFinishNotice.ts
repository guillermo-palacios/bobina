import { useEffect, useRef } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { warn } from "@tauri-apps/plugin-log";
import { isInFront } from "./api";
import { batchTitle, doneText, isBusy, type QueueView } from "./queue";

/**
 * Avisa al vaciarse la cola, si se está en otra ventana: con una notificación de Windows y con el
 * icono parpadeando en la barra de tareas, que se ve aunque esté puesto «No molestar».
 */
export function useFinishNotice(queue: QueueView, enabled: boolean) {
  const busy = isBusy(queue);
  const wasBusy = useRef(false);

  useEffect(() => {
    const finished = wasBusy.current && !busy;
    wasBusy.current = busy;
    const notice = noticeFor(queue);
    if (!finished || !enabled || !notice) return;
    alertIfAway(notice).catch((err) => warn(`No se pudo avisar: ${err}`));
  }, [busy, enabled, queue]);
}

type Notice = { title: string; body: string };

function noticeFor(queue: QueueView): Notice | null {
  const { done, failed } = queue;
  const [first] = [...done, ...failed];
  if (!first) return null; // se canceló todo
  if (done.length + failed.length > 1) return { title: batchTitle(queue), body: "Los tienes en la biblioteca de Bobina." };
  return { title: done.length ? doneText(done[0]) : "No se pudo guardar", body: first.video.title };
}

async function alertIfAway(notice: Notice) {
  if (await isInFront()) return;
  await getCurrentWindow().requestUserAttention(UserAttentionType.Informational);
  if ((await isPermissionGranted()) || (await requestPermission()) === "granted") sendNotification(notice);
}
