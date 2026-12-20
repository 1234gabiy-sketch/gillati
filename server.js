const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const helmet = require("helmet");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.ALLOWED_ORIGIN || true }, maxHttpBufferSize: 1e5 });
const PORT = Number(process.env.PORT) || 3000;
const rooms = new Map();
const players = new Map();
const MAPS = ["forest", "neon"];
const MODES = ["one", "two", "hunt", "infection"];

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.static(path.join(__dirname)));
app.get("/health", (_req, res) => res.json({ ok: true, rooms: rooms.size, players: players.size }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));

const code = () => crypto.randomBytes(3).toString("hex").toUpperCase();
const cleanName = v => String(v || "Player").replace(/[^\p{L}\p{N}_ -]/gu, "").trim().slice(0, 16) || "Player";
const publicPlayer = p => ({ id:p.id, name:p.name, color:p.color, hat:p.hat, shirt:p.shirt, pos:p.pos, rot:p.rot, hands:p.hands, role:p.role, alive:p.alive });
function roomState(r) {
  return { code:r.code, phase:r.phase, players:[...r.players.values()].map(publicPlayer), votes:r.votes, voteEnds:r.voteEnds, map:r.map, mode:r.mode, round:r.round };
}
function broadcast(r) { io.to(r.code).emit("room:state", roomState(r)); }
function createRoom() {
  let id; do { id = code(); } while (rooms.has(id));
  const r = { code:id, players:new Map(), phase:"lobby", votes:{map:{},mode:{}}, voted:new Set(), voteEnds:0, map:"forest", mode:"one", round:0, timer:null };
  rooms.set(id,r); return r;
}
function leave(socket) {
  const p = players.get(socket.id); if (!p) return;
  const r = rooms.get(p.room); players.delete(socket.id);
  if (r) {
    r.players.delete(socket.id);
    if (!r.players.size) { clearTimeout(r.timer); rooms.delete(r.code); }
    else { if (r.phase === "voting" && r.players.size < 2) { clearTimeout(r.timer); r.phase="lobby"; } broadcast(r); }
  }
  socket.leave(p.room);
}
function startVote(r) {
  if (r.players.size < 2 || r.phase !== "lobby") return;
  r.phase="voting"; r.votes={map:{},mode:{}}; r.voted=new Set(); r.voteEnds=Date.now()+15000; broadcast(r);
  clearTimeout(r.timer); r.timer=setTimeout(() => finishVote(r),15000);
}
function finishVote(r) {
  if (!rooms.has(r.code) || r.phase !== "voting" || r.players.size < 2) return;
  const winner = obj => Object.entries(obj).sort((a,b)=>b[1]-a[1])[0]?.[0];
  r.map=winner(r.votes.map) || MAPS[0]; r.mode=winner(r.votes.mode) || MODES[0];
  const list=[...r.players.values()]; list.forEach(p=>{p.role="runner";p.alive=true;});
  const shuffled=list.sort(()=>Math.random()-.5);
  if (r.mode==="one") shuffled[0].role="killer";
  if (r.mode==="two") shuffled.slice(0,Math.min(2,list.length-1)).forEach(p=>p.role="killer");
  if (r.mode==="hunt") { shuffled[0].role="target"; shuffled.slice(1).forEach(p=>p.role="hunter"); }
  if (r.mode==="infection") shuffled[0].role="infected";
  r.phase="playing"; r.round++; broadcast(r);
}
io.on("connection", socket => {
  socket.on("rooms:list", () => socket.emit("rooms:list", [...rooms.values()].filter(r=>r.phase==="lobby"&&r.players.size<10).map(r=>({code:r.code,count:r.players.size}))));
  socket.on("room:create", (profile, ack=()=>{}) => {
    leave(socket); const r=createRoom(); joinRoom(socket,r,profile); ack({ok:true,code:r.code});
  });
  socket.on("room:join", ({code:roomCode,profile}={}, ack=()=>{}) => {
    const r=rooms.get(String(roomCode||"").toUpperCase());
    if (!r || r.players.size>=10 || r.phase==="playing") return ack({ok:false,error:"Sala indisponível."});
    leave(socket); joinRoom(socket,r,profile); ack({ok:true,code:r.code});
  });
  socket.on("room:leave",()=>leave(socket));
  socket.on("profile:update", profile => {
    const p=players.get(socket.id); if(!p) return;
    p.name=cleanName(profile?.name); p.color=/^#[0-9a-f]{6}$/i.test(profile?.color)?profile.color:"#38bdf8";
    p.hat=["none","top","cap","crown"].includes(profile?.hat)?profile.hat:"none";
    p.shirt=["plain","stripes","checker"].includes(profile?.shirt)?profile.shirt:"plain";
    const r=rooms.get(p.room); if(r) broadcast(r);
  });
  socket.on("player:move", data => {
    const p=players.get(socket.id); if(!p || !data) return;
    const validVec = v => v && [v.x,v.y,v.z].every(n=>Number.isFinite(n)&&Math.abs(n)<500);
    if(validVec(data.pos)) p.pos={x:data.pos.x,y:data.pos.y,z:data.pos.z};
    if(Number.isFinite(data.rot)) p.rot=data.rot;
    if(data.hands && validVec(data.hands.left) && validVec(data.hands.right)) p.hands={left:data.hands.left,right:data.hands.right};
    const r=rooms.get(p.room); if(r) socket.to(r.code).volatile.emit("player:moved", publicPlayer(p));
  });
  socket.on("vote:cast", ({map,mode}={}) => {
    const p=players.get(socket.id); if(!p) return;
    const r=rooms.get(p.room); if(!r || r.phase!=="voting" || Date.now()>r.voteEnds || r.voted.has(p.id)) return;\n    r.voted.add(p.id);
    if(MAPS.includes(map)) r.votes.map[map]=(r.votes.map[map]||0)+1;
    if(MODES.includes(mode)) r.votes.mode[mode]=(r.votes.mode[mode]||0)+1;
    broadcast(r);
  });
  socket.on("tag:attempt", ({targetId,hand,grab,pull,weapon}={}) => {
    const p=players.get(socket.id), target=players.get(targetId); if(!p||!target||!grab) return;
    const r=rooms.get(p.room); if(!r || target.room!==p.room || r.phase!=="playing" || !p.alive || !target.alive) return;
    if (r.mode==="hunt") { if (p.role!=="hunter" || target.role!=="target") return; }\n    else if (r.mode==="infection") { if (p.role!=="infected" || target.role==="infected") return; }\n    else { if (p.role!=="killer" || target.role!=="runner") return; }
    const a=p.hands?.[hand], b=target.pos; if(!a||!b) return;
    const d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    if(d>1.65) return;
    if(!weapon && (!pull || !Number.isFinite(pull)||pull<0.35)) return;
    if(r.mode==="infection") { target.role="infected"; target.color="#65e572"; }
    else { target.alive=false; target.role="out"; }
    io.to(r.code).emit("tag:result",{targetId:target.id,by:p.name,mode:r.mode});
    const alive=[...r.players.values()].filter(x=>x.alive);
    const huntersAlive=alive.some(x=>x.role==="hunter");\n    const targetAlive=alive.some(x=>x.role==="target");\n    const killersAlive=alive.some(x=>x.role==="killer");\n    const runnersAlive=alive.some(x=>x.role==="runner");\n    const roundOver=r.mode==="infection" ? !alive.some(x=>x.role!=="infected") : r.mode==="hunt" ? (!targetAlive || !huntersAlive) : (!runnersAlive || !killersAlive);\n    if(roundOver) {
      r.phase="results"; broadcast(r); setTimeout(()=>{if(rooms.has(r.code)){r.phase="lobby";r.players.forEach(x=>{x.role="runner";x.alive=true;});broadcast(r);}},7000);
    } else broadcast(r);
  });
  socket.on("round:again",()=>{const p=players.get(socket.id);const r=p&&rooms.get(p.room);if(r&&r.phase==="lobby")startVote(r);});
  socket.on("disconnect",()=>leave(socket));
});
function joinRoom(socket,r,profile={}) {
  const p={id:socket.id,room:r.code,name:cleanName(profile.name),color:/^#[0-9a-f]{6}$/i.test(profile.color)?profile.color:"#38bdf8",hat:profile.hat||"none",shirt:profile.shirt||"plain",pos:{x:0,y:2,z:0},rot:0,hands:{left:{x:-.4,y:1,z:0},right:{x:.4,y:1,z:0}},role:"runner",alive:true};
  players.set(socket.id,p); r.players.set(socket.id,p); socket.join(r.code); broadcast(r);
  if(r.players.size>=2) startVote(r);
}
server.listen(PORT,"0.0.0.0",()=>console.log("Gillati online na porta",PORT));