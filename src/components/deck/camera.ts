import type { PerspectiveCamera } from "three";
import { cameraDistance, VIEW_ANGLE, VIEW_CENTER_Y, VIEW_TILT } from "./layout";

/** Coloca la cámara como la describe `layout.ts`. */
export function aimCamera(camera: PerspectiveCamera, aspect: number) {
  const distance = cameraDistance();
  camera.fov = VIEW_ANGLE;
  camera.near = 150;
  camera.far = 480;
  camera.aspect = aspect;
  camera.position.set(0, VIEW_CENTER_Y - Math.sin(VIEW_TILT) * distance, Math.cos(VIEW_TILT) * distance);
  camera.lookAt(0, VIEW_CENTER_Y, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
