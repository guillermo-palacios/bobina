import { useCallback, useEffect, useState, type ReactNode } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { Deck } from "./components/deck/Deck";
import { Sidebar, type Section } from "./components/layout/Sidebar";
import { TitleBar } from "./components/layout/TitleBar";
import { LinkPanel, SearchingPanel } from "./features/compose/LinkPanel";
import { ListView } from "./features/compose/ListView";
import { TrimPanel } from "./features/compose/TrimPanel";
import { useCompose } from "./features/compose/useCompose";
import { useCopiedLink } from "./features/compose/useCopiedLink";
import { VideoPanel } from "./features/compose/VideoPanel";
import { setupPercent, SetupPanel, SetupScreen, type SettingUp } from "./features/engine/SetupPanel";
import { useEngineStatus } from "./features/engine/useEngineStatus";
import { LibraryView } from "./features/library/LibraryView";
import { clearFinished, enqueue, type NewItem } from "./features/queue/api";
import { CloseDialog } from "./features/queue/CloseDialog";
import { PreviewScreen, QueueScreen, SearchingScreen } from "./features/queue/DeckScreen";
import { MiniDeck } from "./features/queue/MiniDeck";
import { isBusy, type QueueView } from "./features/queue/queue";
import { useFinishNotice } from "./features/queue/useFinishNotice";
import { useQueue } from "./features/queue/useQueue";
import { WaitingHint } from "./features/queue/WaitingHint";
import { SettingsView } from "./features/settings/SettingsView";
import { useDestination } from "./features/settings/useDestination";
import { useSettings } from "./features/settings/useSettings";
import { AboutSetting } from "./features/update/AboutSetting";
import { UpdateHint } from "./features/update/UpdateHint";
import { useUpdate } from "./features/update/useUpdate";
import type { MediaFormat } from "./lib/media";

export function App() {
  const { settings, theme, change } = useSettings();
  const engine = useEngineStatus();
  const queue = useQueue();
  const { folder, chooseFolder } = useDestination();
  const { text, compose, setCompose, search, paste, type, reset } = useCompose(settings.quality);
  const [section, setSection] = useState<Section>("download");
  const busy = isBusy(queue);
  const { update, check, install } = useUpdate(busy);
  useFinishNotice(queue, settings.notify);

  const ready = engine?.state === "ready";
  const settingUp: SettingUp | null = engine?.state === "installing" || engine?.state === "failed" ? engine : null;
  const visibleSection = ready ? section : "download";
  const showsDeck = visibleSection === "download" && compose.step !== "list";
  const awaitingLink = ready && showsDeck && compose.step === "idle";
  const copied = useCopiedLink(awaitingLink && !text);

  // Ctrl+V funciona en cualquier parte, no solo dentro del campo.
  useEffect(() => {
    if (!ready) return;
    const onPaste = (event: ClipboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      const pasted = event.clipboardData?.getData("text");
      if (!pasted) return;
      setSection("download");
      void search(pasted);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [ready, search]);

  const save = useCallback(
    (format: MediaFormat) => {
      let items: NewItem[] = [];
      if (compose.step === "video") {
        items = [{ video: compose.video, format, quality: compose.quality, clip: compose.clip }];
      } else if (compose.step === "list") {
        items = compose.videos
          .filter((_, index) => compose.chosen.has(index))
          .map((video) => ({ video, format, quality: settings.quality, clip: null }));
      }
      if (!folder || items.length === 0) return;
      enqueue(items, folder.path).then(reset, (err) => logError(`No se pudo añadir a la cola: ${err}`));
    },
    [compose, folder, reset, settings.quality],
  );

  const openLibrary = () => {
    setSection("library");
    void clearFinished();
  };

  // Bajar de internet no cansa al ordenador; preguntar a YouTube, unir y convertir, sí.
  const stage = queue.active?.state.progress.stage;
  const asking = compose.step === "searching" || (compose.step === "video" && compose.checking);
  const isWorkingHard = asking || (stage !== undefined && stage !== "downloading");

  const screen = settingUp ? (
    <SetupScreen status={settingUp} />
  ) : compose.step === "searching" ? (
    <SearchingScreen />
  ) : compose.step === "video" ? (
    <PreviewScreen video={compose.video} active={queue.active} />
  ) : (
    <QueueScreen queue={queue} folder={folder?.label ?? "tu carpeta"} onOpenLibrary={openLibrary} />
  );

  const about = <AboutSetting update={update} busy={busy} onCheck={() => void check()} onInstall={() => void install()} />;
  let content: ReactNode;
  if (settingUp) {
    content = <SetupPanel status={settingUp} />;
  } else if (!ready) {
    content = <div className="panel" />;
  } else if (visibleSection === "library") {
    content = <LibraryView />;
  } else if (visibleSection === "settings") {
    content = (
      <SettingsView settings={settings} onChange={change} folder={folder} onChooseFolder={() => void chooseFolder()} about={about} />
    );
  } else if (compose.step === "idle") {
    let hint = (
      <p className="soft">
        En YouTube, pulsa <b>Compartir</b> y luego <b>Copiar</b>. Después vuelve aquí y pulsa <b>Pegar</b>.
      </p>
    );
    if (queue.waiting.length > 0) hint = <WaitingHint waiting={queue.waiting} />;
    else if (!busy && (update.step === "available" || update.step === "installing")) {
      hint = <UpdateHint update={update} onInstall={() => void install()} />;
    } else if (copied) {
      hint = (
        <p className="soft">
          Ya tienes un enlace copiado: pulsa <b>Pegar</b>.
        </p>
      );
    }
    content = (
      <LinkPanel text={text} problem={compose.problem} hint={hint} onType={type} onSearch={(link) => void search(link)} onPaste={() => void paste()} />
    );
  } else if (compose.step === "searching") {
    content = <SearchingPanel onCancel={reset} />;
  } else if (compose.step === "list") {
    content = <ListView step={compose} onChange={setCompose} onSave={save} onReset={reset} />;
  } else if (compose.trimming) {
    content = <TrimPanel step={compose} onDone={(clip) => setCompose({ ...compose, clip, trimming: false })} />;
  } else {
    content = (
      <VideoPanel step={compose} folder={folder} onChange={setCompose} onChooseFolder={() => void chooseFolder()} onSave={save} onReset={reset} />
    );
  }

  return (
    <div className="frame">
      <TitleBar />
      <Sidebar section={visibleSection} disabled={!ready} onChange={setSection} />
      <main className="sheet">
        <Deck {...deckMotion(settingUp, queue, compose.step !== "idle")} light={isWorkingHard} theme={theme} hidden={!showsDeck}>
          {screen}
        </Deck>
        {content}
        {!showsDeck && <MiniDeck queue={queue} onOpen={() => setSection("download")} />}
      </main>
      <CloseDialog />
    </div>
  );
}

/** Cuánta cinta ha pasado y si está girando. Con otro enlace a la vista (`composing`), vuelve al principio. */
function deckMotion(settingUp: SettingUp | null, queue: QueueView, composing: boolean): { progress: number; running: boolean } {
  if (settingUp) {
    return settingUp.state === "installing" ? { progress: (setupPercent(settingUp) ?? 0) / 100, running: true } : { progress: 0, running: false };
  }
  const stage = queue.active?.state.progress;
  if (stage?.stage === "downloading") return { progress: stage.percent / 100, running: true };
  if (stage) return { progress: stage.stage === "starting" || stage.stage === "updating" ? 0 : 1, running: true };
  const busy = isBusy(queue);
  return { progress: queue.done.length > 0 && !busy && !composing ? 1 : 0, running: busy };
}
