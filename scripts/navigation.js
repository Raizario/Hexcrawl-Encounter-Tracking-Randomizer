// Xen'drik Hexcrawl: scene-bound journey marker and deterministic hex navigation.
// Does not infer travel from token updates. Every accepted button press advances one hex.
const DEFAULT_ART = "icons/svg/mystery-man.svg";
const DIRECTIONS = Object.freeze({e:0,se:60,sw:120,w:180,nw:240,ne:300});
const ANGLE_DIFF = (a,b) => Math.abs(((a-b+540)%360)-180);
const xy = p => ({x:Number(p?.x),y:Number(p?.y)});
const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const isPositionEdit = changes => Object.hasOwn(changes,"x") || Object.hasOwn(changes,"y");

export function createJourneyNavigation({id,getCurrent,getState,save,advance,render,isGM,escape}) {
  const internalMoves = new Set();
  let busy = false;
  const sceneFor = s => game.scenes.get(s?.scene);
  const markerFor = s => sceneFor(s)?.tokens?.get(s?.token);
  const validMarker = (doc,journeyId) => doc?.getFlag(id,"journeyId") === journeyId;
  const artFor = s => s.tokenArt || DEFAULT_ART;

  // The system's locked token prevents dragging. This hook also refuses
  // coordinate changes from other tools/macros. Only our own updates bypass it.
  Hooks.on("preUpdateToken", (doc,changes) => {
    if (!doc.getFlag(id,"journeyId") || !isPositionEdit(changes)) return;
    if (internalMoves.has(doc.uuid)) return;
    if (game.user.isGM) ui.notifications.warn("Move journey markers using the Journey Manager arrows.");
    return false;
  });

  function requireHexScene(scene) {
    if (!scene || canvas?.scene?.id !== scene.id) throw Error("Open the journey's linked scene first.");
    if (!canvas.grid?.isHexagonal) throw Error("Journey arrow controls require a hexagonal grid.");
    if (!canvas.grid?.getAdjacentOffsets || !canvas.grid?.getTopLeftPoint || !canvas.grid?.getCenterPoint) {
      throw Error("The active Foundry grid does not expose hex-neighbor coordinates.");
    }
    return canvas.grid;
  }

  function initialPoint(grid) {
    const area = canvas.dimensions?.sceneRect || {x:0,y:0,width:canvas.dimensions.width,height:canvas.dimensions.height};
    const center = {x:area.x+area.width/2,y:area.y+area.height/2};
    const offset = grid.getOffset(center);
    const snapped = xy(grid.getTopLeftPoint(offset));
    if (!finitePoint(snapped)) throw Error("Unable to find a valid starting hex.");
    return snapped;
  }

  async function ensureToken(s,{forceCurrentScene=false}={}) {
    if (!isGM()) throw Error("Only the GM can manage a journey marker.");
    const j = getCurrent();
    if (!j) throw Error("Select a journey first.");
    if (forceCurrentScene) {
      if (!canvas?.scene) throw Error("Open a hex map before binding the journey.");
      requireHexScene(canvas.scene);
      s.scene = canvas.scene.id;
      // Never delete a previously linked token on another scene.
      s.token = null;
    }
    if (!s.scene) {
      if (!canvas?.scene) throw Error("Open a hex map to link the journey.");
      s.scene = canvas.scene.id;
    }
    const scene = sceneFor(s);
    const grid = requireHexScene(scene);
    let token = markerFor(s);
    if (validMarker(token,j.id)) {
      if (token.locked !== true) await token.update({locked:true});
      if (!s.tokenArt) s.tokenArt = token.texture?.src || DEFAULT_ART;
      await save(s);
      return token;
    }
    // A legacy journey may reference somebody's unrelated party token.
    // Always create a NEW, owned, locked token instead of adopting it.
    const previous = scene.tokens?.find(t=>validMarker(t,j.id));
    if (previous) {
      s.token = previous.id;
      s.tokenArt ||= previous.texture?.src || DEFAULT_ART;
      if (!previous.locked) await previous.update({locked:true});
      await save(s);
      return previous;
    }
    const point = initialPoint(grid);
    const [created] = await scene.createEmbeddedDocuments("Token",[{
      name: `Journey • ${j.name}`,x:point.x,y:point.y,
      width:1,height:1,locked:true,
      texture:{src:artFor(s),scaleX:1,scaleY:1},
      flags:{[id]:{journeyId:j.id}}
    }]);
    if (!created) throw Error("Foundry did not create the journey marker.");
    s.token = created.id;
    s.tokenArt ||= artFor(s);
    await save(s);
    return created;
  }

  async function setArt(path) {
    if (!isGM()) throw Error("Only the GM can change marker artwork.");
    const s=getState();
    const chosen=String(path||"").trim();
    if (!chosen || /^javascript:/i.test(chosen)) throw Error("Choose an image in the Foundry file browser.");
    s.tokenArt=chosen;
    const j=getCurrent(),token=markerFor(s);
    if (validMarker(token,j?.id)) await token.update({"texture.src":chosen});
    await save(s);
    render();
  }

  function neighborFor(token,direction) {
    const grid=requireHexScene(token.parent);
    const docCenter={x:token.x+(grid.sizeX||grid.size)/2,y:token.y+(grid.sizeY||grid.size)/2};
    const originOffset=grid.getOffset(docCenter);
    const center=xy(grid.getCenterPoint(originOffset));
    const neighbors=grid.getAdjacentOffsets(originOffset).map(offset=>{
      const point=xy(grid.getCenterPoint(offset));
      return {offset,center:point,angle:(Math.atan2(point.y-center.y,point.x-center.x)*180/Math.PI+360)%360};
    }).filter(n=>finitePoint(n.center));
    if(neighbors.length!==6)throw Error("Foundry did not return six adjacent hexes.");
    // Match the six arrow slots to six UNIQUE adjacent hexes. This also
    // supports rotated / flat-top hex grids without duplicate destinations.
    const keys=["e","se","sw","w","nw","ne"];
    const sorted=[...neighbors].sort((a,b)=>a.angle-b.angle);
    let best=null;
    for(let rotation=0;rotation<6;rotation++){
      const mapping=Object.fromEntries(keys.map((key,k)=>[key,sorted[(k+rotation)%6]]));
      const score=keys.reduce((sum,key)=>sum+ANGLE_DIFF(mapping[key].angle,DIRECTIONS[key])**2,0);
      if(!best||score<best.score)best={score,mapping};
    }
    const dest=best.mapping[direction];
    if(!dest)throw Error("Unknown journey direction.");
    const point=xy(grid.getTopLeftPoint(dest.offset));
    if(!finitePoint(point))throw Error("Foundry returned invalid hex coordinates.");
    const bounds=canvas.dimensions?.sceneRect;
    if(bounds && (dest.center.x<bounds.x || dest.center.y<bounds.y
       || dest.center.x>bounds.x+bounds.width || dest.center.y>bounds.y+bounds.height)) {
      throw Error("That hex is outside the scene.");
    }
    return point;
  }

  async function move(direction) {
    if(!isGM())throw Error("Only the GM can move a journey.");
    if(busy)throw Error("A journey movement is still being resolved.");
    const s=getState(),j=getCurrent();
    if(!j||!s.scene)throw Error("Bind the journey to a scene first.");
    if(s.paused)throw Error("Resolve the pending encounter or resume the journey first.");
    const token=markerFor(s);
    if(!validMarker(token,j.id))throw Error("Create the journey marker first.");
    const cursed=(s.curseMovesRemaining??0)>0;
    let actualDirection=direction;
    if(cursed && s.curseDirection==="single")actualDirection=s.curseFixedDirection||direction;
    // In each-step-random mode, each curse step receives a fresh visible d6.
    // Its movement does not create another encounter or consume travel time.
    if(cursed && s.curseDirection==="each"){
      const die=await (new Roll("1d6")).evaluate();
      await die.toMessage({speaker:{alias:"Journey Guide"},flavor:"Traveler's Curse — random forced direction"});
      actualDirection=["nw","ne","e","se","sw","w"][die.total-1];
    }
    const point=neighborFor(token,actualDirection);
    busy=true;
    internalMoves.add(token.uuid);
    const previous={x:token.x,y:token.y};
    try{
      await token.update(point,{animate:false});
      // The navigation button is the ONLY source of travel progression.
      // Never infer movement from the token update hook.
      if(cursed){
        s.curseMovesRemaining=Math.max(0,(s.curseMovesRemaining??0)-1);
        if(s.curseDirection==="single" && s.curseMovesRemaining>0)s.curseFixedDirection=actualDirection;
        else if(s.curseMovesRemaining===0)s.curseFixedDirection=null;
        await save(s);
      }else if(s.active)await advance(s,1);
    }catch(error){
      // Restore the marker if journey processing fails after it moved.
      if(token.x!==previous.x||token.y!==previous.y){
        try{await token.update(previous,{animate:false});}catch(e){console.error("Journey marker recovery",e);}
      }
      throw error;
    }finally{
      internalMoves.delete(token.uuid);
      busy=false;
      render();
    }
  }

  function controlsHTML(s,j) {
    const scene=sceneFor(s);
    const marker=markerFor(s);
    const linked=Boolean(validMarker(marker,j?.id));
    const art=escape(artFor(s));
    const sceneLabel=escape(scene?.name || "No scene linked");
    const disableMove=(!isGM()||!linked||s.paused||!canvas?.grid?.isHexagonal||canvas.scene?.id!==s.scene)?"disabled":"";
    const curseNote=(s.curseMovesRemaining??0)>0
      ? `<p class="xh-curse-note">Traveler's Curse: <b>${s.curseMovesRemaining}</b> forced hex move(s) remain. ${s.curseDirection==="each"?"Each arrow click rolls a random direction.":"The first direction chosen is repeated."} These do not trigger normal travel or encounter rolls.</p>`
      : "";
    return `<section class="xh-nav">
      <h3>Journey Map Navigation</h3>
      <p class="xh-hint">Scene: <b>${sceneLabel}</b> · ${linked?"Locked journey marker ready":"Marker needs creation"} · ${s.active?"Travel is active":"Positioning mode (does not count travel)"}</p>
      <div class="xh-nav-actions">
        <button type="button" data-xh-scene-bind ${isGM()?"":"disabled"}>Bind Current Scene / Create Marker</button>
        <button type="button" data-xh-open-scene ${scene?"":"disabled"}>Open Linked Scene</button>
      </div>
      ${curseNote}
      <div class="xh-hex-controls" role="group" aria-label="Move journey marker one hex">
        <button type="button" class="xh-nw" data-xh-direction="nw" title="Northwest" ${disableMove}>↖</button>
        <button type="button" class="xh-ne" data-xh-direction="ne" title="Northeast" ${disableMove}>↗</button>
        <button type="button" class="xh-w" data-xh-direction="w" title="West" ${disableMove}>←</button>
        <img class="xh-token-preview" src="${art}" alt="Journey marker artwork">
        <button type="button" class="xh-e" data-xh-direction="e" title="East" ${disableMove}>→</button>
        <button type="button" class="xh-sw" data-xh-direction="sw" title="Southwest" ${disableMove}>↙</button>
        <button type="button" class="xh-se" data-xh-direction="se" title="Southeast" ${disableMove}>↘</button>
      </div>
      <div class="xh-art-controls">
        <label for="xh-token-art">Marker artwork (Foundry file path)</label>
        <div class="xh-art-entry"><input id="xh-token-art" type="text" value="${art}" ${isGM()?"":"disabled"} placeholder="icons/.../journey.webp"><button type="button" data-xh-art-browse ${isGM()?"":"disabled"}>Browse</button><button type="button" data-xh-art-apply ${isGM()?"":"disabled"}>Apply</button></div>
      </div>
      <p class="xh-hint">The marker cannot be dragged. Each arrow moves exactly one native hex and advances travel only while the journey is active.</p>
    </section>`;
  }

  function bind(root) {
    root.querySelector("[data-xh-scene-bind]")?.addEventListener("click",async ()=>{
      try{
        const s=getState();
        // Switching scenes retains an existing marker on its original scene,
        // but the journey is rebound to its NEW marker.
        await ensureToken(s,{forceCurrentScene:true});
        render();
      }catch(e){console.error("Journey bind scene",e);ui.notifications.error(e.message);}
    });
    root.querySelector("[data-xh-open-scene]")?.addEventListener("click",async ()=>{
      try{
        const scene=sceneFor(getState());
        if(!scene)throw Error("No scene linked.");
        await scene.view();
        if(isGM()) await ensureToken(getState());
        render();
      }catch(e){ui.notifications.error(e.message);}
    });
    root.querySelectorAll("[data-xh-direction]").forEach(button=>button.addEventListener("click",async ()=>{
      button.disabled=true;
      try{await move(button.dataset.xhDirection);}
      catch(e){console.error("Journey navigation",e);ui.notifications.error(e.message);}
      finally{button.disabled=false;}
    }));
    root.querySelector("[data-xh-art-apply]")?.addEventListener("click",async ()=>{
      try{await setArt(root.querySelector("#xh-token-art")?.value);}
      catch(e){ui.notifications.error(e.message);}
    });
    root.querySelector("[data-xh-art-browse]")?.addEventListener("click",async ()=>{
      try{
        const Picker=foundry.applications.apps.FilePicker?.implementation || foundry.applications.apps.FilePicker;
        if(!Picker)throw Error("Foundry image browser unavailable; enter the art path manually.");
        const picker=new Picker({type:"image",current:artFor(getState()),callback:async path=>{
          try{await setArt(path);}catch(e){ui.notifications.error(e.message);}
        }});
        await picker.browse();
      }catch(e){console.error("Journey image browser",e);ui.notifications.error(e.message);}
    });
  }
  return {ensureToken,controlsHTML,bind,move,setArt};
}
