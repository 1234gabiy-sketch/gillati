import * as THREE from "three";
import { ArmLocomotion } from "./physics.js";
const $=id=>document.getElementById(id);
const socket=io({transports:["websocket","polling"]});
const profile={name:localStorage.gillatiName||"Player",color:localStorage.gillatiColor||"#38bdf8",hat:localStorage.gillatiHat||"none",shirt:localStorage.gillatiShirt||"plain"};
let roomCode="",state=null,scene,camera,renderer,physics,clock,bodyMesh,arms={},remote=new Map(),mapGroup=null,activeMap="",yaw=0,pitch=0,locked=false,grab=false,pullStart=0,move={left:{x:0,y:0,z:0},right:{x:0,y:0,z:0}},stickMove={left:{x:0,z:0},right:{x:0,z:0}},touchLook=null,lastSend=0;
const keys=new Set();
function show(section){["login","mainMenu","skinMenu","settingsMenu"].forEach(x=>$(x).classList.toggle("hidden",x!==section));}
$("name").value=profile.name;
$("loginBtn").onclick=()=>{profile.name=$("name").value.trim().slice(0,16)||"Player";localStorage.gillatiName=profile.name;show("mainMenu");};
$("create").onclick=()=>socket.emit("room:create",profile,r=>r.ok?enter(r.code):toast(r.error));
$("join").onclick=()=>socket.emit("room:join",{code:$("roomCode").value,profile},r=>r.ok?enter(r.code):toast(r.error));
$("browse").onclick=()=>socket.emit("rooms:list");
socket.on("rooms:list",list=>{$("roomList").innerHTML="<h3>Salas públicas</h3>"+(list.map(r=>'<button data-code="'+r.code+'">'+r.code+" · "+r.count+"/10</button>").join(" ")||"Nenhuma sala aberta.");$("roomList").querySelectorAll("button").forEach(b=>b.onclick=()=>socket.emit("room:join",{code:b.dataset.code,profile},r=>r.ok?enter(r.code):toast(r.error)));});
$("customize").onclick=()=>{show("skinMenu");$("color").value=profile.color;$("hat").value=profile.hat;$("shirt").value=profile.shirt;};
$("skinBack").onclick=()=>{Object.assign(profile,{color:$("color").value,hat:$("hat").value,shirt:$("shirt").value});localStorage.gillatiColor=profile.color;localStorage.gillatiHat=profile.hat;localStorage.gillatiShirt=profile.shirt;show("mainMenu");};
$("settings").onclick=()=>show("settingsMenu");$("settingsBack").onclick=()=>show("mainMenu");
function enter(code){roomCode=code;$("menu").classList.add("hidden");$("hud").classList.remove("hidden");$("roombar").firstElementChild.textContent="Código: "+code;init3D();socket.emit("profile:update",profile);toast("Entraste na sala "+code);}
$("copyCode").onclick=()=>navigator.clipboard?.writeText(roomCode);
$("leave").onclick=()=>{socket.emit("room:leave");location.reload();};
$("voteBtn").onclick=()=>socket.emit("vote:cast",{map:$("voteMap").value,mode:$("voteMode").value});
$("grab").onpointerdown=()=>{grab=true;pullStart=performance.now();};$("grab").onpointerup=()=>grab=false;
$("upL").onclick=()=>move.left.y=move.left.y<-.5?0:-1;$("upR").onclick=()=>move.right.y=move.right.y<-.5?0:-1;
socket.on("room:state",s=>{state=s;$("status").textContent=s.players.length+" jogadores · "+s.phase.toUpperCase()+" · "+(s.map||"lobby");if(s.phase==="voting"){$("vote").classList.remove("hidden");}else $("vote").classList.add("hidden");if(s.phase==="playing"&&s.map!==activeMap)buildMap(s.map);if(s.phase==="playing"){$("status").textContent=s.players.length+" jogadores · "+(s.mode==="infection"?"INFEÇÃO":s.mode.toUpperCase())+" · "+(s.map==="neon"?"ARENA NEON":"FLORESTA");}syncPlayers(s.players);});
socket.on("player:moved",p=>updateRemote(p));
socket.on("tag:result",e=>toast(e.by+" apanhou alguém!"));
function toast(t){$("toast").textContent=t;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),2200);}
function init3D(){
  if(renderer)return;
  scene=new THREE.Scene();scene.background=new THREE.Color(0x9bc7d7);scene.fog=new THREE.Fog(0x9bc7d7,25,85);
  camera=new THREE.PerspectiveCamera(78,innerWidth/innerHeight,.1,150);camera.position.set(0,2,0);
  try {
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
   renderer.setPixelRatio(Math.min(devicePixelRatio,Number($("quality").value)));
   renderer.setSize(innerWidth,innerHeight);
   renderer.setClearColor(0x9bc7d7,1);
   renderer.shadowMap.enabled=true;
   renderer.domElement.style.cssText="position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:0;";
   document.body.appendChild(renderer.domElement);
  } catch(err) {
   console.error("GILLATI WebGL:",err);
   $("status").textContent="ERRO 3D: WebGL não disponível. Atualiza o Chrome ou ativa a aceleração gráfica.";
   toast("Não foi possível iniciar o WebGL neste navegador.");
   return;
  }
  scene.add(new THREE.HemisphereLight(0xdff6ff,0x405044,2));
  const sun=new THREE.DirectionalLight(0xffffff,2.1);sun.position.set(10,20,8);sun.castShadow=true;scene.add(sun);
  try { physics=new ArmLocomotion(); }
  catch(err) {
   console.error("GILLATI physics:",err);
   $("status").textContent="Física avançada indisponível — modo de segurança ativo.";
   let pos=new THREE.Vector3(0,2,0);
   physics={clearMap(){},addMapBox(){},step(dt,input,angle){const speed=5*Math.min(dt,.05);pos.x+=(input.left.x+input.right.x)*speed;pos.z+=(input.left.z+input.right.z)*speed;pos.y=Math.max(1.1,pos.y+(input.left.y+input.right.y)*speed*.5);const f=new THREE.Vector3(-Math.sin(angle),0,-Math.cos(angle));const hands={left:{x:pos.x-.5+f.x*.6,y:pos.y+.15,z:pos.z-.4+f.z*.6},right:{x:pos.x+.5+f.x*.6,y:pos.y+.15,z:pos.z-.4+f.z*.6}};return {pos,velocity:new THREE.Vector3(),hands};}};
  }
  buildMap(state?.map||"forest");clock=new THREE.Clock();
  bodyMesh=new THREE.Mesh(new THREE.BoxGeometry(.8,.9,.5),new THREE.MeshStandardMaterial({color:profile.color}));bodyMesh.castShadow=true;scene.add(bodyMesh);
  for(const side of ["left","right"]){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.18,.18,.85),new THREE.MeshStandardMaterial({color:profile.color}));mesh.castShadow=true;scene.add(mesh);arms[side]=mesh;}
  renderer.domElement.addEventListener("click",()=>{if(!matchMedia("(pointer:coarse)").matches)renderer.domElement.requestPointerLock();});
  document.addEventListener("pointerlockchange",()=>locked=document.pointerLockElement===renderer.domElement);
  document.addEventListener("mousemove",e=>{if(locked){yaw-=e.movementX*.002*Number($("sensitivity").value);pitch=Math.max(-1.3,Math.min(1.3,pitch-e.movementY*.002*Number($("sensitivity").value)));}});
  renderer.domElement.addEventListener("touchstart",e=>{if(e.touches.length===1)touchLook={x:e.touches[0].clientX,y:e.touches[0].clientY};},{passive:true});
  renderer.domElement.addEventListener("touchmove",e=>{if(touchLook&&e.touches.length===1){const t=e.touches[0];yaw-=(t.clientX-touchLook.x)*.006*Number($("sensitivity").value);pitch=Math.max(-1.3,Math.min(1.3,pitch-(t.clientY-touchLook.y)*.006));touchLook={x:t.clientX,y:t.clientY};}},{passive:true});
  addEventListener("keydown",e=>{keys.add(e.code);if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code))e.preventDefault();if(e.code==="Space"){grab=true;pullStart=performance.now();}});
  addEventListener("keyup",e=>{keys.delete(e.code);if(e.code==="Space")grab=false;});
  setupSticks();addEventListener("resize",resize);animate();
}
function buildMap(type){
 if(!scene||!physics)return;
 if(mapGroup)scene.remove(mapGroup);
 physics.clearMap();mapGroup=new THREE.Group();scene.add(mapGroup);activeMap=type;
 const block=(x,y,z,sx,sy,sz,color)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),new THREE.MeshStandardMaterial({color}));mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;mapGroup.add(mesh);physics.addMapBox({x,y,z},{x:sx,y:sy,z:sz});};
 const floor=new THREE.Mesh(new THREE.BoxGeometry(70,1,70),new THREE.MeshStandardMaterial({color:type==="neon"?0x273b62:0x527b50,roughness:.9}));floor.position.y=-.5;floor.receiveShadow=true;mapGroup.add(floor);
 if(type==="forest"){for(let i=0;i<38;i++){const x=(Math.random()-.5)*52,z=(Math.random()-.5)*52;if(Math.abs(x)+Math.abs(z)<9)continue;block(x,1.7,z,.8,3.4,.8,0x654b36);block(x,4,z,3.3,3.3,3.3,0x286b4b);}}
 else{for(let i=0;i<18;i++)block((i%6-2.5)*7,1.3,Math.floor(i/6)*-9,3,2.6,3,i%2?0x00b8a9:0x673bd4);for(let i=0;i<4;i++)block(-18+i*12,2,15,2,4,2,0xff3ea5);}
}function setupSticks(){
 if(!window.nipplejs)return;
 for(const [side,id] of [["left","stickL"],["right","stickR"]]){const manager=nipplejs.create({zone:$(id),mode:"static",position:{left:"50%",top:"50%"},color:"#baf6ff",size:105});manager.on("move",(e,d)=>{stickMove[side].x=d.vector.x;stickMove[side].z=-d.vector.y;});manager.on("end",()=>{stickMove[side].x=0;stickMove[side].z=0;});}
}
function syncPlayers(list){const ids=new Set(list.map(p=>p.id));for(const [id,obj] of remote)if(!ids.has(id)){scene.remove(obj.mesh);remote.delete(id);}list.forEach(p=>{if(p.id===socket.id)return;updateRemote(p);});}
function updateRemote(p){if(!scene)return;let o=remote.get(p.id);if(!o){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.8,.9,.5),new THREE.MeshStandardMaterial({color:p.color||"#38bdf8"}));scene.add(mesh);o={mesh};remote.set(p.id,o);}o.mesh.position.set(p.pos.x,p.pos.y,p.pos.z);o.mesh.rotation.y=p.rot||0;o.mesh.material.color.set(p.alive===false?0x555555:p.color||"#38bdf8");}
function animate(){requestAnimationFrame(animate);if(!renderer)return;const dt=clock.getDelta();if(state?.phase==="voting")$("countdown").textContent=Math.max(0,Math.ceil((state.voteEnds-Date.now())/1000))+"s";
 const key=(...codes)=>codes.some(c=>keys.has(c));
 move.left.x=Math.max(-1,Math.min(1,(key("KeyD")?1:0)-(key("KeyA")?1:0)+stickMove.left.x));
 move.left.z=Math.max(-1,Math.min(1,(key("KeyS")?1:0)-(key("KeyW")?1:0)+stickMove.left.z));
 if(key("KeyQ","ShiftLeft"))move.left.y=1;else if(key("KeyE"))move.left.y=-1;else if(!matchMedia("(pointer:coarse)").matches)move.left.y=0;
 move.right.x=Math.max(-1,Math.min(1,(key("ArrowRight")?1:0)-(key("ArrowLeft")?1:0)+stickMove.right.x));
 move.right.z=Math.max(-1,Math.min(1,(key("ArrowDown")?1:0)-(key("ArrowUp")?1:0)+stickMove.right.z));
 if(key("ControlLeft","Enter"))move.right.y=1;else if(key("ControlRight"))move.right.y=-1;else if(!matchMedia("(pointer:coarse)").matches)move.right.y=0;
 if(physics){const result=physics.step(dt,move,yaw);const p=result.pos;camera.position.set(p.x,p.y+.35,p.z);camera.rotation.order="YXZ";camera.rotation.set(pitch,yaw,0);
 bodyMesh.position.set(p.x,p.y-.35,p.z);bodyMesh.rotation.y=yaw;
 for(const side of ["left","right"]){const hand=result.hands[side];const pos=new THREE.Vector3(hand.x,hand.y,hand.z);arms[side].position.lerp(pos,.65);arms[side].lookAt(camera.position);arms[side].scale.z=.8;}
 if(performance.now()-lastSend>50){socket.volatile.emit("player:move",{pos:{x:p.x,y:p.y,z:p.z},rot:yaw,hands:{left:{x:result.hands.left.x,y:result.hands.left.y,z:result.hands.left.z},right:{x:result.hands.right.x,y:result.hands.right.y,z:result.hands.right.z}}});lastSend=performance.now();}
 if(grab&&state?.phase==="playing"&&performance.now()-pullStart>350){const hand="right";const near=state.players.filter(x=>x.id!==socket.id&&x.alive!==false).sort((a,b)=>Math.hypot(a.pos.x-p.x,a.pos.y-p.y,a.pos.z-p.z)-Math.hypot(b.pos.x-p.x,b.pos.y-p.y,b.pos.z-p.z))[0];if(near)socket.emit("tag:attempt",{targetId:near.id,hand,grab:true,pull:Math.min(1.5,(performance.now()-pullStart)/1000),weapon:false});pullStart=performance.now()+100000;}
 }
 renderer.render(scene,camera);
}
function resize(){if(!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);}
socket.on("connect",()=>{if(roomCode)socket.emit("room:join",{code:roomCode,profile},r=>{if(!r.ok){toast("Ligação perdida. Volta a entrar na sala.");roomCode="";}});});
