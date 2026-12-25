const fixture = `<!DOCTYPE html>
<style>body{margin:0;background:#10130f;color:#e2ee78}.top-left{visibility:hidden}#main,#popup-party,#context-menu{position:relative;z-index:5}canvas#canvas{position:absolute;top:0;left:0} .playing{display:none}</style>
<div id="main" class="playing"><input id="name-box"><button id="btn-play">Play</button><button id="btn-spec">Spectate</button>
<table><tbody id="servers-body-eu"><tr id="s_Beta2" class="server-selected"><td>Beta2, Rush Split (128x)</td></tr></tbody></table>
</div>
<div class="chat-name" data-player-id="501">Mate</div>
<div id="context-menu" hidden><button id="menu-invite">Invite</button></div>
<div id="popup-party" hidden><span id="popup-party-text">Invite</span><button id="btn-accept">Accept</button></div>
<div id="party-panel"></div>
<input id="party-code-input" hidden>
<input id="chat" style="position:fixed;bottom:2px">

<div class="top-left">
<p id="pId"><span>500</span></p><p id="pCells"><span>1/384</span></p>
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
ui('s_Beta2').onclick=()=>{window.joins++;ui('pServer').querySelector('span').textContent='Beta2'};
ui('btn-play').onclick=()=>{ui('main').className='playing';ui('pCells').querySelector('span').textContent='1/384'};
ui('btn-spec').onclick=()=>{ui('main').className='playing';window.scouting=true};
document.querySelector('.chat-name').oncontextmenu=e=>{
 e.preventDefault();setTimeout(()=>{ui('context-menu').hidden=false;ui('context-menu').dataset.playerId='501'},90);
};
ui('menu-invite').onclick=()=>{window.invited++;ui('context-menu').hidden=true;channel.postMessage('invite')};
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
  addEventListener("mousemove",e=>{window.moves++;if(e.clientY===443)window.manualMoves++;aim=[e.clientX,e.clientY]});
  addEventListener("keydown",e=>{
    if(e.code!=="Space")return;
    presses.push(aim);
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
  const update=()=>{if(window.freeze)return;
    prey.x=163+Math.round(Math.sin(step++/8)*9);
    const data=new ArrayBuffer(17), v=new DataView(data);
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
