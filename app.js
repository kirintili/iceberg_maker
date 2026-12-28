const $=id=>document.getElementById(id);
const BASE=120;
const berg=$("berg");
const tiers=Array.from({length:7},(_,i)=>{
 const s=document.createElement("section");s.className="tier";s.style.minHeight="170px";s.setAttribute("aria-label","Tier "+(i+1));
 const c=document.createElement("div");c.className="chips";
 s.append(c);berg.append(s);
 $("depth").add(new Option("Tier "+(i+1),i));$("move").add(new Option("Tier "+(i+1),i));
 return c;
});
berg.insertAdjacentHTML("afterbegin",'<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="z-index:1;pointer-events:none"><polygon fill="#fff" opacity=".22" points="50,3 57,11 62,9 70,20 79,24 76,36 91,50 84,62 89,74 70,88 58,97 44,91 27,86 14,70 20,58 9,45 26,32 24,23 36,18 40,10"/></svg>');

let db,assets,facts={},pics={},open=null,armed=false;
const item=k=>k&&(k.startsWith("pics/")?pics:facts)[k.split("/")[1]];
const say=t=>$("status").textContent=t;
const fail=()=>say("That didn’t save. Reload the page and sign in again.");

const width=scale=>BASE*Math.min(250,Math.max(50,+scale||100))/100+"px";
function show(key){
 const f=item(key),pic=key.startsWith("pics/");open=key;armed=false;
 $("full").textContent=pic?"":f.text;
 if(pic){const i=new Image();i.src=picUrl(f.asset);i.alt="Picture";$("full").append(i);$("size").value=f.scale;$("pct").textContent=f.scale+"%"}
 $("sizing").hidden=!pic;
 $("by").textContent=f.who?"Added by "+f.who:"";$("move").value=f.depth;$("del").textContent="Remove";$("dlg").showModal();
}
const clamp=(v,max)=>Math.min(Math.max(v,0),Math.max(max,0));
// x is 0-100 across the free width, so items stay inside on any screen; y is pixels from the top
function place(b,x,y){
 Object.assign(b.style,{position:"absolute",zIndex:2,left:clamp(x,100)+"%",top:Math.max(+y,0)+"px",transform:"translateX(-"+clamp(x,100)+"%)"});
}
let dragging=false;
function draggable(b,key){
 let moved=false;
 b.style.touchAction="none";b.style.cursor="grab";
 if(!key.startsWith("pics/"))b.style.maxWidth="min(320px,100%)";
 b.onclick=()=>{if(!moved)show(key);moved=false};
 b.onpointerdown=e=>{
  if(e.button)return;
  moved=false;
  const start=b.getBoundingClientRect(),dx=e.clientX-start.left,dy=e.clientY-start.top;
  let pos=null;
  b.setPointerCapture(e.pointerId);
  b.onpointermove=m=>{
   if(!pos&&Math.hypot(m.clientX-e.clientX,m.clientY-e.clientY)<6)return;
   moved=dragging=true;
   const area=berg.getBoundingClientRect(),free=area.width-start.width;
   pos={x:free>0?clamp(m.clientX-dx-area.left,free)/free*100:0,y:Math.round(clamp(m.clientY-dy-area.top,area.height-start.height))};
   if(b.parentNode!==berg){berg.append(b);b.style.width=start.width+"px";b.setPointerCapture(e.pointerId)}
   place(b,pos.x,pos.y);
  };
  b.onpointerup=b.onpointercancel=async()=>{
   b.onpointermove=b.onpointerup=b.onpointercancel=null;
   if(!pos)return;
   dragging=false;
   const tier=Math.max(0,tiers.findLastIndex(t=>t.parentNode.offsetTop<=pos.y+start.height/2));
   const dy=Math.max(0,Math.round(pos.y-tiers[tier].parentNode.offsetTop));
   try{await db.doc(key).update({x:pos.x,dy,y:null,depth:tier})}catch(err){fail()}
   render();
  };
 };
}
function render(){
 if(dragging)return;
 berg.querySelectorAll(":scope>button,section>button").forEach(b=>b.remove());
 tiers.forEach(t=>t.textContent="");
 [...Object.entries(facts).map(([id,f])=>["facts/"+id,f]),...Object.entries(pics).map(([id,f])=>["pics/"+id,f])]
 .sort((a,b)=>a[1].at-b[1].at).forEach(([key,f])=>{
  const b=document.createElement("button");
  if(key.startsWith("pics/")){
   b.className="pic";b.style.width=width(f.scale);
   const i=new Image();i.src=picUrl(f.asset);i.alt=f.who?"Picture added by "+f.who:"Picture";b.append(i);
  }else{b.className="chip";b.textContent=f.text}
  draggable(b,key);
  const depth=tiers[f.depth]?f.depth:0;
  // dy is measured from the item's own tier; older items stored y from the top of the iceberg
  const dy=Number.isFinite(f.dy)?f.dy:Number.isFinite(f.y)?f.y-depth*170:null;
  if(Number.isFinite(f.x)&&dy!==null){place(b,f.x,dy);tiers[depth].parentNode.append(b)}
  else
  (tiers[f.depth]||tiers[0]).append(b);
 });
 fit();
 berg.querySelectorAll("img").forEach(i=>i.onload=fit);
}
// each tier grows to hold whatever was dropped in it
function fit(){
 tiers.forEach(t=>{
  const s=t.parentNode;
  const bottom=Math.max(0,...[...s.querySelectorAll(":scope>button")].map(b=>b.offsetTop+b.offsetHeight+10));
  s.style.minHeight=Math.max(170,bottom)+"px";
 });
 // the waterline stays at the end of tier 1; extra depth below the picture is dark water
 berg.style.backgroundSize="100% "+tiers[0].parentNode.offsetHeight*7+"px";
}
async function move(key,depth){
 if(!item(key)||item(key).depth===depth)return;
 try{await db.doc(key).update({depth,x:null,y:null,dy:null})}catch(e){fail()}
}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
async function addPic(file){
 $("addpic").disabled=true;say("Uploading the picture…");
 try{
  let blob=file;
  if(file.type!=="image/gif"){
   const img=await createImageBitmap(file),k=Math.min(1,900/Math.max(img.width,img.height)),c=document.createElement("canvas");
   c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
   blob=await new Promise(res=>c.toBlob(res,"image/png"));
  }
  const up=await assets.upload(blob);
  await db.doc("pics/"+newId()).set({asset:up.id,scale:100,depth:+$("depth").value,who:$("who").value.trim(),at:Date.now()});
  say("Picture added. Select it to resize it.");
 }catch(e){say("The picture didn’t upload. "+(e&&e.message||""))}
 $("addpic").disabled=false;
}
$("addpic").onclick=()=>$("file").click();
$("file").onchange=()=>{const f=$("file").files[0];$("file").value="";if(f)addPic(f)};
$("size").oninput=()=>$("pct").textContent=$("size").value+"%";
$("size").onchange=async()=>{try{await db.doc(open).update({scale:+$("size").value})}catch(e){fail()}};
async function add(){
 const text=$("text").value.trim();
 if(!text||$("add").disabled)return;
 const who=$("who").value.trim();
 try{localStorage.setItem("who",who)}catch(e){}
 $("add").disabled=true;
 try{await db.doc("facts/"+newId()).set({text,who,depth:+$("depth").value,at:Date.now()});$("text").value="";say("Fact added.")}catch(e){fail()}
 $("add").disabled=false;
}
$("add").onclick=add;
$("text").onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)add()};
$("move").onchange=()=>{move(open,+$("move").value);$("dlg").close()};
$("close").onclick=()=>$("dlg").close();
$("del").onclick=async()=>{
 if(!armed){armed=true;$("del").textContent="Confirm removal";return}
 $("dlg").close();
  const f=item(open),key=open;
 try{await db.doc(key).delete()}catch(e){fail();return}

};
$("title").onchange=async()=>{try{await db.doc("meta/title").set({text:$("title").value})}catch(e){fail()}};
try{$("who").value=localStorage.getItem("who")||""}catch(e){}

(async()=>{
 const timer=setTimeout(()=>say("Still loading. Check your connection and config.js."),10000);
 try{({db,assets}=await connect())}catch(e){clearTimeout(timer);say("Couldn’t connect. Check config.js and reload.");return}
 const lost=()=>{clearTimeout(timer);say("Couldn’t load the iceberg. Try reopening the page.")};
 db.collection("facts").onSnapshot(s=>{
  clearTimeout(timer);
  facts={};s.docs.forEach(d=>facts[d.id]=d.data());render();
  $("add").disabled=false;$("title").disabled=false;
  say(s.docs.length?"Select a fact or picture to change it, or drag it anywhere.":"No facts yet. Add the first one.");
 },lost);
 db.collection("pics").onSnapshot(s=>{pics={};s.docs.forEach(d=>pics[d.id]=d.data());render()},lost);
 $("addpic").hidden=false;
 db.doc("meta/title").onSnapshot(s=>{if(s.exists&&document.activeElement!==$("title"))$("title").value=s.data().text},()=>{});
})();
