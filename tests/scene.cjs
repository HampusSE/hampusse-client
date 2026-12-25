const fixture = `<!DOCTYPE html>
<style>body{margin:0;background:#10130f;color:#e2ee78}.top-left{visibility:hidden}#main,#popup-party,#context-menu{position:relative;z-index:5}canvas#canvas{position:absolute;top:0;left:0} .playing{display:none}</style>
<div id="main" class="playing"><input id="name-box"><button id="btn-play">Play</button><button id="btn-spec">Spectate</button>
<table><tbody id="servers-body-eu"><tr id="s_Beta2"><td>Beta2, Rush Split (128x)</td></tr></tbody></table>
</div>
<input id="chat-input"><button id="kRespawn" aria-label="Respawn keybind: T">T</button>

<div id="popup-party" hidden><span id="popup-party-text">Invite</span><button id="btn-accept">Accept</button></div>
<div id="party-panel"></div>
<input id="party-code-input" hidden>
<input id="chat" style="position:fixed;bottom:2px">

<div class="top-left">
<p id="pMass"><span>25 000</span></p><p id="pId"><span>500</span></p><p id="pCells"><span>1/384</span></p>
<p id="pServer"><span>Beta2</span></p><p id="pMode"><span>Teams</span></p></div>
<canvas id="canvas" width="1000" height="500"></canvas>
<script type="module">
const player=500;
const ui=id=>document.getElementById(id);
window.joins=0;window.invited=0;window.accepted=0;
const channel=new BroadcastChannel('match');
function confirmParty(){
 ui('party-code-input').value='same-party';
 ui('party-code-input').readOnly=true;
}
if(player===501){
 ui('main').className='';
 ui('pCells').querySelector('span').textContent='0/384';
 ui('pServer').querySelector('span').textContent='';
 ui('pId').querySelector('span').textContent='501';
}
ui('s_Beta2').onclick=()=>{window.joins++;ui('s_Beta2').className='server-selected'};
ui('btn-play').onclick=()=>{ui('main').className='playing';ui('pServer').querySelector('span').textContent='Beta2';ui('pCells').querySelector('span').textContent='1/384'};
ui('btn-spec').onclick=()=>{ui('main').className='playing';ui('pServer').querySelector('span').textContent='Beta2';window.scouting=true};
ui('chat-input').onkeydown=event=>{
 if(event.key!=='Enter'||player!==500||event.target.value!=='/invite 501')return;
 event.target.value='';
 window.invited++;
 setTimeout(()=>channel.postMessage('invite'),90);
};
channel.onmessage=({data})=>{
 if(data==='confirmed')confirmParty();
 if(data==='invite'&&player===501){
 ui('popup-party-text').dataset.senderId='999';
 ui('popup-party').hidden=false;
 }
};
ui('btn-accept').onclick=()=>{window.accepted++;ui('popup-party').hidden=true;confirmParty();channel.postMessage('confirmed')};
class u{constructor(uid){this.uid=uid}}
const root=new u(2),camera=new u(1),layer=new u(9);
layer.parent=camera;root.children=[camera];camera.x=500;camera.y=250;camera.parent=root;
camera.children=[new u(8),new u(4),new u(5),new u(6),layer,new u(7)];
layer.worldTransform={a:1,b:0,c:0,d:1,tx:500,ty:250};
window.scene=root;
window.WebSocket=class WebSocket extends EventTarget {};
const chatSocket=window.chatSocket=new WebSocket();
chatSocket.readyState=1;
chatSocket.url="wss://chat.gota.io/";
chatSocket.onmessage=()=>{};
const socket=window.sim=new WebSocket();
socket.binaryType='arraybuffer';
socket.readyState=1;
socket.url="wss://fixture.gota.io/";
const mF={};
mF.setupGame=function(){
  const table=new WebAssembly.Memory({initial:34});
  socket.onmessage=()=>table.buffer.byteLength;
  const f=new Float32Array(table.buffer),w=new Uint32Array(table.buffer);
  const own={id:3,owner:500,x:10,y:13,r:100};
  const prey={id:7,owner:77,x:163,y:13,r:38};
  const players=[own,prey];
  window.presses=[];
  let aim=null, step=0;window.moves=0;window.manualMoves=0;
  addEventListener("mousemove",e=>{window.moves++;if(e.clientY===443 && e.clientX<=60)window.manualMoves++;aim=[e.clientX,e.clientY]});
  addEventListener("keydown",e=>{
    if(e.code!=="Space")return;
    presses.push(aim);
    if(window.rapid){
      if(player===501){
        burstStep(presses.length);
        channel.postMessage({wave:presses.length});
      }
      return;
    }
    if(window.opening){
      if(player===501){
        catchOpening();
        channel.postMessage('opening');
      }
      return;
    }
    if(window.four){
      if(player===500){
        finishPass();
        channel.postMessage('mass');
      }
      return;
    }
    own.r=71;
    players[1]={id:11,owner:500,x:140,y:13,r:79};
    w[16+7*8+6]=0;
    document.querySelector('#pCells span').textContent='2/384';
  });
  window.preparePass=()=>{
    for(const c of players)w[16+c.id*8+6]=0;
    players.splice(0,players.length,{id:3,owner:500,x:10,y:13,r:106},{id:31,owner:501,x:220,y:13,r:100});
    ui('pCells').querySelector('span').textContent='1/384';
    window.presses=[];
  };
  window.prepareFour=()=>{
    window.four=true;
    for(const c of players)w[16+c.id*8+6]=0;
    players.splice(0,players.length,{id:31,owner:501,x:300,y:13,r:107});
    for(const [id,x,y] of [[3,70,43],[4,70,-17],[5,30,73],[6,30,-47]]){
      players.push({id,x,y,owner:500,r:100});
    }
    ui('pCells').querySelector('span').textContent=player===500?'4/384':'1/384';
    window.presses=[];
  };
  window.prepareOpening=()=>{
    window.four=false;
    window.opening=true;
    window.preparePass();
    players[0].r=100;
    players[1].r=105;
    ui('pMass').querySelector('span').textContent=player===500?'4 000':'4 410';
  };
  window.prepareBurst=()=>{
    window.opening=false;
    window.rapid=true;
    window.preparePass();
    players[0].r=100;
    players[1].r=200;
    players[1].x=320;
  };
  function burstStep(n){
    if(n===1){
      players[1].r=141;
      players.push({id:32,owner:501,x:235,y:63,r:141});
    }else if(n===2){
      players[1].r=players[2].r=100;
      players.push({id:33,owner:501,x:187,y:73,r:100},{id:34,owner:501,x:190,y:105,r:100});
      players[0].r=71;
      players.push({id:4,owner:500,x:18,y:106,r:71});
    }
    ui('pCells').querySelector('span').textContent=players.filter(p=>p.owner===player).length+'/384';
  }
  channel.addEventListener('message',e=>{if(window.rapid && e.data?.wave)burstStep(e.data.wave)});
  function catchOpening(){
    const first=players[0].r===100;
    players[0].r=first?126:137;
    players[1].r=first?74:52;
    ui('pMass').querySelector('span').textContent=player===500?'6 500':'2 100';
  }
  channel.addEventListener('message',e=>{if(window.opening&&e.data==='opening')catchOpening()});
  function finishPass(){
    for(const c of players)c.r=c.owner===500?71:177;
  }
  channel.addEventListener('message',e=>{if(window.four&&e.data==='mass')finishPass()});
  const update=()=>{if(window.freeze)return;
    prey.x=163+Math.round(Math.sin(step++/8)*9);
    const data=new ArrayBuffer(1+8*players.length), v=new DataView(data);
    v.setUint8(0,2);
    layer.children=players.map(({id,x,y,r,owner},i)=>{
      const pos=16+8*id;
      f.set([x,y,r,x,y,r],pos);
      w[pos+6]=(owner<<16)|0x4102;
      [id,x,y,r].forEach((value,k)=>v.setUint16(1+i*8+2*k,value,true));
      return {uid:300+id,x,y,scale:{x:1,y:1},visible:true,renderable:true,worldAlpha:1,
        children:[{label:'Sprite',width:2*r,height:2*r}]};
    });
    socket.dispatchEvent(new MessageEvent('message',{data}));
  };
  update();setInterval(update,50);
};
mF.setupGame();
</script>`;

module.exports = (mate = false) =>
  mate
    ? fixture
        .replace('const player=500', 'const player=501')
        .replace('id:3,owner:500,x:10', 'id:31,owner:501,x:640')
        .replace('id:7,owner:77', 'id:71,owner:78')
    : fixture;
