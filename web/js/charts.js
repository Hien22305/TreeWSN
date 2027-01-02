/* Smooth display curves and realtime mean of visible samples.
 * Raw values remain untouched. Connection/session/error gaps remain separate.
 * Monotone cubic interpolation stays within each adjacent sample range.
 */
(function(T){
  "use strict";
  const ns="http://www.w3.org/2000/svg";
  const el=(tag,attrs={},text)=>{const e=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e};
  function smoothPath(points){
    if(!points.length)return "";
    let path="M"+points[0].x+" "+points[0].y;
    if(points.length<2)return path;
    const slopes=points.slice(1).map((p,i)=>(p.y-points[i].y)/(p.x-points[i].x));
    const tangent=points.map((p,i)=>i===0?slopes[0]:i===points.length-1?slopes.at(-1):(slopes[i-1]*slopes[i]<=0?0:2/(1/slopes[i-1]+1/slopes[i])));
    // Clamp tangents to prevent interpolation overshoot between raw readings.
    for(let i=0;i<slopes.length;i++){
      if(slopes[i]===0){tangent[i]=tangent[i+1]=0;continue}
      const a=tangent[i]/slopes[i],b=tangent[i+1]/slopes[i],length=Math.hypot(a,b);
      if(length>3){tangent[i]=3*a/length*slopes[i];tangent[i+1]=3*b/length*slopes[i]}
    }
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=(b.x-a.x)/3;
      path+="C"+(a.x+dx)+" "+(a.y+tangent[i-1]*dx)+" "+(b.x-dx)+" "+(b.y-tangent[i]*dx)+" "+b.x+" "+b.y;
    }
    return path;
  }
  function connected(a,b){
    return a&&a.connectionEpoch===b.connectionEpoch&&a.gatewayEpoch===b.gatewayEpoch&&a.message.session===b.message.session&&a.segment===b.segment&&b.at>a.at&&b.at-a.at<=Math.max(8000,3*(b.message.interval_ms||2000));
  }
  function segments(points,value,x,y){
    const out=[];let group=[],previous=null;
    for(const p of points){
      const v=value(p);
      if(!Number.isFinite(v)){if(group.length)out.push(group);group=[];previous=null;continue}
      if(!connected(previous,p)){if(group.length)out.push(group);group=[]}
      group.push({x:x(p.at),y:y(v),entry:p,value:v});previous=p;
    }
    if(group.length)out.push(group);return out;
  }
  function draw(host,entries,series){
    host.replaceChildren();
    const points=entries.slice(-500),values=points.flatMap(p=>series.map(s=>s.value(p)).filter(Number.isFinite));
    if(!values.length){host.textContent="Chưa có dữ liệu hợp lệ";return}
    const min=Math.min(...values),max=Math.max(...values),padding=Math.max((max-min)*.1,.1);
    const lo=min-padding,hi=max+padding,start=points[0].at,end=points.at(-1).at;
    const x=at=>55+550*(at-start)/(end-start||1),y=v=>160-140*(v-lo)/(hi-lo);
    const svg=el("svg",{viewBox:"0 0 620 210",role:"img","aria-label":series.map(s=>s.name).join(", ")});
    for(let i=0;i<3;i++){const py=20+i*70;svg.append(el("path",{d:`M55 ${py}H605`,stroke:"#e1e9ef"}),el("text",{x:0,y:py+5,fill:"#587084","font-size":12},(hi-(hi-lo)*i/2).toFixed(1)))}
    const legend=document.createElement("div");legend.className="chart-legend";
    for(const s of series){
      const valid=points.map(s.value).filter(Number.isFinite),average=valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null;
      const groups=segments(points,s.value,x,y);
      for(const group of groups){
        svg.append(el("path",{d:smoothPath(group),fill:"none",stroke:s.color,"stroke-width":2.4,"stroke-linecap":"round","stroke-linejoin":"round",class:"chart-data"}));
        if(average!==null)svg.append(el("path",{d:"M"+group[0].x+" "+y(average)+"H"+group.at(-1).x,fill:"none",stroke:s.color,"stroke-width":1.5,"stroke-dasharray":"7 5",opacity:.8,class:"chart-average","data-mean":average}));
      }
      const label=document.createElement("span");label.style.setProperty("--series",s.color);
      label.textContent=s.name+" · TB "+(average===null?"—":average.toFixed(2))+" · n="+valid.length;legend.append(label);
    }
    svg.append(el("text",{x:55,y:194,fill:"#587084","font-size":12},new Date(start).toLocaleTimeString()),
      el("text",{x:605,y:194,"text-anchor":"end",fill:"#587084","font-size":12},new Date(end).toLocaleTimeString()));
    const hover=el("g",{"pointer-events":"none"}),hint=document.createElement("small");
    function hoverAt(ratio){
      const target=start+ratio*(end-start),nearest=points.reduce((a,b)=>Math.abs(b.at-target)<Math.abs(a.at-target)?b:a);
      hover.replaceChildren(el("path",{d:"M"+x(nearest.at)+" 20V160",stroke:"#899bad","stroke-dasharray":"3 4"}));
      hint.textContent=new Date(nearest.at).toLocaleTimeString()+" · DATA seq "+nearest.message.seq+
        (nearest.message.rtt_new?" · RTT seq "+nearest.message.rtt_seq:"")+" · "+
        series.map(s=>s.name+" "+(Number.isFinite(s.value(nearest))?s.value(nearest):"—")).join(" · ");
    }
    const resetHint=()=>{hint.textContent="Nét liền = dữ liệu · Nét đứt = trung bình các số hợp lệ trong tối đa 500 bản ghi đang hiển thị."};
    resetHint();svg.append(hover);
    svg.onpointermove=e=>{const rect=svg.getBoundingClientRect(),sx=(e.clientX-rect.left)/rect.width*620,ratio=Math.max(0,Math.min(1,(sx-55)/550));host.dataset.cursorRatio=String(ratio);hoverAt(ratio)};
    svg.onpointerleave=()=>{delete host.dataset.cursorRatio;hover.replaceChildren();resetHint()};
    if(host.dataset.cursorRatio!==undefined)hoverAt(Number(host.dataset.cursorRatio));
    host.append(legend,svg,hint);
  }
  T.charts={draw,smoothPath,segments};
})(globalThis.TW=globalThis.TW||{});
