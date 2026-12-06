import test from 'node:test';
import assert from 'node:assert/strict';
import { diskPoint, view3d, DEFAULT_NET_CAMERA, path3d } from '../src/lib/stereonet/view3d.ts';
import { line, pole, greatCircle, dot, project } from '../src/lib/stereonet/math.ts';
test('3D axes preserve east, north and down rather than mirroring structural data', () => {
 const camera={azimuth:0,elevation:30};
 const center=view3d([0,0,0],camera);
 assert.ok(view3d(line(90,0),camera)[0]>center[0]);
 assert.ok(view3d(line(0,0),camera)[1]<center[1]);
 assert.ok(view3d(line(0,90),camera)[1]>center[1]);
});
test('upper disk exactly matches existing equal-area projection for lines and poles', () => {
 for(const vector of [line(0,0),line(135,40),line(270,90),pole(211,37.2)]){
  const p=project(vector),d=diskPoint(vector);
  assert.deepEqual(d,[p[0],-p[1],0]);
 }
});
test('3D plane traces remain perpendicular to their poles and within lower hemisphere', () => {
 for(const [strike,dip] of [[211,37.2],[0,0],[90,90],[359,45]]){
  for(const v of greatCircle(strike,dip)){
   assert.ok(Math.abs(dot(v,pole(strike,dip)))<1e-10);
   assert.ok(v[2]>=-1e-10);
  }
 }
});
test('rotating the camera changes the scene without changing measurement vectors', () => {
 const vectors=greatCircle(211,37.2),before=structuredClone(vectors);
 const a=path3d(vectors,DEFAULT_NET_CAMERA),b=path3d(vectors,{azimuth:90,elevation:70});
 assert.notEqual(a,b);assert.deepEqual(vectors,before);
 assert.ok(!/NaN|Infinity/.test(a+b));
});
