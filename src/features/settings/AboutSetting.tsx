import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { APP_NAME } from "../../brand";
import { Setting } from "./SettingsView";

/** Versión instalada. */
export function AboutSetting() {
  const [version, setVersion] = useState("");
  useEffect(() => void getVersion().then(setVersion), []);
  return <Setting title={`${APP_NAME} ${version}`} detail="Programa gratuito y de código abierto" />;
}
