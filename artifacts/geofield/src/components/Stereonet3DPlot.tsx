import { useMemo, useRef } from 'react';
import { greatCircle, line, smallCircle, type Vec } from '@/lib/stereonet/math';
import { measurementVector, type NetMeasurement, type Stereonet } from '@/lib/stereonet/model';
import { DEFAULT_NET_CAMERA, diskPoint, hemisphereOutline, path3d, rotateCamera, view3d, type NetCamera } from '@/lib/stereonet/view3d';
import { Button } from '@/components/ui/button';

export function Stereonet3DPlot({ net, items, cylindricalFit, svgRef, camera, onCameraChange }: {
  net: Stereonet; items: NetMeasurement[];
  cylindricalFit?: Vec[];
  svgRef: React.RefObject<SVGSVGElement | null>;
  camera: NetCamera; onCameraChange: (camera: NetCamera) => void;
}) {
  const drag = useRef<{ id: number; x: number; y: number; camera: NetCamera; roll: boolean } | null>(null);
  const pointers = useRef(new Map<number, {x:number;y:number}>());
  const twist = useRef<{angle:number;camera:NetCamera} | null>(null);
  const pointerAngle = () => {
    const [a,b] = [...pointers.current.values()];
    return a && b ? Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI : null;
  };
  const grid = useMemo(() => [
    ...Array.from({ length: 17 }, (_, i) => greatCircle(i < 9 ? 0 : 180, i < 9 ? (i + 1) * 10 : (i - 8) * 10)),
    ...Array.from({ length: 17 }, (_, i) => smallCircle((i + 1) * 10)),
  ], []);
  const mesh = useMemo(() => [
    ...Array.from({ length: 18 }, (_, i) => Array.from({ length: 46 }, (_, j) => line(i * 20, j * 2))),
    ...Array.from({ length: 8 }, (_, i) => Array.from({ length: 73 }, (_, j) => line(j * 5, (i + 1) * 10))),
  ], []);
  const rim = Array.from({ length: 73 }, (_, i) => line(i * 5, 0));
  const center = view3d([0, 0, 0], camera);
  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (drag.current?.id === e.pointerId) drag.current = null;
    twist.current = null;
    const remaining = [...pointers.current.entries()][0];
    if (remaining) drag.current = {id:remaining[0],...remaining[1],camera,roll:false};
  };
  const groups = new Map(net.groups.map(g => [g.id, g]));
  const underside = Math.sin(camera.elevation * Math.PI / 180) < 0;
  const disk = <g>
      <path d={path3d(rim, camera) + ' Z'} fill="#f1f5f9" fillOpacity="0.65" stroke="#64748b" strokeWidth="1.1" />
      {net.grid && <g stroke="#bac7d6" strokeWidth="0.55" fill="none">
        {grid.map((v, i) => <path key={i} d={path3d(v.map(diskPoint), camera)} />)}
      </g>}
      {net.display === 'poles' && cylindricalFit && (
        <path d={path3d(cylindricalFit.map(diskPoint), camera)} stroke="#172033" strokeWidth="2" fill="none" aria-label="Cylindrical Best Fit" />
      )}
      {items.map(m => {
        const color = groups.get(m.groupId)?.color ?? '#1675e8';
        const [x,y] = view3d(diskPoint(measurementVector(m)), camera);
        return <g key={m.id}>
          {m.kind === 'plane' && net.display !== 'poles' && <path d={path3d(greatCircle(m.azimuth, m.inclination).map(diskPoint), camera)} stroke={color} strokeWidth="1" fill="none" opacity="0.7" />}
          {(m.kind === 'line' || net.display !== 'planes') && <circle cx={x} cy={y} r="2.5" fill={color} stroke="white" strokeWidth="0.6" />}
        </g>;
      })}
  </g>;
  return <div className="space-y-2">
    <svg ref={svgRef} viewBox="0 0 600 600" xmlns="http://www.w3.org/2000/svg"
      data-net-view="3d" className="mx-auto w-full max-w-2xl rounded-xl bg-white"
      style={{ touchAction: 'none', cursor: 'grab' }} role="img" tabIndex={0}
      aria-label={`${net.name}, 3D lower hemisphere. Drag or use arrow keys to rotate. Twist with two fingers or hold Shift to roll.`}
      onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const horizontal = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
        onCameraChange(rotateCamera(camera, e.shiftKey ? 0 : horizontal, e.key === 'ArrowUp' ? 5 : e.key === 'ArrowDown' ? -5 : 0, e.shiftKey ? horizontal : 0));
      }}
      onPointerDown={e => {
        if (e.button !== 0 || pointers.current.size >= 2) return;
        pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
        const angle = pointerAngle();
        if (angle !== null) { twist.current = {angle,camera}; drag.current = null; }
        else drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, camera, roll:e.shiftKey };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
        const angle = pointerAngle();
        if (twist.current && angle !== null) {
          onCameraChange(rotateCamera(twist.current.camera,0,0,angle-twist.current.angle));
          return;
        }
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = (e.clientX-start.x)*.4, dy = -(e.clientY-start.y)*.25;
        onCameraChange(rotateCamera(start.camera,start.roll?0:dx,start.roll?0:dy,start.roll?dx:0));
      }} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
      <rect width="600" height="600" fill="white" />
      {/* A translucent hemisphere makes the interior vectors visible from every angle. */}
      <path d={hemisphereOutline(camera)} fill="#dce6ef" fillOpacity="0.45" />
      {underside && disk}
      <g fill="none" stroke="#c1cbd6" strokeWidth="0.6">
        {net.grid && mesh.map((v, i) => <path key={i} d={path3d(v, camera)} />)}
      </g>
      {net.display === 'poles' && cylindricalFit && (
        <path d={path3d(cylindricalFit, camera)} stroke="#172033" strokeWidth="2" fill="none" />
      )}
      {items.map(m => {
        const color = groups.get(m.groupId)?.color ?? '#1675e8';
        const endpoint = view3d(measurementVector(m), camera);
        return <g key={m.id} data-measurement={m.id}>
          <title>{`${m.name || m.feature}: ${m.azimuth} / ${m.inclination}° (${net.north})`}</title>
          {m.kind === 'plane' && net.display !== 'poles' && <path d={path3d(greatCircle(m.azimuth, m.inclination), camera)} fill="none" stroke={color} strokeWidth="1.6" />}
          {(m.kind === 'line' || net.display !== 'planes') && <g stroke={color} fill={color}>
            <line x1={center[0]} y1={center[1]} x2={endpoint[0]} y2={endpoint[1]} strokeWidth="1.3" />
            <circle cx={endpoint[0]} cy={endpoint[1]} r="3" />
          </g>}
        </g>;
      })}
      {!underside && disk}
      <g fontFamily="Arial, sans-serif" fontSize="14" textAnchor="middle" fill="#172033">
        {(['N','E','S','W'] as const).map((label,i) => {
          const v = line(i * 90, 0).map(n => n * 1.1) as Vec;
          const [x,y] = view3d(v,camera);
          return <text key={label} x={x} y={y + 5}>{label}</text>;
        })}
        <text x="300" y="570" fontSize="12">3D lower hemisphere · {net.north} north</text>
      </g>
    </svg>
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>Drag to rotate freely. Twist with two fingers or Shift-drag to roll.</span>
      <Button variant="outline" size="sm" onClick={() => onCameraChange(DEFAULT_NET_CAMERA)}>Reset view</Button>
    </div>
  </div>;
}
