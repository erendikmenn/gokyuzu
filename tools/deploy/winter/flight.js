import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makePlane } from './plane.js';

export function flight(canvas) {
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(27,1,.2,55);
  camera.position.set(0,4.3,13.6); camera.lookAt(0,.67,0);
  const room=new RoomEnvironment(), pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(room,.065).texture;
  scene.environmentIntensity=.268;
  room.dispose(); pmrem.dispose();
  const sun=new T.DirectionalLight(0xffdbbe,2.43);
  sun.position.set(-4,5,5);
  sun.castShadow=true;
  sun.shadow.mapSize.set(768,768);
  Object.assign(sun.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.5,far:20});
  sun.shadow.normalBias=.018; sun.shadow.bias=-.00026; sun.shadow.radius=3;
  const rim=new T.DirectionalLight(0x4bbaff,4.41);
  rim.position.set(4,2,-6);
  const bounce=new T.DirectionalLight(0xff823d,.58);
  bounce.position.set(-3,-5,1);
  scene.add(sun,rim,bounce,new T.HemisphereLight(0x81aeff,0x6a6bff,.57));
  const {root,head,prop,tail,lights}=makePlane();
  scene.add(root);
  const resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    // The canvas extends above and below the button for the wingtip bloom.
    const frame=canvas.closest('button')?.clientHeight||h;
    camera.fov=2*Math.atan(Math.max(6.5*h/frame,8.48/camera.aspect)/28.6)*180/Math.PI;
    camera.updateProjectionMatrix();
  };
  resize();
  function draw(t=0,x=0,y=0,roll=0) {
    root.rotation.set(-.14+y*.069,-.817+x*.147+.061*Math.sin(t*.94),-.135+x*.046+.041*Math.sin(t*1.54)+roll,'YXZ');
    // Keep the wings and antlers inside the frame during a barrel roll.
    const tuck=Math.sin(roll/2)**2, bank=Math.abs(Math.sin(roll));
    root.scale.setScalar(1-.144*tuck-.304*bank);
    root.position.y=.089*Math.sin(t*1.62)+.1+1.12*tuck-.054*x+.598*Math.max(0,-Math.sin(roll));
    head.rotation.set(.081+y*.161+.028*Math.sin(t*2.1),.528+x*.274,.106-.091*Math.sin(t*1.48));
    prop.rotation.z=-.75-t*9.36;
    tail.rotation.x=.082*Math.sin(t*4.57);
    lights(canvas.height,t);
    renderer.render(scene,camera);
  }
  return {draw,resize};
}
