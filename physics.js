import * as CANNON from "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js";
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export class ArmLocomotion {
 constructor(){
  this.world=new CANNON.World({gravity:new CANNON.Vec3(0,-18,0)});
  this.world.broadphase=new CANNON.SAPBroadphase(this.world);
  this.world.allowSleep=false;
  this.body=new CANNON.Body({mass:1,shape:new CANNON.Sphere(.42),position:new CANNON.Vec3(0,2,0),linearDamping:.08,angularDamping:1,fixedRotation:true});
  this.world.addBody(this.body);this.mapBodies=[];
  this.hands={left:new CANNON.Vec3(-.5,2.15,-.4),right:new CANNON.Vec3(.5,2.15,-.4)};
  this.world.addBody(new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(35,.5,35)),position:new CANNON.Vec3(0,-.5,0)}));
  for(const [x,z,sx,sz] of [[0,-35,35,.5],[0,35,35,.5],[-35,0,.5,35],[35,0,.5,35]])this.world.addBody(new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(sx,5,sz)),position:new CANNON.Vec3(x,4.5,z)}));
 }
 addMapBox(p,s){const b=new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(s.x/2,s.y/2,s.z/2)),position:new CANNON.Vec3(p.x,p.y,p.z)});this.world.addBody(b);this.mapBodies.push(b);}
 clearMap(){for(const b of this.mapBodies)this.world.removeBody(b);this.mapBodies.length=0;}
 step(dt,desired,yaw){
  const f=new CANNON.Vec3(-Math.sin(yaw),0,-Math.cos(yaw)),r=new CANNON.Vec3(Math.cos(yaw),0,-Math.sin(yaw));
  for(const side of ["left","right"]){
   const i=desired[side]||{x:0,y:0,z:0},hx=r.x*i.x+f.x*(-i.z),hz=r.z*i.x+f.z*(-i.z),len=Math.hypot(hx,hz),k=len>1?1/len:1;
   const next=this.body.position.vadd(new CANNON.Vec3(hx*k*.95,.15+clamp(i.y,-1,1)*1.45,hz*k*.95)),from=this.hands[side],delta=next.vsub(from),hit=new CANNON.RaycastResult();
   if(delta.length()>.025&&this.world.raycastClosest(from,next,{skipBackfaces:true},hit)){
    this.body.velocity.vadd(delta.scale(-Math.min(15,delta.length()*10)),this.body.velocity);
    this.hands[side].copy(hit.hitPointWorld).vadd(hit.hitNormal.scale(.06),this.hands[side]);
   }else this.hands[side].copy(next);
  }
  this.world.step(1/60,Math.min(Math.max(dt,0),.05),4);
  this.body.velocity.x=clamp(this.body.velocity.x,-12,12);this.body.velocity.z=clamp(this.body.velocity.z,-12,12);this.body.velocity.y=clamp(this.body.velocity.y,-18,12);
  if(this.body.position.y<.55){this.body.position.y=.55;if(this.body.velocity.y<0)this.body.velocity.y=0;}
  return {pos:this.body.position,velocity:this.body.velocity,hands:this.hands};
 }
 reset(){this.body.position.set(0,2,0);this.body.velocity.set(0,0,0);this.hands.left.set(-.5,2.7,-.4);this.hands.right.set(.5,2.7,-.4);}
}