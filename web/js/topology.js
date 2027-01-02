/* Data-driven directed graph. Tree layout changes coordinates, never routing.
 * Full path[] supports multiple relays; legacy fields support up to two hops.
 */
(function(T){
  "use strict";
  const ns="http://www.w3.org/2000/svg";
  const make=(tag,attrs={},text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e};
  function model(s){
    const nodes=new Map([[0,{id:0,role:"GATEWAY"}],...s.nodes]),edges=new Map(),relays=new Set();
    let incomplete=0;
    for(const n of s.nodes.values()){
      if(!n.routeSnapshot||n.status==="NEVER_SEEN")continue;
      const path=T.protocol.pathOf(n.routeSnapshot);
      if(!path){incomplete++;continue}
      for(const id of path.slice(1,-1)){relays.add(id);if(!nodes.has(id))nodes.set(id,{id,role:"RELAY",status:"NEVER_SEEN"})}
      for(let i=1;i<path.length;i++){
        const key=path[i-1]+"/"+path[i],edge=edges.get(key)||{a:path[i-1],b:path[i],sources:[]};
        edge.sources.push(n);edges.set(key,edge);
      }
    }
    return {nodes,edges,relays,incomplete};
  }
  // BFS determines presentation layers only. All reported edges are retained.
  function treeLayout(graph){
    const incoming=new Map();
    for(const e of graph.edges.values()){if(!incoming.has(e.b))incoming.set(e.b,[]);incoming.get(e.b).push(e.a)}
    const depths=new Map([[0,0]]),queue=[0];
    for(let i=0;i<queue.length;i++)for(const child of incoming.get(queue[i])||[])if(!depths.has(child)){depths.set(child,depths.get(queue[i])+1);queue.push(child)}
    const deepest=Math.max(0,...depths.values());
    for(const id of graph.nodes.keys())if(!depths.has(id))depths.set(id,deepest+1);
    const layers=new Map();
    for(const [id,depth]of depths){if(!layers.has(depth))layers.set(depth,[]);layers.get(depth).push(id)}
    const width=Math.max(900,...[...layers.values()].map(ids=>Math.min(8,ids.length)*175+100)),positions={};
    let y=65;
    for(const [depth,ids]of [...layers].sort((a,b)=>a[0]-b[0])){
      ids.sort((a,b)=>a-b);
      ids.forEach((id,index)=>{const row=Math.floor(index/8),columns=Math.min(8,ids.length-row*8);positions[id]={x:width*(index%8+1)/(columns+1),y:y+row*150}});
      y+=Math.ceil(ids.length/8)*150;
    }
    const height=Math.max(390,y-70);
    return {positions,width,height};
  }
  function layoutFor(graph,style){
    const tree=treeLayout(graph);
    if(style==="horizontal"){
      const raw=Object.entries(tree.positions).map(([id,p])=>[id,{x:p.y,y:p.x}]);
      const xs=raw.map(([,p])=>p.x),ys=raw.map(([,p])=>p.y),minX=Math.min(...xs),minY=Math.min(...ys);
      const spanX=Math.max(...xs)-minX,spanY=Math.max(...ys)-minY;
      const width=Math.max(600,spanX+200),height=Math.max(350,spanY+150);
      const positions=Object.fromEntries(raw.map(([id,p])=>[id,{x:p.x-minX+(width-spanX)/2,y:p.y-minY+(height-spanY)/2}]));
      return {positions,width,height};
    }
    if(style==="radial"){
      const ids=[...graph.nodes.keys()].filter(id=>id!==0).sort((a,b)=>Number(graph.relays.has(b))-Number(graph.relays.has(a))||a-b),offsets=new Map([[0,{x:0,y:0}]]);
      let index=0,radius=160,maxRadius=160;
      while(index<ids.length){
        const count=Math.min(ids.length-index,Math.floor(2*Math.PI*radius/180));
        for(let i=0;i<count;i++){const angle=-Math.PI/2+2*Math.PI*i/count;offsets.set(ids[index++],{x:radius*Math.cos(angle),y:radius*Math.sin(angle)})}
        maxRadius=radius;radius+=160;
      }
      const width=Math.max(900,2*maxRadius+240),height=2*maxRadius+180,positions={};
      for(const [id,p]of offsets)positions[id]={x:width/2+p.x,y:height/2+p.y};
      return {positions,width,height};
    }
    return tree;
  }
  function create(svg,onSelect,onPositions){
    let positions={},pinned=new Set(),signature="",drag,zoom=1,center=null,width=900,height=390,layoutStyle="tree";
    function render(s,{connected,selected,now}){
      const graph=model(s),fresh=s.source!=="serial"||connected;
      const live=fresh&&(s.source==="file"||(s.lastNetworkAt!==null&&now-s.lastNetworkAt<=10000));
      const key=layoutStyle+"|"+[...graph.nodes.keys()].sort((a,b)=>a-b).join(",")+"|"+[...graph.edges.keys()].sort().join(",");
      if(key!==signature){
        const layout=layoutFor(graph,layoutStyle);width=layout.width;height=layout.height;
        for(const id of graph.nodes.keys())if(!pinned.has(id)||!positions[id])positions[id]=layout.positions[id];
        signature=key;if(!drag)center=null;
      }
      const cx=center?.x??width/2,cy=center?.y??height/2;
      svg.setAttribute("viewBox",[cx-width/zoom/2,cy-height/zoom/2,width/zoom,height/zoom].join(" "));
      const fragment=document.createDocumentFragment(),defs=make("defs");
      for(const [key,color]of [["on","#46dfbb"],["off","#8297ac"],["rx","#ff5673"]]){
        const m=make("marker",{id:"route-"+key,viewBox:"0 0 10 10",refX:8,refY:5,markerWidth:4,markerHeight:4,orient:"auto"});
        m.append(make("path",{d:"M0 0L10 5L0 10",fill:color}));defs.append(m);
      }fragment.append(defs);
      const forwarding=new Set();
      for(const e of graph.edges.values()){
        const active=live&&e.sources.some(n=>n.status==="ONLINE");
        const flash=s.source!=="file"&&active&&e.sources.some(n=>n.status==="ONLINE"&&n.lastSampleAt!=null&&now-n.lastSampleAt<650);
        if(active){if(e.a)forwarding.add(e.a);if(e.b)forwarding.add(e.b)}
        const a=positions[e.a],b=positions[e.b],len=Math.hypot(b.x-a.x,b.y-a.y)||1,dx=(b.x-a.x)/len,dy=(b.y-a.y)/len,type=flash?"rx":active?"on":"off";
        const x1=a.x+dx*30,y1=a.y+dy*30,x2=b.x-dx*34,y2=b.y-dy*34;
        const path=Math.abs(b.x-a.x)>Math.abs(b.y-a.y)?"M"+x1+" "+y1+"C"+(x1+x2)/2+" "+y1+" "+(x1+x2)/2+" "+y2+" "+x2+" "+y2:"M"+x1+" "+y1+"C"+x1+" "+(y1+y2)/2+" "+x2+" "+(y1+y2)/2+" "+x2+" "+y2;
        const highlighted=e.sources.some(n=>n.id===selected);
        fragment.append(make("path",{d:path,fill:"none",class:"network-edge",
          stroke:type==="rx"?"#ff5673":type==="on"?"#46dfbb":"#8297ac","stroke-width":flash?3.4:highlighted?2.8:1.5,opacity:flash||highlighted?1:.55,"stroke-dasharray":active?"":"5 5","marker-end":"url(#route-"+type+")"}));
      }
      for(const [id,n]of [...graph.nodes].sort((a,b)=>a[0]-b[0])){
        const online=id===0?live&&s.network!=null:live&&(n.status==="ONLINE"||forwarding.has(id));
        const color=online?"#46dfbb":live&&n.status==="RECOVERING"?"#ffd166":"#91a4b6",p=positions[id];
        const g=make("g",{transform:`translate(${p.x} ${p.y})`,"data-id":id,tabindex:0,role:"button","aria-label":id?"Node "+id:"Gateway"});
        if(selected===id)g.append(make("circle",{r:39,fill:"none",stroke:"#8cc9ff","stroke-width":2}));
        g.append(make("title",{},"Node "+id+(forwarding.has(id)&&n.status!=="ONLINE"?" · Có bằng chứng chuyển tiếp; trạng thái DATA riêng "+n.status:"")),
          make("circle",{r:34,fill:color,opacity:.1}),make("circle",{r:27,fill:"#173d50",stroke:color,"stroke-width":2.5}),
          make("text",{"text-anchor":"middle",y:5,fill:"white","font-size":String(id).length>6?9:14,"font-weight":600},id?String(id):"GW"),
          make("text",{"text-anchor":"middle",y:-43,fill:color,"font-size":14},id?"Node "+id+(n.role==="RELAY"||graph.relays.has(id)?" · Relay":""):"Gateway"));
        const current=online&&n.status==="ONLINE"?n.current:null;
        const desc=id?current?current.temp_c.toFixed(2)+" °C · "+current.rh_pct.toFixed(2)+" %":forwarding.has(id)&&n.status!=="ONLINE"?"Có chuyển tiếp · DATA riêng chưa online":n.status||"Chưa có trạng thái":s.network?.mode||"TREE · Chờ dữ liệu";
        g.append(make("text",{"text-anchor":"middle",y:49,fill:"#bfd6e8","font-size":11},desc));
        g.onkeydown=e=>{if(e.key==="Enter"&&id)onSelect(id)};fragment.append(g);
      }
      svg.replaceChildren(fragment);
      const note=document.getElementById("topologyNote");
      if(note)note.textContent=graph.incomplete?graph.incomplete+" tuyến nhiều chặng chưa có path đầy đủ. Web không tự dựng các chặng còn thiếu.":"Đường nối lấy từ gateway. Xếp dạng cây chỉ thay đổi vị trí. Kéo nền để di chuyển khung nhìn.";
    }
    function point(e){const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse())}
    svg.addEventListener("pointerdown",e=>{
      if(e.button!==0)return;const g=e.target.closest("g[data-id]"),p=point(e);
      drag=g?{id:Number(g.dataset.id),dx:p.x-positions[g.dataset.id].x,dy:p.y-positions[g.dataset.id].y,moved:false,x:e.clientX,y:e.clientY}:{pan:true,point:p,center:center||{x:width/2,y:height/2}};
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove",e=>{
      if(!drag)return;const p=point(e);
      if(drag.pan){center={x:drag.center.x+drag.point.x-p.x,y:drag.center.y+drag.point.y-p.y};drag.point=p;drag.center=center;return}
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.moved=true;
      positions[drag.id]={x:Math.max(90,Math.min(width-90,p.x-drag.dx)),y:Math.max(55,Math.min(height-55,p.y-drag.dy))};
    });
    svg.addEventListener("pointerup",e=>{
      if(!drag)return;const d=drag;drag=null;
      if(!d.pan){if(!d.moved&&d.id)onSelect(d.id);else{pinned.add(d.id);onPositions(positions)}}
      if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    });
    svg.addEventListener("pointercancel",()=>{drag=null});
    return {render,setPositions(p){for(const [id,v]of Object.entries(p||{}))if(T.protocol.u32(Number(id))&&Number.isFinite(v?.x)&&Number.isFinite(v?.y)){positions[id]={x:v.x,y:v.y};pinned.add(Number(id))}},
      arrange(){pinned.clear();signature="";zoom=1;center=null},setLayout(style){layoutStyle=["tree","horizontal","radial"].includes(style)?style:"tree";pinned.clear();signature="";zoom=1;center=null},zoom(factor){zoom=Math.max(.2,Math.min(6,zoom*factor))},fit(){zoom=1;center=null}};
  }
  T.topology={create,model,treeLayout,layoutFor};
})(globalThis.TW=globalThis.TW||{});
