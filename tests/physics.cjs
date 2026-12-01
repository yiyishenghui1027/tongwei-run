const assert = require('node:assert/strict');
const C = require('../dist/game-core.js');
const fresh = (width=1100) => {const s=C.createState(width,()=>.5);C.start(s);s.spawnIn=1e6;return s;};
function simulateJump(hold) {
  const s=fresh();C.jump(s);if(!hold)C.releaseJump(s);let height=0,frames=0;
  do {C.step(s,1/120);height=Math.max(height,s.y);frames++;} while(s.y>0&&frames<300);
  assert.equal(s.y,0);assert.equal(s.vy,0);assert.ok(frames<300,'Runner must land');return height;
}
const short=simulateJump(false),long=simulateJump(true);
assert.ok(long>short+25,'Holding jump must clear more height than tapping');
assert.ok(short>70,'A tap must clear a normal cactus');
{
  const s=fresh();C.jump(s);const velocity=s.vy;assert.equal(C.jump(s),false);assert.equal(s.vy,velocity,'No double jump');
  for(let i=0;i<15;i++)C.step(s,1/120);C.duck(s,true);for(let i=0;i<120;i++)C.step(s,1/120);assert.equal(s.y,0,'Fast fall lands');
}
{
  const s=fresh();s.obstacles=[{x:s.x-10,w:31,h:55,type:'cactus'}];C.step(s,.01);assert.equal(s.mode,'over','Cactus collision ends run');
  C.start(s);assert.equal(s.obstacles.length,0);assert.equal(s.score,0);assert.equal(s.mode,'running','Restart clears old run');
}
{
  const standing=fresh();standing.obstacles=[{x:standing.x-18,w:48,h:26,type:'bird',alt:79}];C.step(standing,.01);assert.equal(standing.mode,'over','Standing hits bird');
  const ducking=fresh();C.duck(ducking,true);ducking.obstacles=[{x:ducking.x-18,w:48,h:26,type:'bird',alt:79}];C.step(ducking,.01);assert.equal(ducking.mode,'running','Ducking clears bird');
}
{
  const s=fresh();s.mode='paused';C.step(s,1);assert.equal(s.distance,0,'Paused game does not advance');
  s.mode='running';s.distance=999;C.step(s,.02);assert.equal(s.lastMilestone,1);assert.ok(s.events.includes('milestone'));
  C.step(s,.02);assert.ok(!s.events.includes('milestone'),'Milestone fires once');
}
for(const width of [560,1100]) {
  const s=fresh(width);s.spawnIn=0;C.step(s,.01);assert.equal(s.obstacles.length,1,'Obstacle spawns');
  assert.ok(s.obstacles[0].x>s.x+200,'Obstacles spawn with reaction room');
  s.spawnIn=1e6;s.obstacles=[{x:s.x-100,w:31,h:55,type:'cactus',passed:false}];C.step(s,.01);assert.equal(s.passed,1,'Passed obstacle counted');
  s.obstacles=[];for(let i=0;i<20000;i++)C.step(s,.04);assert.ok(s.speed<=650,'Speed is capped');
}
console.log(`Physics checks passed. Tap height: ${short.toFixed(1)}px; hold height: ${long.toFixed(1)}px.`);
