import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

// Load Foundry's ES module directly, without changing the module's packaging.
const source=await readFile(new URL("../scripts/navigation.js",import.meta.url),"utf8");
const {createJourneyNavigation}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));

test("scene markers are locked, have six unique moves, and count travel only on button presses",async()=>{
  const hooks={};
  globalThis.Hooks={on:(name,fn)=>hooks[name]=fn};
  globalThis.ui={notifications:{warn(){},error(){}}};
  const grid={size:100,sizeX:100,sizeY:100,isHexagonal:true,
    getOffset:({x,y})=>({i:Math.round(y/100),j:Math.round(x/100)}),
    getCenterPoint:({i,j})=>({x:j*100,y:i*100}),
    getTopLeftPoint:({i,j})=>({x:j*100-50,y:i*100-50}),
    getAdjacentOffsets:({i,j})=>[
      {i:i-1,j:j-1},{i:i-1,j:j+1},{i,j:j+1},
      {i:i+1,j:j+1},{i:i+1,j:j-1},{i,j:j-1}
    ]
  };
  const tokens=new Map();
  tokens.find=fn=>[...tokens.values()].find(fn);
  const scene={id:"scene-1",name:"Jungle Hex Map",tokens};
  scene.createEmbeddedDocuments=async(_type,items)=>{
    const p=items[0];
    const marker={id:"generated",uuid:"Scene.scene-1.Token.generated",x:p.x,y:p.y,
      locked:p.locked,texture:{...p.texture},parent:scene,
      getFlag:(module,key)=>module==="xendrik-hexcrawl"&&key==="journeyId"?"journey-1":null,
      update:async changes=>{
        if(hooks.preUpdateToken(marker,changes)===false)throw Error("locked");
        if(Object.hasOwn(changes,"x"))marker.x=changes.x;
        if(Object.hasOwn(changes,"y"))marker.y=changes.y;
        if(Object.hasOwn(changes,"locked"))marker.locked=changes.locked;
        if(Object.hasOwn(changes,"texture.src"))marker.texture.src=changes["texture.src"];
      }
    };
    tokens.set(marker.id,marker);
    return [marker];
  };
  globalThis.game={scenes:new Map([[scene.id,scene]]),user:{isGM:true}};
  globalThis.canvas={scene,grid,dimensions:{sceneRect:{x:0,y:0,width:1200,height:1200},width:1200,height:1200}};
  globalThis.Roll=class{async evaluate(){return {total:3,toMessage:async()=>{}};}};
  const journey={id:"journey-1",name:"Xendrik Traverse",data:{
    scene:"scene-1",token:"old-party-token",active:false,paused:false,hexes:0,
    curseMovesRemaining:0,curseDirection:"single",curseFixedDirection:null
  }};
  let counted=0;
  const nav=createJourneyNavigation({
    id:"xendrik-hexcrawl",getCurrent:()=>journey,getState:()=>journey.data,
    save:async()=>{},advance:async(s,n)=>{counted+=n;s.hexes+=n;},
    render:()=>{},isGM:()=>true,escape:String
  });
  const marker=await nav.ensureToken(journey.data);
  assert.equal(journey.data.token,"generated","legacy token must be replaced");
  assert.equal(marker.locked,true);
  const destinations=[];
  for(const direction of ["nw","ne","e","se","sw","w"]){
    marker.x=450;marker.y=450;
    await nav.move(direction);
    destinations.push(marker.x+","+marker.y);
  }
  assert.equal(new Set(destinations).size,6,"all six arrows must be distinct");
  assert.equal(counted,0,"inactive repositioning must not count travel");
  assert.equal(hooks.preUpdateToken(marker,{x:50}),false,"dragging must be blocked");
  journey.data.active=true;
  await nav.move("e");
  assert.equal(counted,1,"a button press counts exactly one travel hex");
  journey.data.curseMovesRemaining=2;
  await nav.move("nw");
  await nav.move("ne");
  assert.equal(journey.data.curseMovesRemaining,0);
  assert.equal(counted,1,"curse steps never count normal travel");
  await nav.setArt("worlds/xendrik/journey.webp");
  assert.equal(marker.texture.src,"worlds/xendrik/journey.webp");
  journey.data.paused=true;
  await assert.rejects(nav.move("e"),/Resolve the pending encounter/);
});
