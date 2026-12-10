import { line, project, wrap, type Vec } from './math.ts';

export interface NetCamera { azimuth: number; elevation: number; roll?: number }
export const DEFAULT_NET_CAMERA: NetCamera = { azimuth: -15, elevation: 25 };
/** Orthographic camera for east/north/down coordinates; north starts toward the back. */
export function view3d([east, north, down]: Vec, camera: NetCamera): [number, number] {
  const yaw = camera.azimuth * Math.PI / 180, tilt = camera.elevation * Math.PI / 180;
  const x = east * Math.cos(yaw) - north * Math.sin(yaw);
  const back = east * Math.sin(yaw) + north * Math.cos(yaw);
  const y = -back * Math.sin(tilt) + down * Math.cos(tilt);
  const roll = (camera.roll ?? 0) * Math.PI / 180;
  return [300 + 235 * (x * Math.cos(roll) - y * Math.sin(roll)),
    285 + 235 * (x * Math.sin(roll) + y * Math.cos(roll))];
}
/** The upper disk remains the same Schmidt projection used by the 2D view. */
export function diskPoint(vector: Vec): Vec {
  const [x, y] = project(vector);
  return [x, -y, 0];
}
export function path3d(vectors: Vec[], camera: NetCamera): string {
  return vectors.map((v, i) => `${i ? 'L' : 'M'}${view3d(v, camera).join(',')}`).join(' ');
}

/** Wrap rather than clamp: crossing a pole or completing a turn never stops rotation. */
export function rotateCamera(camera: NetCamera, yaw: number, pitch: number, roll = 0): NetCamera {
  return { azimuth: wrap(camera.azimuth + yaw), elevation: wrap(camera.elevation + pitch), roll: wrap((camera.roll ?? 0) + roll) };
}

const hemisphere = Array.from({length: 19}, (_, p) =>
  Array.from({length: 72}, (_, t) => line(t * 5, p * 5))).flat();
/** Convex outline of the projected hemisphere, valid from above, below and edge-on. */
export function hemisphereOutline(camera: NetCamera): string {
  const points = hemisphere.map(v => view3d(v, camera)).sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  type Point = [number,number];
  const turn = (a:Point,b:Point,c:Point) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const half = (rows:Point[]) => {
    const hull:Point[]=[];
    for(const point of rows){
      while(hull.length>=2 && turn(hull[hull.length-2],hull[hull.length-1],point)<=0) hull.pop();
      hull.push(point);
    }
    return hull.slice(0,-1);
  };
  return [...half(points),...half([...points].reverse())].map((p,i)=>`${i?'L':'M'}${p.join(',')}`).join(' ')+' Z';
}
