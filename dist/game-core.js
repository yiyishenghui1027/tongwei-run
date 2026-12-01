(function (root) {
  'use strict';
  function createState(width = 1100, random = Math.random) {
    return { mode: 'ready', width, ground: 310, x: Math.min(150, width * .19), y: 0, vy: 0,
      ducking: false, holdingJump: false, jumpTime: 0, time: 0, distance: 0, score: 0,
      speed: 340, spawnIn: 1.7, obstacles: [], passed: 0, random, nextId: 0, lastMilestone: 0, events: [] };
  }
  function start(s) {
    Object.assign(s, {mode:'running', y:0, vy:0, ducking:false, holdingJump:false, jumpTime:0,
      time:0, distance:0, score:0, speed:340, spawnIn:1.7, obstacles:[], passed:0, lastMilestone:0, events:[]});
  }
  function jump(s) {
    if (s.mode !== 'running') return false;
    if (s.y <= .5 && s.vy <= 0) { s.y = .1; s.vy = 610; s.jumpTime = 0; s.holdingJump = true; s.ducking = false; s.events.push('jump'); return true; }
    return false;
  }
  function releaseJump(s) { s.holdingJump = false; }
  function duck(s, value) { s.ducking = value; if(value) s.holdingJump = false; }
  function playerBox(s) {
    return s.ducking && s.y < 1 ? {x:s.x-23, y:s.ground-48, w:52, h:46}
      : {x:s.x-18, y:s.ground-s.y-95, w:36, h:91};
  }
  function obstacleBox(s, o) {
    return o.type === 'bird' ? {x:o.x+5,y:s.ground-o.alt-10,w:o.w-10,h:20}
      : {x:o.x+5,y:s.ground-o.h+5,w:o.w-10,h:o.h-7};
  }
  function overlaps(a,b) {return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;}
  function step(s, dt) {
    s.events = [];
    if(s.mode !== 'running') return;
    dt = Math.max(0, Math.min(dt,.04));
    s.time += dt;
    s.speed = Math.min(650, 340+s.distance*.018);
    const sizeFactor = Math.max(.66, Math.min(1,s.width/1000));
    const advance = s.speed*sizeFactor*dt;
    s.distance += advance; s.score = Math.floor(s.distance/10);
    if(s.y > 0 || s.vy > 0) {
      s.jumpTime += dt;
      const gravity = s.ducking ? 3500 : s.holdingJump && s.jumpTime < .18 && s.vy > 0 ? 1100 : 1950;
      s.vy -= gravity*dt; s.y += s.vy*dt;
      if(s.y <= 0) {s.y=0; s.vy=0; s.events.push('land');}
    }
    s.spawnIn -= dt;
    if(s.spawnIn <= 0) {
      const bird = s.score >= 180 && s.random() < .3;
      const cluster = !bird && s.score >= 80 && s.random() < .3;
      const o = {id:s.nextId++,type:bird?'bird':'cactus',x:s.width+40,w:bird?48:cluster?60:31,
        h:bird?26:45+s.random()*18,alt:bird?79:0,cluster,phase:s.random()*6,passed:false};
      s.obstacles.push(o);
      s.spawnIn = (1.0+s.random()*.65) + o.w/(s.speed*sizeFactor);
    }
    for(const o of s.obstacles) {
      o.x -= advance;
      if(!o.passed && o.x+o.w < s.x-25) {o.passed=true;s.passed++;s.events.push('pass');}
      if(overlaps(playerBox(s),obstacleBox(s,o))) {s.mode='over';s.events.push('crash');break;}
    }
    s.obstacles = s.obstacles.filter(o=>o.x+o.w > -30);
    const milestone = Math.floor(s.score/100);
    if(milestone > s.lastMilestone && s.mode === 'running') {s.lastMilestone=milestone;s.events.push('milestone');}
  }
  const api={createState,start,jump,releaseJump,duck,step,playerBox,obstacleBox,overlaps};
  root.RunnerCore=api;
  if(typeof module !== 'undefined') module.exports=api;
})(globalThis);
