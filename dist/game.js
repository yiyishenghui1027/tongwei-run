(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas=$('game'), ctx=canvas.getContext('2d'), shell=document.querySelector('.game-shell');
  const C=window.RunnerCore;
  const state=C.createState();
  let worldW=1100, worldH=402, clock=0, last=0, lastDraw=0, soundEnabled=true, audio, best=0, jumpPointer=null, duckPointer=null, jumpKeyHeld=false;
  let particles=[], milestoneTimer=0, shake=0, bestAtStart=0, newRecordShown=false;
  let characterReady=false, characterFailed=false, sceneDirty=true, posterQueued=false;
  try {best=Math.max(0,Number(localStorage.getItem('tongwei-run-best'))||0);soundEnabled=localStorage.getItem('tongwei-run-muted')!=='1';} catch {}
  const music=$('backgroundMusic');music.volume=.4;
  const wechat=/MicroMessenger/i.test(window.navigator?.userAgent||'');
  let musicBlocked=false;
  const head=$('portraitSource'), headSprites=new Map(), portraitData=head.getAttribute('src');
  async function prepareCharacter(){
    if(characterReady||!head.naturalWidth)return;
    try {if(head.decode)await head.decode();} catch {}
    for(const [w,h] of [[58,64],[44,48]]){
      try {
        const sprite=document.createElement('canvas');sprite.width=w*3;sprite.height=h*3;
        const spriteCtx=sprite.getContext('2d');
        if(spriteCtx){spriteCtx.imageSmoothingQuality='high';spriteCtx.drawImage(head,0,0,sprite.width,sprite.height);headSprites.set(w,sprite);}
      }catch{}
    }
    characterReady=true;characterFailed=false;sceneDirty=true;
    $('startButton').disabled=false;$('startLabel').textContent='开始奔跑';
    $('statusText').textContent='起跑线已就位，就等你啦';
  }
  head.onload=prepareCharacter;
  head.onerror=()=>{
    characterFailed=true;$('startButton').disabled=false;$('startLabel').textContent='重试角色加载';
    $('statusText').textContent='角色还没准备好，点击重试';
  };
  if(head.complete&&head.naturalWidth)prepareCharacter();
  const palette={ink:'#2c3941',orange:'#ed7145',faint:'#e4e9ec',cloud:'#dce3e7',sand:'#cdd5db'};

  function resize(){
    const r=canvas.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const width=Math.round(r.width*dpr),height=Math.round(r.height*dpr);
    if(canvas.width!==width)canvas.width=width;if(canvas.height!==height)canvas.height=height;
    worldW=Math.max(560,r.width);worldH=402;
    state.width=worldW;state.x=Math.min(150,worldW*.19);state.ground=310;
    sceneDirty=true;
  }
  new ResizeObserver(resize).observe(canvas);resize();
  function padded(n){return Math.floor(n).toString().padStart(5,'0');}
  const scoreText=$('score').firstChild;
  function updateScore(){
    const score=padded(state.score),record=padded(best);
    if(scoreText.nodeValue!==score)scoreText.nodeValue=score;
    if($('best').textContent!==record)$('best').textContent=record;
  }
  updateScore();
  function syncSoundButton(){
    $('soundButton').classList.toggle('sound-on',soundEnabled);
    const label=musicBlocked&&soundEnabled?'点击恢复背景音乐':soundEnabled?'关闭背景音乐和音效':'开启背景音乐和音效';
    $('soundButton').setAttribute('aria-label',label);$('soundButton').title=label;
    $('soundButton').setAttribute('aria-pressed',String(soundEnabled));
  }
  syncSoundButton();
  function shouldPlayMusic(){
    return soundEnabled&&!document.hidden&&(state.mode==='running'||state.mode==='over');
  }
  // Download once; playback and effects share a single audio context.
  let musicBuffer=null, musicSource=null, musicLoading=null, musicOffset=0, musicStarted=0;
  let mediaFallback=wechat, musicGain=null, resumePending=false;
  function audioContext(){
    if(!audio){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return null;
      audio=new Context({sampleRate:24000});
      audio.addEventListener('statechange',()=>{
        if(audio.state==='running')playMusic();
        else if(shouldPlayMusic())resumeAudio();
      });
    }
    return audio;
  }
  function resumeAudio(){
    if(!audio||audio.state==='running'||audio.state==='closed'||resumePending)return;
    resumePending=true;
    Promise.resolve(audio.resume()).catch(()=>{}).finally(()=>{resumePending=false;});
  }
  function musicNeedsGesture(error){
    if(error?.name==='AbortError'||!shouldPlayMusic())return;
    musicBlocked=true;syncSoundButton();
    $('statusText').textContent='音乐未启动，点右上角声音按钮重试';
  }
  function playMediaFallback(){
    if(!music.paused&&!music.error)return;
    try{
      music.preload='auto';
      if(music.error)music.load();
      // Keep play() directly inside the tap, including in WeChat's webview.
      const playing=music.play();
      if(playing&&playing.then){
        playing.then(()=>{
          musicBlocked=false;syncSoundButton();
          if(!shouldPlayMusic())music.pause();
        }).catch(musicNeedsGesture);
      }
    }catch(error){musicNeedsGesture(error);}
  }
  function playMusic(){
    if(!shouldPlayMusic())return;
    if(mediaFallback){playMediaFallback();return;}
    let context;
    try{context=audioContext();}catch{mediaFallback=true;}
    if(!context||mediaFallback){playMediaFallback();return;}
    resumeAudio();
    if(musicSource)return;
    if(!musicBuffer){
      if(!musicLoading){
        musicLoading=fetch(music.getAttribute('src'))
          .then(response=>{if(!response.ok)throw new Error('Music download failed');return response.arrayBuffer();})
          .then(bytes=>context.decodeAudioData(bytes))
          .then(buffer=>{musicBuffer=buffer;playMusic();})
          .catch(()=>{mediaFallback=true;if(shouldPlayMusic())playMediaFallback();})
          .finally(()=>{musicLoading=null;});
      }
      return;
    }
    musicGain ||= context.createGain();musicGain.gain.value=.4;
    const source=context.createBufferSource();source.buffer=musicBuffer;source.loop=true;
    source.connect(musicGain);musicGain.disconnect();musicGain.connect(context.destination);
    source.start(0,musicOffset%musicBuffer.duration);
    musicStarted=context.currentTime;musicSource=source;
  }
  function stopMusic(){
    music.pause();
    if(musicSource){
      musicOffset=(musicOffset+Math.max(0,audio.currentTime-musicStarted))%musicBuffer.duration;
      musicSource.stop();musicSource.disconnect();musicSource=null;
    }
  }
  // User gestures also recover contexts interrupted by calls or other apps.
  for(const event of ['pointerdown','touchend','click','keydown'])document.addEventListener(event,()=>{
    if(shouldPlayMusic())playMusic();
  },{capture:true,passive:true});
  document.addEventListener('WeixinJSBridgeReady',()=>{if(wechat)playMusic();});
  music.addEventListener('canplay',()=>{if(mediaFallback&&shouldPlayMusic())playMediaFallback();});
  music.addEventListener('pause',()=>{if(mediaFallback&&shouldPlayMusic())playMediaFallback();});
  function preparePoster(){
    if(posterQueued)return;posterQueued=true;
    const load=()=>{const poster=$('lossPoster');if(!poster.getAttribute('src'))poster.src=poster.dataset.src;};
    if(window.requestIdleCallback)window.requestIdleCallback(load,{timeout:1800});else setTimeout(load,600);
  }
  function beep(type){
    if(!soundEnabled||mediaFallback)return;
    try{
      if(!audioContext()||mediaFallback)return;resumeAudio();
      const oscillator=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
      const tones={jump:[390,630,.1,.045],land:[140,90,.045,.018],milestone:[660,1000,.22,.05],crash:[200,50,.25,.07]};
      const [a,b,d,v]=tones[type]||tones.jump;
      oscillator.type=type==='crash'?'sawtooth':'sine';oscillator.frequency.setValueAtTime(a,t);oscillator.frequency.exponentialRampToValueAtTime(b,t+d);
      gain.gain.setValueAtTime(v,t);gain.gain.exponentialRampToValueAtTime(.001,t+d);
      oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(t);oscillator.stop(t+d);
    }catch{}
  }
  function start(){
    if($('helpDialog').open)return;
    if(!characterReady){
      if(characterFailed){characterFailed=false;$('startButton').disabled=true;$('startLabel').textContent='准备角色中…';head.src=portraitData;}
      return;
    }
    if($('lossDialog').open)$('lossDialog').close();
    C.start(state);particles=[];shake=0;newRecordShown=false;bestAtStart=best;
    $('overlay').classList.add('hidden');shell.classList.remove('paused','game-over');
    $('pauseButton').disabled=false;$('pauseButton').setAttribute('aria-label','暂停游戏');
    $('speedLabel').parentElement.classList.add('active');
    $('statusText').textContent='保持微笑，前方一路好风景';$('sceneCaption').textContent='晴空万里 · 适合奔跑';
    $('milestone').classList.remove('show');sceneDirty=true;updateScore();playMusic();preparePoster();
  }
  function showOverlay(kicker,title,copy,button,hint){
    $('overlayKicker').textContent=kicker;$('overlayTitle').textContent=title;$('overlayCopy').textContent=copy;
    $('startLabel').textContent=button;$('spaceHint').innerHTML=hint;
    $('overlay').classList.remove('hidden');
  }
  function end(){
    C.releaseJump(state);C.duck(state,false);shake=.22;beep('crash');
    burst(state.x,state.ground-state.y-35,13,palette.orange);
    const isBest=state.score>bestAtStart;
    best=Math.max(best,state.score);try{localStorage.setItem('tongwei-run-best',String(best));}catch{}
    shell.classList.add('game-over');$('pauseButton').disabled=true;
    $('speedLabel').parentElement.classList.remove('active');$('speedLabel').textContent='休息一下';
    $('statusText').textContent=`已越过 ${state.passed} 个障碍，下次一定跑更远`;
    showOverlay(isBest?'A NEW PERSONAL BEST':'EVERY JUMP IS A NEW START',isBest?'新纪录，笑容加分！':'哎呀，小问题。',`这次跑了 ${state.score} 米。${isBest?'你又超越了自己。':'调整一下，快乐再出发。'}`,'再跑一次','按 <kbd>空格</kbd> 再来一次');
    $('lossScore').textContent=`本次跑了 ${state.score} 米 · 最佳 ${best} 米`;
    const poster=$('lossPoster');if(!poster.getAttribute('src'))poster.src=poster.dataset.src;
    if(!$('lossDialog').open)$('lossDialog').showModal();
    updateScore();
  }
  function pause(){
    if(state.mode==='running'){
      state.mode='paused';C.releaseJump(state);C.duck(state,false);shell.classList.add('paused');
      stopMusic();
      milestoneTimer=0;$('milestone').classList.remove('show');
      $('pauseButton').setAttribute('aria-label','继续游戏');$('speedLabel').textContent='已暂停';
      showOverlay('TAKE A LITTLE BREATHER','歇口气，再出发。','好风景会等你回来。','继续奔跑','按 <kbd>P</kbd> 或 <kbd>空格</kbd> 继续');
    }else if(state.mode==='paused'){
      state.mode='running';shell.classList.remove('paused');$('overlay').classList.add('hidden');$('pauseButton').setAttribute('aria-label','暂停游戏');
      sceneDirty=true;playMusic();
    }
  }
  function jumpAction(){
    if($('helpDialog').open)return;
    if(state.mode==='ready'||state.mode==='over'){start();return;}
    if(state.mode==='paused'){pause();return;}
    if(C.jump(state))beep('jump');
  }
  $('startButton').addEventListener('click',()=>state.mode==='paused'?pause():start());
  $('retryButton').addEventListener('click',start);
  $('closeLoss').addEventListener('click',()=>$('lossDialog').close());
  $('lossDialog').addEventListener('click',e=>{
    if(e.target!==$('lossDialog'))return;
    const r=e.target.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
  });
  $('pauseButton').addEventListener('click',pause);
  $('soundButton').addEventListener('click',()=>{
    if(musicBlocked&&soundEnabled){playMusic();return;}
    soundEnabled=!soundEnabled;syncSoundButton();
    try{localStorage.setItem('tongwei-run-muted',soundEnabled?'0':'1');}catch{}
    if(soundEnabled)playMusic();else{musicBlocked=false;stopMusic();}
  });
  $('helpButton').addEventListener('click',()=>{if(state.mode==='running')pause();$('helpDialog').showModal();});
  function closeHelp(){$('helpDialog').close();}
  $('closeHelp').addEventListener('click',closeHelp);$('gotIt').addEventListener('click',()=>{closeHelp();if(state.mode==='paused')pause();});
  $('helpDialog').addEventListener('click',e=>{if(e.target===$('helpDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeHelp();}});
  window.addEventListener('keydown',e=>{
    if($('helpDialog').open)return;
    if($('lossDialog').open){
      if(['Space','ArrowUp'].includes(e.code)){e.preventDefault();if(!e.repeat&&!jumpKeyHeld){jumpKeyHeld=true;start();}}
      return;
    }
    if(['Space','ArrowUp','ArrowDown','KeyP'].includes(e.code))e.preventDefault();
    if(['Space','ArrowUp'].includes(e.code)&&!e.repeat&&!jumpKeyHeld){jumpKeyHeld=true;jumpAction();}
    if(e.code==='ArrowDown'){C.duck(state,true);}
    if(e.code==='KeyP'&&!e.repeat)pause();
  });
  window.addEventListener('keyup',e=>{if(['Space','ArrowUp'].includes(e.code)){jumpKeyHeld=false;C.releaseJump(state);}if(e.code==='ArrowDown')C.duck(state,false);});
  function releaseControls(){jumpPointer=null;duckPointer=null;jumpKeyHeld=false;C.releaseJump(state);C.duck(state,false);}
  function pauseForPageExit(){
    releaseControls();
    if(state.mode==='running')pause();
    else stopMusic();
  }
  window.addEventListener('blur',releaseControls);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)pauseForPageExit();
    else playMusic();
  });
  window.addEventListener('pagehide',pauseForPageExit);
  window.addEventListener('pageshow',playMusic);
  window.addEventListener('online',playMusic);
  function preventNativeMenu(event){event.preventDefault();}
  for(const surface of [$('arena'),document.querySelector('.touch-controls')]){
    surface.addEventListener('contextmenu',preventNativeMenu);
    surface.addEventListener('selectstart',preventNativeMenu);
  }

  const releaseEvents=['pointerup','pointercancel','lostpointercapture'];
  function releaseJumpPointer(event){
    if(event.pointerId!==jumpPointer)return;
    jumpPointer=null;
    C.releaseJump(state);
  }
  for(const target of [canvas,$('jumpButton')]){
    target.addEventListener('pointerdown',event=>{
      if(event.button!==0||jumpPointer!==null)return;
      event.preventDefault();
      jumpPointer=event.pointerId;
      target.setPointerCapture(event.pointerId);
      jumpAction();
    });
    for(const type of releaseEvents)target.addEventListener(type,releaseJumpPointer);
  }
  const duckButton=$('duckButton');
  duckButton.addEventListener('pointerdown',event=>{
    if(event.button!==0||duckPointer!==null)return;
    event.preventDefault();
    duckPointer=event.pointerId;
    duckButton.setPointerCapture(event.pointerId);
    C.duck(state,true);
  });
  function releaseDuckPointer(event){
    if(event.pointerId!==duckPointer)return;
    duckPointer=null;
    C.duck(state,false);
  }
  for(const type of releaseEvents)duckButton.addEventListener(type,releaseDuckPointer);

  function line(points,color,width=1){ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.stroke();}
  function roundRect(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke();}}
  function cloud(x,y,scale=1){ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.beginPath();ctx.moveTo(0,13);ctx.bezierCurveTo(-6,5,1,-3,10,0);ctx.bezierCurveTo(14,-16,38,-15,43,0);ctx.bezierCurveTo(55,-5,66,3,62,13);ctx.closePath();ctx.strokeStyle=palette.cloud;ctx.lineWidth=1.2;ctx.stroke();ctx.restore();}
  function background(){
    const scroll=state.distance;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,worldW,worldH);
    ctx.fillStyle='#fff6ef';ctx.beginPath();ctx.arc(worldW*.83,126,32,0,Math.PI*2);ctx.fill();
    const cloudData=[[.11,134,.8],[.42,96,.7],[.69,164,1],[.94,89,.6]];
    cloudData.forEach(([x,y,z])=>cloud(((worldW*x-scroll*.08)%(worldW+120)+worldW+120)%(worldW+120)-60,y,z));
    ctx.strokeStyle='#e8edf0';ctx.lineWidth=1;
    const hills=[[.05,41],[.38,27],[.76,49],[1.1,34]];
    hills.forEach(([x,h])=>{const hx=((x*worldW-scroll*.035)%(worldW+240)+worldW+240)%(worldW+240)-120;ctx.beginPath();ctx.moveTo(hx-90,310);ctx.quadraticCurveTo(hx,310-h*1.7,hx+100,310);ctx.stroke();});
    // Tiny distant buildings give the open landscape a familiar urban edge.
    ctx.strokeStyle='#e8ecef';ctx.lineWidth=1;
    const bx=((worldW*.88-scroll*.025)%(worldW+160)+worldW+160)%(worldW+160);
    line([[bx-32,310],[bx-32,274],[bx-15,274],[bx-15,260],[bx+8,260],[bx+8,310]],'#e8ecef');
    line([[bx+8,310],[bx+8,284],[bx+32,284],[bx+32,310]],'#e8ecef');
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)ctx.strokeRect(bx-9+j*8,267+i*11,3,4);
    line([[0,310],[worldW,310]],'#bfc9d0',1.3);
    ctx.fillStyle='#fcfcfd';ctx.fillRect(0,311,worldW,91);
    // Deterministic pebbles loop with the ground, without a moving texture seam.
    for(let i=0;i<Math.ceil(worldW/100)+2;i++){
      let x=((i*113-scroll)%(worldW+113)+worldW+113)%(worldW+113)-50;
      line([[x,324+(i%3)*8],[x+4+(i%4)*3,324+(i%3)*8]],palette.sand,1);
      if(i%2===0){ctx.fillStyle='#d9e0e4';ctx.fillRect(x+40,319,2,1);line([[x+65,349],[x+69,349]],'#e1e6e9');}
    }
    if(state.mode==='ready'){
      cactus(worldW-100,310,23,47,false,.45);
      if(worldW>800)cactus(worldW-83,310,16,32,false,.35);
    }
  }
  function cactus(x,base,w,h,cluster=false,alpha=1){
    ctx.save();ctx.globalAlpha=alpha;ctx.translate(x,base);ctx.fillStyle=palette.orange;
    const one=(ox,hh,ww)=>{
      roundRect(ox+ww*.34,-hh,ww*.34,hh,ww*.17,palette.orange);
      roundRect(ox,-hh*.68,ww*.23,hh*.36,ww*.12,palette.orange);
      roundRect(ox,-hh*.43,ww*.45,ww*.22,ww*.1,palette.orange);
      roundRect(ox+ww*.77,-hh*.79,ww*.23,hh*.39,ww*.12,palette.orange);
      roundRect(ox+ww*.56,-hh*.52,ww*.44,ww*.22,ww*.1,palette.orange);
      line([[ox+ww*.5,-hh+8],[ox+ww*.5,-7]],'#f9b79a',1.2);
    };
    if(cluster){one(0,h*.75,w*.43);one(w*.39,h,w*.5);}else one(0,h,w);
    ctx.restore();
  }
  function bird(o){
    const y=state.ground-o.alt, wing=Math.sin(clock*17+o.phase)*15;
    ctx.save();ctx.translate(o.x+24,y);ctx.scale(-1,1);ctx.fillStyle=palette.ink;
    ctx.beginPath();ctx.ellipse(0,0,15,7,-.1,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(-4,-2);ctx.lineTo(-13,-wing-10);ctx.lineTo(9,-2);ctx.fill();
    ctx.beginPath();ctx.moveTo(-12,0);ctx.lineTo(-25,-7);ctx.lineTo(-21,6);ctx.fill();
    ctx.fillStyle=palette.orange;ctx.beginPath();ctx.moveTo(13,-2);ctx.lineTo(23,1);ctx.lineTo(13,4);ctx.fill();
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(9,-2,1.5,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function drawHead(x,y,w,h,tilt){
    ctx.save();ctx.translate(x,y);ctx.rotate(tilt);
    const sprite=headSprites.get(w)||head;
    if(characterReady)ctx.drawImage(sprite,-w/2,-h,w,h);
    ctx.restore();
  }
  function player(){
    if(!characterReady)return;
    const running=state.mode==='running'||state.mode==='ready';
    const phase=running?clock*17:0;
    const ducking=state.ducking&&state.y<1;
    const airborne=state.y>1;
    const bob=running&&!airborne?Math.abs(Math.sin(phase))*2:0;
    const x=state.x,y=state.ground-state.y-bob;
    ctx.save();
    // The shadow stays on the ground when the runner jumps.
    ctx.fillStyle='#2c394114';ctx.beginPath();ctx.ellipse(x,state.ground+3,Math.max(10,24-state.y*.07),3,0,0,Math.PI*2);ctx.fill();
    ctx.translate(x,y);
    ctx.lineCap='round';
    if(ducking){
      const stride=Math.sin(phase)*9;
      ctx.save();ctx.translate(7,-25);ctx.rotate(.68);roundRect(-14,-17,28,33,9,palette.orange);ctx.restore();
      line([[-4,-20],[-18-stride*.6,-10],[-22-stride,-3]],palette.ink,9);
      line([[8,-18],[23+stride*.6,-9],[30+stride,-3]],'#475762',9);
      roundRect(-30-stride,-6,15,6,3,palette.ink);roundRect(23+stride,-6,16,6,3,palette.ink);
      drawHead(19,-28,44,48,.14+Math.sin(phase*.5)*.02);
    }else{
      const step=airborne?.65:Math.sin(phase);
      ctx.lineCap='round';
      line([[-3,-29],[-10-step*10,-15],[-7-step*16,-5]],palette.ink,9);
      line([[6,-29],[10+step*10,-17],[6+step*17,-5]],'#475762',9);
      roundRect(-15-step*16,-7,17,7,3,palette.ink);roundRect(1+step*17,-7,17,7,3,palette.ink);
      line([[-12,-56],[-21+step*9,-43],[-27+step*7,-46]],'#d55e36',7);
      roundRect(-15,-64,30,36,[10,10,7,7],palette.orange);
      line([[2,-61],[2,-32]],'#f8aa89',1.5);
      line([[13,-55],[23-step*10,-46],[29-step*7,-54]],palette.orange,8);
      ctx.fillStyle='#bb856c';ctx.beginPath();ctx.arc(29-step*7,-54,4,0,Math.PI*2);ctx.fill();
      drawHead(0,-57,58,64,airborne?-.04:Math.sin(phase*.5)*.035);
    }
    ctx.restore();
    if(state.mode==='ready'){
      ctx.fillStyle='#96a3ad';ctx.font='10px "Noto Sans SC", sans-serif';ctx.textAlign='center';
      ctx.fillText('招牌笑容，已就位',x,state.ground+37);
      if(worldW>700){line([[x-45,state.ground-47],[x-60,state.ground-47]],'#cbd4da');line([[x-46,state.ground-39],[x-56,state.ground-39]],'#dce3e7');}
    }
  }
  function burst(x,y,count,color){for(let i=0;i<count;i++)particles.push({x,y,vx:(Math.random()-.5)*180,vy:-Math.random()*180-20,life:.4+Math.random()*.35,max:.75,color,size:2+Math.random()*3});}
  function stepParticles(dt){for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=430*dt;p.life-=dt;}particles=particles.filter(p=>p.life>0);}
  function render(){
    ctx.setTransform(canvas.width/worldW,0,0,canvas.height/worldH,0,0);
    ctx.clearRect(0,0,worldW,worldH);ctx.save();
    if(shake>0)ctx.translate((Math.random()-.5)*shake*20,(Math.random()-.5)*shake*12);
    background();for(const o of state.obstacles)o.type==='bird'?bird(o):cactus(o.x,state.ground,o.w,o.h,o.cluster);
    player();
    for(const p of particles){ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size);}ctx.globalAlpha=1;
    ctx.restore();
  }
  function frame(ts){
    requestAnimationFrame(frame);
    const frameInterval=1000/60,elapsed=ts-lastDraw;
    if(elapsed<frameInterval-.5)return;
    lastDraw+=Math.max(1,Math.floor((elapsed+.5)/frameInterval))*frameInterval;
    const dt=Math.min((ts-last)/1000||0,.04);last=ts;
    if(state.mode==='paused'&&!sceneDirty)return;
    if(state.mode==='over'&&!particles.length&&shake<=0&&!sceneDirty)return;
    if(state.mode!=='paused')clock+=dt;
    if(state.mode==='running'){
      C.step(state,dt);
      for(const event of state.events){
        if(event==='land'){burst(state.x,state.ground,4,'#cbd4da');beep('land');}
        if(event==='crash')end();
        if(event==='milestone'){
          $('milestone').textContent=`${state.lastMilestone*100} 米，继续笑着跑！`;$('milestone').classList.add('show');milestoneTimer=1.6;beep('milestone');
        }
      }
      if(state.score>bestAtStart&&bestAtStart>0&&!newRecordShown){newRecordShown=true;$('statusText').textContent='超越自己！每一步都是新纪录';}
      if(state.mode==='running'){
        best=Math.max(best,state.score);updateScore();
        const speedText=`${(state.speed/340).toFixed(1)}× 速度`;
        if($('speedLabel').textContent!==speedText)$('speedLabel').textContent=speedText;
        if(state.score>=300&&$('sceneCaption').textContent!=='好状态 · 保持这个节奏')$('sceneCaption').textContent='好状态 · 保持这个节奏';
      }
    }
    if(state.mode!=='paused'){stepParticles(dt);shake=Math.max(0,shake-dt);if(milestoneTimer>0){milestoneTimer-=dt;if(milestoneTimer<=0)$('milestone').classList.remove('show');}}
    render();sceneDirty=false;
  }
  requestAnimationFrame(frame);
  // Read-only state is useful when diagnosing a saved game or browser issue.
  window.runnerGame={getState:()=>({mode:state.mode,score:state.score,best,y:state.y,ducking:state.ducking,passed:state.passed,obstacles:state.obstacles.length})};
})();
