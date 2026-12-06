import { project, type Vec } from './math.ts';

export interface NetCamera { azimuth: number; elevation: number }
export const DEFAULT_NET_CAMERA: NetCamera = { azimuth: -15, elevation: 25 };
/** Orthographic camera for east/north/down coordinates; north starts toward the back. */
export function view3d([east, north, down]: Vec, camera: NetCamera): [number, number] {
  const yaw = camera.azimuth * Math.PI / 180, tilt = camera.elevation * Math.PI / 180;
  const x = east * Math.cos(yaw) - north * Math.sin(yaw);
  const back = east * Math.sin(yaw) + north * Math.cos(yaw);
  return [300 + 245 * x, 260 + 245 * (-back * Math.sin(tilt) + down * Math.cos(tilt))];
}
/** The upper disk remains the same Schmidt projection used by the 2D view. */
export function diskPoint(vector: Vec): Vec {
  const [x, y] = project(vector);
  return [x, -y, 0];
}
export function path3d(vectors: Vec[], camera: NetCamera): string {
  return vectors.map((v, i) => `${i ? 'L' : 'M'}${view3d(v, camera).join(',')}`).join(' ');
}
