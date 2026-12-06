import test from 'node:test';
import assert from 'node:assert/strict';
import { histogram, correlation } from '../src/lib/figure-statistics.ts';
import { numericExtent, coordinateBounds } from '../src/lib/numeric-extent.ts';

test('large figures and map extents avoid argument-count overflow without dropping data', () => {
 const count = 250_000;
 const values = Array.from({length:count}, (_, i) => i);
 assert.deepEqual(numericExtent(values), [0,count-1]);
 const bins=histogram(values,20);
 assert.equal(bins.reduce((total,bin)=>total+bin.count,0),count);
 assert.equal(bins[0].lower,0); assert.equal(bins.at(-1)!.upper,count-1);
 const records=values.map(x=>({x,y:2*x}));
 const result=correlation(records,'x','y');
 assert.equal(result.n,count); assert.ok(Math.abs(result.r!-1)<1e-12);
 function* coordinates(): Generator<[number,number]> {
  for(let i=0;i<count;i++) yield [i%360-180,i%180-90];
 }
 assert.deepEqual(coordinateBounds(coordinates()),[[-180,-90],[179,89]]);
});
