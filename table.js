'use strict';
const table = (() => {
  const el = id => document.getElementById(id);
  const all = sel => document.querySelectorAll(sel);
  const prefs = {theme:'felt',fx:true,announcer:true,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,volume:65,vibe:false};
  try { Object.assign(prefs,JSON.parse(localStorage.getItem('ec.table.v1'))); } catch {}
  function update(){
    const root=document.documentElement;
    root.dataset.theme=prefs.theme;
    root.classList.toggle('off',!prefs.motion);
    root.classList.toggle('motion-on',prefs.motion);
    root.classList.toggle('silent',!prefs.fx || !prefs.volume);
    for(const k of ['motion','fx','vibe','announcer'])el(k).checked=prefs[k];
    el('volume').value=prefs.volume;
    const label=root.classList.contains('silent')?'开启音效':'关闭音效';
    el('sound').setAttribute('aria-label',label);
    el('sound').title=label;
    all('[data-skin]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.skin===prefs.theme));
    if(!prefs.motion)document.getAnimations().forEach(a=>{if(a.effect?.getTiming().iterations!==Infinity)a.finish()});
    if(master)master.gain.value=prefs.fx?prefs.volume/100:0;
    if(!prefs.announcer || !prefs.fx || !prefs.volume)stopCall();
    try {localStorage.setItem('ec.table.v1',JSON.stringify(prefs))}catch{}
  }
  let ctx,master,buffer,loading;
  let voices, speech, callId=0;
  const calls=fetch('combos.wav').then(r=>r.arrayBuffer()).catch(()=>null);
  const sample=fetch('table.wav').then(r=>r.arrayBuffer()).catch(()=>null);
  function unlock(){
    if(!prefs.fx || !window.AudioContext)return;
    try {
      if(!ctx){
        ctx=new AudioContext();
        master=ctx.createGain();
        master.gain.value=prefs.volume/100;
        master.connect(ctx.destination);
        voices=calls.then(bytes=>bytes && ctx.decodeAudioData(bytes)).catch(()=>null);
        loading=sample.then(bytes=>bytes && ctx.decodeAudioData(bytes)).then(b=>buffer=b).catch(()=>null);
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    }catch{}
  }
  ['pointerdown','keydown','click'].forEach(k=>document.addEventListener(k,unlock,{capture:true,passive:true}));
  async function play(id,rate=1,level=1,delay=0){
    if(!prefs.fx || !ctx)return;
    await loading;
    if(!buffer || !prefs.fx || document.hidden)return;
    const [offset,duration]=[[0,.595],[.6,.29],[.9,.98]][id];
    const src=ctx.createBufferSource(),gain=ctx.createGain();
    src.buffer=buffer;
    src.playbackRate.value=rate;
    gain.gain.value=level;
    src.connect(gain).connect(master);
    src.start(ctx.currentTime+delay,offset,duration);
  }
  function touch(n){if(prefs.vibe && navigator.vibrate && document.visibilityState==='visible')navigator.vibrate(n)}
  el('settings').onclick=()=>el('settingsDialog').showModal();
  el('sound').onclick=()=>{
    prefs.fx=!prefs.fx || !prefs.volume;
    if(!prefs.volume)prefs.volume=65;
    update();unlock();play(1,1.45,.6);
  };
  el('vibeLabel').hidden=!navigator.vibrate;
  for(const key of ['motion','fx','vibe','announcer'])el(key).onchange=()=>{
    prefs[key]=el(key).checked;
    update();
    if(key==='fx'){unlock();play(1,1.3,.65)}
    if(key==='vibe')touch(15);
  };
  el('volume').oninput=()=>{prefs.volume=+el('volume').value;prefs.fx=prefs.volume>0;update()};
  el('volume').onchange=()=>{unlock();play(1,1,.7)};
  all('[data-skin]').forEach(b=>b.onclick=()=>{prefs.theme=b.dataset.skin;update()});
  function tab(name){
    document.querySelector('.pages').dataset.view=name;
    all('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===name));
    if(name==='history')latest();
    document.querySelector('.pages').scrollTop=0;
  }
  all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
  function latest(){const list=el('historyList');list.scrollTop=list.scrollHeight}
  update();
  const cube=document.createElement('div');
  cube.className='cube';
  el('dice').append(cube);
  const sides=[[0,0],[0,90],[90,0],[-90,0],[0,-90],[0,180]];
  const dots=['5','19','159','1379','13579','134679'];
  sides.forEach(([x,y],i)=>{
    const face=document.createElement('div');
    face.className='face';
    face.style.transform='rotateX('+x+'deg) rotateY('+y+'deg) translateZ(calc(var(--d) / 2))';
    for(let n=1;n<=9;n++)face.appendChild(document.createElement('i')).classList.toggle('on',dots[i].includes(n));
    cube.append(face);
  });
  let lastFace;
  function die(value,roll){
    const box=el('dice');
    box.setAttribute('aria-label',value?'骰子点数为'+value:'尚未掷骰');
    if(value===lastFace && !roll)return;
    lastFace=value;
    cube.getAnimations().forEach(a=>a.cancel());box.getAnimations().forEach(a=>a.cancel());
    const [x,y]=value?sides[value-1]:[-26,-31];
    const rotation=(a,b,c)=>'rotateZ('+c+'deg) rotateY('+b+'deg) rotateX('+a+'deg)';
    cube.style.transform=rotation(-x,-y,value?0:-10);
    if(!roll)return;
    play(0,1,.72);
    touch(9);
    if(!prefs.motion)return;
    cube.animate([{transform:rotation(540,380,-30)},{transform:rotation(190-x,140-y,12),offset:.44},
      {transform:rotation(-x-12,-y-16,-6),offset:.78},{transform:rotation(4-x,4-y,2),offset:.91},{transform:cube.style.transform}],{duration:550,easing:'ease-out'});
    box.animate([0,-19,0,-6,0,-2,0].map((n,i)=>({transform:'translateY('+n+'px)',offset:[0,.22,.43,.59,.72,.83,1][i]})),{duration:510});
  }
  const at=(r,c)=>el('board').children[r*5+c];
  function burst(parent,color,large=false){
    if(!prefs.motion)return;
    const amount=large?34:9;
    for(let i=0;i<amount;i++){
      const d=parent.appendChild(document.createElement('i'));
      const angle=Math.random()*Math.PI*2,dist=14+Math.random()*28;
      const x=large?(Math.random()-.5)*340:Math.cos(angle)*dist;
      const y=large?80+Math.random()*170:Math.sin(angle)*dist;
      d.style.cssText='pointer-events:none;position:absolute;z-index:7;top:48%;left:50%;width:5px;height:'+(large?10:5)+'px;border-radius:2px;background:'+(i%2?color:'#ffe09a');
      const a=d.animate([{opacity:0,transform:'scale(.4)'},{opacity:1,offset:.27,transform:'translate('+x*.6+'px,'+(large?-42:y*.65)+'px) rotate(80deg)'},{opacity:0,transform:'translate('+x+'px,'+y+'px) rotate(380deg)'}],{duration:(large?1100:360)+Math.random()*170,delay:large?0:110,fill:'both'});
      a.onfinish=a.oncancel=()=>d.remove();
    }
  }
  function slide(m,back,old){
    const from=at(m.x0,m.y0),to=at(m.x1,m.y1),end=back?from:to,start=back?to:from;
    const disk=end.querySelector('.piece');
    if(!disk)return;
    const hit=old[m.x1][m.y1];
    play(1,back ? 1.27 : .97,.78,prefs.motion ? .14 : 0);
    if(!back && hit)play(1,1.58,.68,prefs.motion ? .20 : .065);
    touch(!back && hit?[14,40,10]:10);
    if(!prefs.motion)return;
    const a=start.getBoundingClientRect(),b=end.getBoundingClientRect();
    const x=a.left-b.left,y=a.top-b.top;
    end.style.zIndex='5';
    const anim=disk.animate([{transform:'translate('+x+'px,'+y+'px)'},{transform:'translate('+x*.5+'px,'+(y*.5-10)+'px) scale(1.09)',offset:.44},{transform:'translateY(2px) scale(.98)',offset:.84},{transform:'none'}],{duration:240,easing:'ease-out'});
    anim.onfinish=anim.oncancel=()=>end.style.zIndex='';
    if(hit && !back){
      const ghost=to.appendChild(document.createElement('span'));
      ghost.className='piece '+(hit>0?'red':'blue');
      ghost.textContent=Math.abs(hit);ghost.style.zIndex='1';
      const fade=ghost.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.25) rotate(28deg)'}],{duration:160,delay:85,fill:'both'});
      fade.oncancel=fade.onfinish=()=>ghost.remove();
      burst(to,hit>0?'#fd795e':'#5497fc');
    }
    if(back)to.querySelector('.piece')?.animate([{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'none'}],{duration:200,delay:100,fill:'backwards'});
  }
  function stopCall(){
    callId++;
    if(speech){speech.stop();speech=null}
  }
  async function announce(n){
    stopCall();
    if(!ctx || !prefs.fx || !prefs.announcer || !prefs.volume || ctx.state!=='running')return;
    const id=callId, now=ctx.currentTime;
    const audio=await voices;
    if(!audio || id!==callId || document.hidden || ctx.currentTime-now>1)return;
    const src=ctx.createBufferSource(), gain=ctx.createGain();
    speech=src;
    src.buffer=audio;
    gain.gain.value=n===2 ? .71 : .78;
    src.connect(gain).connect(master);
    src.onended=()=>{if(speech===src)speech=null};
    src.start(Math.max(ctx.currentTime,now+.22),(n-2)*1.5,1.5);
  }
  let badge,expire;
  function clearCombo(){
    clearTimeout(expire);
    badge?.remove();
    badge=null;
  }
  function celebrate(n,entry,over){
    clearCombo();
    const triple=n===3;
    const name=triple?'TRIPLE KILL':'DOUBLE KILL';
    const label=(entry.color?'蓝方':'红方')+(triple?'三连吃':'双连吃');
    const host=over?el('resultDialog'):document.querySelector('.frame');
    badge=document.createElement('div');
    badge.className='combo '+(triple?'triple ':'double ')+(entry.color?'blue ':'red ')+(entry.move.x1<2?'low':'high');
    badge.setAttribute('role','status');
    badge.innerHTML='<div class="emblem"><i aria-hidden="true"></i><div class="ribbon"><strong lang="en">'+name+'</strong><span>'+label+'</span></div><i aria-hidden="true"></i></div>';
    if(over)host.prepend(badge);
    else host.append(badge);
    if(prefs.motion){
      const emblem=badge.firstElementChild;
      for(let i=0;i<(triple?26:14);i++){
        const star=emblem.appendChild(document.createElement('b'));
        const angle=i*2.4;
        star.style.setProperty('--dx',Math.cos(angle)*(triple?46:40)+'cqw');
        star.style.setProperty('--dy',Math.sin(angle)*(9+Math.random()*10)+'cqw');
        star.style.animationDelay=(.22+Math.random()*.17)+'s';
      }
    }
    expire=setTimeout(clearCombo,over?2500:triple?1730:1500);
    announce(n);
    touch(triple?[18,40,16,36,20]:[15,35,15]);
  }
  let prev=null;
  function draw(g){
    const {board,history,turn,dice,phase,selected,token,room,human,mode,replay}=g;
    document.body.classList.toggle('connected',!!room?.ready);
    if(room && !prev?.room)tab('history');
    for(const [i,name] of ['red','blue'].entries()){
      const player=el(name+'Player');
      player.toggleAttribute('data-turn',i===turn && phase!=='over');
      player.classList.toggle('computer',mode==='bot' && human!==i);
      const rack=el(name+'Rack');
      rack.replaceChildren();
      for(let n=1;n<=6;n++){
        const p=rack.appendChild(document.createElement('b'));
        p.textContent=n;
        p.classList.toggle('out',!board.some(row=>row.includes(i?-n:n)));
        p.classList.toggle('live',i===turn && n===dice && !p.classList.contains('out'));
      }
    }
    const active=prev && token===prev.token && (!room || (prev.room && prev.sync && room.ready));
    const diff=active?history.length-prev.log.length:0;
    const milestone=diff===1 && (g.streak===2 || g.streak===3);
    if(!active || diff<0 || (prev?.phase==='over' && phase!=='over')){
      clearCombo();stopCall();
    } else if(diff===1 || selected || (room && room.state?.ask!=null))clearCombo();
    const roll=!!(active && diff===0 && !prev.dice && dice && !replay && phase!=='over');
    die(dice,roll);
    if(active && diff===1){
      slide(history.at(-1).move,false,prev.board);
      if(milestone)celebrate(g.streak,history.at(-1),phase==='over');
      else if(phase!=='over' && turn===human && (room || mode==='bot'))play(2,1.3,.52,.26);
    } else if(active && diff<0 && diff>=-2) slide(prev.log[history.length].move,true,prev.board);
    if(selected && !prev?.selected)play(1,1.7,.31);
    if(phase==='over' && diff===1 && prev.phase!=='over'){
      if(!milestone){play(2,1,.95,.31);touch([18,50,18])}
      burst(at(history.at(-1).move.x1,history.at(-1).move.y1),'#ffdd81');
    }
    if(diff || !active)latest();
    prev={token,sync:room?.ready,room:!!room,phase,selected,dice,board:board.map(r=>r.slice()),log:history.slice()};
  }
  const result=el('resultDialog');
  new MutationObserver(()=>{if(result.open)burst(result.querySelector('.laurel'),'#7ad6be',true)}).observe(result,{attributes:true,attributeFilter:['open']});
  return {draw,tab};
})();
