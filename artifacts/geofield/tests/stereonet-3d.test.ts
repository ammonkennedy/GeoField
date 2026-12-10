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

test('camera rotates through both poles and full turns without a cutoff', async () => {
 const {rotateCamera}=await import('../src/lib/stereonet/view3d.ts');
 assert.equal(rotateCamera({azimuth:0,elevation:75},0,30).elevation,105);
 assert.equal(rotateCamera({azimuth:0,elevation:10},0,-30).elevation,340);
 const camera={azimuth:31,elevation:25,roll:17},v=line(110,55);
 for(const change of [[360,0,0],[0,360,0],[0,0,360],[-720,1080,-360]]){
  const p=view3d(v,rotateCamera(camera,...change as [number,number,number]));
  const original=view3d(v,camera);
  assert.ok(Math.hypot(p[0]-original[0],p[1]-original[1])<1e-9);
 }
 const a=view3d(v,rotateCamera(camera,0,64.999)),b=view3d(v,rotateCamera(camera,0,65.001));
 assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.1);
});
test('hemisphere outline and cardinal labels remain finite and within frame at all orientations', async () => {
 const {hemisphereOutline}=await import('../src/lib/stereonet/view3d.ts');
 for(let elevation=0;elevation<360;elevation+=30){
  for(let roll=0;roll<360;roll+=45){
   const camera={azimuth:123,elevation,roll};
   const outline=hemisphereOutline(camera);
   assert.ok(outline.startsWith('M')&&outline.endsWith(' Z'));
   assert.ok(!/NaN|Infinity/.test(outline));
   for(let i=0;i<4;i++){
    const p=view3d(line(i*90,0).map(n=>n*1.1) as [number,number,number],camera);
    assert.ok(p[0]>15&&p[0]<585&&p[1]>15&&p[1]<550);
   }
  }
 }
});
