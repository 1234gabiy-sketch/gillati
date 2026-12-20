import * as CANNON from "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js";

export class ArmLocomotion {
  constructor(scene) {
    this.world=new CANNON.World({gravity:new CANNON.Vec3(0,-19.82,0)});
    this.world.broadphase=new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep=true;
    this.material=new CANNON.Material("player");
    this.body=new CANNON.Body({mass:1,material:this.material,linearDamping:.12,angularDamping:1,fixedRotation:true,position:new CANNON.Vec3(0,2,0),shape:new CANNON.Sphere(.42)});
    this.world.addBody(this.body);
    const floor=new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(35,.5,35)),position:new CANNON.Vec3(0,-.5,0)});
    this.world.addBody(floor);
    for(const [x,z,sx,sz] of [[0,-35,35,.5],[0,35,35,.5],[-35,0,.5,35],[35,0,.5,35]]) {
      this.world.addBody(new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(sx,5,sz)),position:new CANNON.Vec3(x,4.5,z)}));
    }
    this.hands={left:new CANNON.Vec3(-.5,1.2,-.4),right:new CANNON.Vec3(.5,1.2,-.4)};
    this.previous={left:this.hands.left.clone(),right:this.hands.right.clone()};
    this.velocity=new CANNON.Vec3();
  }
  step(dt,desired, yaw) {
    const forward=new CANNON.Vec3(-Math.sin(yaw),0,-Math.cos(yaw));
    const right=new CANNON.Vec3(Math.cos(yaw),0,-Math.sin(yaw));
    for(const side of ["left","right"]) {
      const input=desired[side]||{x:0,y:0,z:0};
      const local=new CANNON.Vec3(input.x,input.y,input.z);
      const target=right.clone().scale(local.x).vadd(new CANNON.Vec3(0,local.y,0)).vadd(forward.clone().scale(-local.z));
      const next=this.body.position.vadd(target);
      next.y+=.8;
      const from=this.previous[side], to=next;
      const hit=new CANNON.RaycastResult();
      this.world.raycastClosest(from,to, {skipBackfaces:true},hit);
      if(hit.hasHit) {
        const delta=to.vsub(from);
        const impulse=delta.scale(-Math.min(12,delta.length()*9));
        this.body.velocity.vadd(impulse,this.body.velocity);
        this.body.position.vadd(hit.hitNormal.scale(.04),this.body.position);
      }
      this.hands[side].copy(to); this.previous[side].copy(to);
    }
    this.world.step(1/60,Math.min(dt,.05),3);
    this.body.velocity.x=Math.max(-12,Math.min(12,this.body.velocity.x));
    this.body.velocity.z=Math.max(-12,Math.min(12,this.body.velocity.z));
    this.body.position.y=Math.max(.55,this.body.position.y);
    return {pos:this.body.position,velocity:this.body.velocity,hands:this.hands};
  }
  reset(){this.body.position.set(0,2,0);this.body.velocity.set(0,0,0);}
}