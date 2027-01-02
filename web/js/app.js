/* Application composition.
 * Owns UI, local preferences and capture lifecycle; never owns radio decisions.
 * All inputs use protocol -> store -> persistence -> views.
 */
(function(T){
  "use strict";
  const $=id=>document.getElementById(id),put=(id,v)=>$(id).textContent=v;
  const fmt=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):"—";
  const element=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e};
  const time=v=>new Date(v).toLocaleTimeString();
  let capture=T.store.create("serial","Chưa kết nối"),selected=null,session=null,mode="idle",connection="disconnected",simulation,
    preferences={rooms:{},limits:{},positions:{}},dirty=false,renderPending=false,persistBusy=false,currentResult=null,lastSaved=0,savePromise=null;
  const names={ONLINE:"Đang hoạt động",OFFLINE:"Không phản hồi",RECOVERING:"Đang phục hồi",NEVER_SEEN:"Chưa có DATA"};
  function notice(message){put("notice",message)}
  function active(){return mode==="live"||mode==="simulation"}
  function gatewayAvailable(){
    if(!active())return !!capture.network;
    return (mode==="simulation"||connection==="connected")&&capture.lastNetworkAt!==null&&Date.now()-capture.lastNetworkAt<=10000;
  }
  function stateName(n){return !active()||gatewayAvailable()?names[n.status]:"Chưa xác minh · "+names[n.status]}
  function room(id){return preferences.rooms[id]||"Node "+id}
  function choose(id){selected=Number(id);session=null;$("node").value=String(id);loadPreferenceFields();render()}
  function selectedSession(){
    const sessions=[...new Set(capture.samples.filter(p=>p.message.id===selected).map(p=>p.message.session))];
    const current=capture.nodes.get(selected)?.session;
    if(current!=null&&!sessions.includes(current))sessions.push(current);
    if(session===null||!sessions.includes(session))session=current??sessions.at(-1)??null;
    const signature=sessions.join("/");
    if($("session").dataset.options!==signature){
      $("session").replaceChildren(...sessions.map(s=>new Option(String(s),String(s))));$("session").dataset.options=signature;
    }
    if(session!==null)$("session").value=String(session);
    return session;
  }
  const topology=T.topology.create($("topology"),choose,p=>{
    preferences.positions=p;void savePreferences();
  });
  $("arrangeTree").onclick=()=>{topology.arrange();preferences.positions={};void savePreferences();scheduleRender()};
  $("networkLayout").onchange=()=>{preferences.networkLayout=$("networkLayout").value;preferences.positions={};topology.setLayout(preferences.networkLayout);void savePreferences();scheduleRender()};
  $("zoomIn").onclick=()=>topology.zoom(1.35);
  $("zoomOut").onclick=()=>topology.zoom(1/1.35);
  $("fitNetwork").onclick=()=>topology.fit();
  async function savePreferences(){try{await T.storage.setPreferences(preferences)}catch(e){notice("Không lưu được cấu hình web · "+e.message)}}
  function ingest(line,options={}){
    T.store.ingestLine(capture,line,{...options,limits:preferences.limits});dirty=true;scheduleRender();
  }
  const serial=T.serial.create({
    onLine:line=>ingest(line),
    onGap:reason=>{T.store.gap(capture,reason);dirty=true;notice(reason);scheduleRender()},
    onState:(value,detail)=>{connection=value;put("connect",value==="disconnected"?"Kết nối COM":"Ngắt COM");if(value==="error")notice(detail);scheduleRender()}
  });
  function scheduleRender(){if(renderPending)return;renderPending=true;requestAnimationFrame(()=>{renderPending=false;render()})}
  function setInputLock(){
    const locked=active();for(const id of ["example","import","archives"])$(id).disabled=locked;
    $("connect").disabled=mode==="simulation";$("simulate").disabled=mode==="live";
    $("simulationPanel").hidden=mode!=="simulation";put("simulate",mode==="simulation"?"Dừng mô phỏng":"Mô phỏng");
  }
  function page(){
    const key=location.hash.slice(1),current=["overview","node","measure","events"].includes(key)?key:"overview";
    for(const view of document.querySelectorAll("[data-view]"))view.hidden=view.id!=="view-"+current;
    for(const link of document.querySelectorAll("nav a"))link.classList.toggle("active",link.hash==="#"+current);
    return current;
  }
  function overview(){
    const n=capture.network,available=gatewayAvailable(),online=n?.online??0;
    const summaries=[["Gateway",active()?available?"Đang nhận":"Chờ / gián đoạn":n?"Bản ghi":"Chưa kết nối",active()?mode==="simulation"?"Dữ liệu giả lập":"USB Serial 115200":"Trạng thái cuối bản ghi"],
      ["Nguồn cảm biến",n?.total_nodes??capture.nodes.size,capture.nodes.size+" ID đã quan sát"],
      ["Online theo gateway",online,"RECOVERING nằm trong offline"],
      ["Cần theo dõi",n?(n.offline+n.never_seen):"—","Không đồng nghĩa với mất nguồn"]];
    $("summary").replaceChildren(...summaries.map(([k,v,sub])=>{const a=element("article");a.append(element("small",k),element("strong",v),element("small",sub));return a}));
    put("networkMode",n?.mode||"TREE");put("networkInfo",n?"CH "+n.channel+" · PAN "+n.pan:"Mặc định cây · Chờ gateway");
    put("nodeCount",capture.nodes.size+" ID đã quan sát");
    const search=$("search").value.trim().toLowerCase(),filter=$("filter").value,buttons=[],rows=[],relays=T.topology.model(capture).relays;
    for(const node of capture.nodes.values()){
      const m=node.latest||node.snapshot||{},current=(!active()||available)?node.current:null;
      const button=element("button",undefined,"device"+(selected===node.id?" selected":""));
      button.append(element("b",room(node.id)),element("span",stateName(node),"state "+(available||!active()?node.status:"")));
      button.append(element("strong",current?fmt(current.temp_c)+" °C":"— °C"),element("small",(current?fmt(current.rh_pct)+" % RH":"— % RH")+" · "+(node.role==="RELAY"||relays.has(node.id)?"Đo và chuyển tiếp":node.role==="UNKNOWN"?"Chưa có vai trò được báo":"Nguồn đo")));
      button.onclick=()=>choose(node.id);
      if((room(node.id)+" node "+node.id).toLowerCase().includes(search)&&(!filter||node.status===filter))buttons.push(button);
      const tr=document.createElement("tr"),first=document.createElement("td"),b=element("button","Node "+node.id,"table-button");b.onclick=()=>choose(node.id);first.append(b);tr.append(first);
      for(const value of [stateName(node),fmt(current?.temp_c),fmt(current?.rh_pct),node.routeSnapshot?.route||"—",m.lqi_last_hop??m.lqi??"—",fmt(node.latest?.pdr_window_pct)+" %",m.sensor_status||"—"])tr.append(element("td",value));
      rows.push(tr);
    }
    const scroll=$("directory").scrollTop;$("directory").replaceChildren(...buttons);$("directory").scrollTop=scroll;
    $("fleetRows").replaceChildren(...rows);
  }
  function details(){
    const node=capture.nodes.get(selected)||{status:"NEVER_SEEN"},sid=selectedSession(),m=node.latest||node.snapshot||{};
    const lastInSession=capture.samples.findLast(p=>p.message.id===selected&&p.message.session===sid&&p.message.is_latest);
    const routeMessage=node.session===sid?node.routeSnapshot:lastInSession?.message;
    const route=T.protocol.pathOf(routeMessage||{});
    const routeLabel=route?route.map(id=>id===0?"Gateway":String(id)).join(" → "):routeMessage?.hops?"Chưa đủ tuyến "+routeMessage.hops+" chặng":"Chưa có tuyến được báo";
    put("nodeTitle",selected===null?"Chưa có node · Chờ dữ liệu":(preferences.rooms[selected]?room(selected)+" · ":"")+"Node "+selected+" · "+routeLabel);
    const points=capture.samples.filter(p=>p.message.id===selected&&p.message.session===sid);
    const rtt=capture.rtt.filter(p=>p.message.id===selected&&p.message.session===sid);
    const r=T.measurements.describe(rtt.map(p=>p.message.rtt_ms)),current=(!active()||gatewayAvailable())?node.current:null;
    const stats=[["Nhiệt độ",fmt(current?.temp_c)+" °C","Số đo hiện tại hợp lệ"],["Độ ẩm",fmt(current?.rh_pct)+" %","Số đo hiện tại hợp lệ"],
      ["RTT trung bình",fmt(r.mean)+" ms",r.count+" RTT mới trong session đang chọn"],["PDR cửa sổ",fmt(node.latest?.pdr_window_pct)+" %","Theo bản tin mới nhất của gateway"]];
    $("nodeSummary").replaceChildren(...stats.map(([k,v,sub])=>{const e=element("article");e.append(element("small",k),element("strong",v),element("small",sub));return e}));
    put("nodeInfo",stateName(node)+" · Session "+(sid??"—")+" · Mẫu mode "+(m.mode||"—")+" · Nguồn addr "+(m.source_addr??"—")+" · Chặng cuối addr "+(m.last_hop_addr??m.addr??"—")+" · Cảm biến "+(m.sensor_status||"—"));
    const measure=k=>p=>p.liveEligible&&T.store.sensorOK(p.message)?p.message[k]:null;
    T.charts.draw($("chartTemp"),points,[{name:"Nhiệt độ °C",color:"#008b78",value:measure("temp_c")}]);
    T.charts.draw($("chartHumidity"),points,[{name:"Độ ẩm %",color:"#367ac2",value:measure("rh_pct")}]);
    T.charts.draw($("chartLqi"),points,[{name:"Chặng đầu",color:"#9972cc",value:p=>p.message.first_hop_lqi??p.message.lqi_source_router},{name:"Chặng cuối",color:"#257e90",value:p=>p.message.lqi_last_hop??p.message.lqi}]);
    T.charts.draw($("chartRtt"),rtt,[{name:"RTT ms",color:"#be7c19",value:p=>p.message.rtt_ms}]);
    put("samplesTitle",selected===null?"Nhật ký mẫu · Chờ dữ liệu":"Nhật ký mẫu · Node "+selected+" · Session "+(sid??"—"));
    put("sampleCount","Hiện "+Math.min(points.length,200)+" / "+points.length+" mẫu duy nhất · mới nhất trước");
    $("sampleRows").replaceChildren(...points.slice(-200).reverse().map(p=>{
      const x=p.message,tr=document.createElement("tr");
      for(const v of [x.seq,time(p.at),x.gw_ms,fmt(x.temp_c),fmt(x.rh_pct),(x.first_hop_lqi??"—")+" / "+(x.lqi_last_hop??x.lqi??"—"),x.relay??"—",x.rtt_seq,x.rtt_ms??"—",String(x.is_latest)+" / "+x.online])tr.append(element("td",v));
      return tr;
    }));
    put("nodeRaw",JSON.stringify({status:node.snapshot,sample:node.latest},null,2));
    const a=capture.alarms.get(selected);
    put("alarmState","Ngưỡng chỉ được đánh giá khi có số đo hiện tại hợp lệ. "+(!current?"Hiện chưa có số đo hợp lệ.":a?"Lần đánh giá gần nhất "+a.state+" · "+fmt(a.value)+" °C":"Chưa có đánh giá."));
  }
  function measurements(){
    const sid=selectedSession(),entries=capture.statistics.filter(p=>p.message.id===selected&&p.message.session===sid);
    put("measureSource",(selected===null?"Chưa chọn node":"Node "+selected)+" · Session "+(sid??"—")+" · "+entries.length+" mốc. Chọn node và session ở trang Chi tiết node.");
    for(const id of ["statsA","statsB"]){
      const select=$(id),signature=entries.map(e=>e.index).join("/");
      if(select.dataset.options===signature)continue;
      const old=select.value;select.replaceChildren(...entries.map(e=>new Option("#"+e.index+" · queued "+e.message.queued+" · "+time(e.at),String(e.index))));
      select.dataset.options=signature;
      if(entries.some(e=>String(e.index)===old))select.value=old;
      else if(id==="statsB"&&entries.length)select.selectedIndex=entries.length-1;
    }
    if(currentResult)showResult(currentResult);
  }
  function showResult(result){
    put("measureResult",result.valid?"N = "+result.N+" · Δqueued = "+result.delta.queued+" · PDR truyền "+fmt(result.pdr)+" % · Đầy đủ dữ liệu "+fmt(result.completeness)+" % · ACK "+fmt(result.ack)+" % · RTT mean "+fmt(result.rtt.mean)+" ms · p95 "+fmt(result.rtt.p95)+" ms · "+result.rtt.count+" RTT quan sát. Chốt theo dữ liệu nhận đến "+result.observedUntil:result.reason);
  }
  function eventView(){
    $("eventRows").replaceChildren(...capture.events.slice(-300).reverse().map(e=>{
      const m=e.message,tr=document.createElement("tr");for(const v of [time(e.at),m.type,m.id??"—",m.event||m.status||"—",m.recovery_ms??"—"])tr.append(element("td",v));return tr;
    }));
    put("diagnostics",JSON.stringify({messages:capture.entries.length,samples:capture.samples.length,rtt:capture.rtt.length,parserErrors:capture.errors,ignored:capture.ignored,gaps:capture.gaps,last:capture.entries.at(-1)},null,2));
  }
  function render(){
    const ids=[...capture.nodes.keys()].sort((a,b)=>a-b),select=$("node"),signature=ids.join("/");
    if(!ids.includes(selected)){selected=ids[0]??null;session=null;loadPreferenceFields()}
    if(select.dataset.ids!==signature){
      select.replaceChildren(...ids.map(id=>new Option("Node "+id,String(id))));select.dataset.ids=signature;
    }
    select.disabled=!ids.length;if(selected!==null)select.value=String(selected);
    setInputLock();const current=page();
    const label=mode==="live"?connection==="connected"?gatewayAvailable()?"COM · Đang nhận":"COM · Chờ network":"COM · "+connection:mode==="simulation"?"MÔ PHỎNG":"Xem lại / chưa kết nối";
    put("connection",label);put("sourceLabel",capture.label+" · "+capture.entries.length+" bản ghi · "+capture.samples.length+" DATA duy nhất");
    if(current==="overview")overview();
    if(current==="node")details();
    if(current==="measure")measurements();
    if(current==="events")eventView();
  }
  async function flush(){
    if(persistBusy){await savePromise.catch(()=>{});if(dirty)await flush();return}
    if(!dirty)return;
    persistBusy=true;dirty=false;
    savePromise=T.storage.save(capture);
    try{await savePromise;lastSaved=Date.now();put("saveStatus","Đã lưu trên trình duyệt lúc "+time(lastSaved))}
    catch(e){dirty=true;put("saveStatus","Lưu thất bại · "+e.message+" · Hãy xuất dữ liệu")}
    finally{persistBusy=false}
  }
  async function archiveList(){
    try{const list=await T.storage.list(),selectedId=$("archives").value;$("archives").replaceChildren(new Option("Chọn lần ghi…",""),...list.map(x=>new Option(x.label+" · "+x.source,x.id)));$("archives").value=selectedId}catch(e){put("saveStatus","Không đọc được IndexedDB · "+e.message)}
  }
  async function changeCapture(next,newMode){
    await flush();capture=next;mode=newMode;session=null;currentResult=null;
    $("session").dataset.options="";$("statsA").dataset.options="";$("statsB").dataset.options="";
    render();await archiveList();
  }
  function loadPreferenceFields(){
    const p=preferences.limits[selected]||{low:10,high:35};
    $("room").value=preferences.rooms[selected]||"";$("low").value=p.low;$("high").value=p.high;
    for(const el of $("preferences").querySelectorAll("input,button"))el.disabled=selected===null;
  }
  $("connect").onclick=async()=>{
    if(mode==="live"){
      await serial.stop();T.store.gap(capture,"Người dùng ngắt COM");capture.endedAt=new Date().toISOString();dirty=true;mode="history";await flush();render();return;
    }
    try{await changeCapture(T.store.create("serial","COM · "+new Date().toLocaleString()),"live");await serial.connect()}
    catch(e){mode="history";notice(e.message);render()}
  };
  $("import").onclick=()=>$("file").click();
  async function readText(raw,label,source="file"){
    await changeCapture(T.store.create(source,label),"history");
    for(const line of raw.split(/\r?\n/))ingest(line,{useRecorded:true});
    capture.endedAt=new Date().toISOString();dirty=true;
    notice("Đã nhập "+capture.samples.length+" DATA duy nhất. "+capture.errors+" dòng JSON lỗi; "+capture.gaps.length+" mốc gián đoạn. Dữ liệu xem lại không biểu thị trạng thái online hiện tại.");
    render();await flush();await archiveList();
  }
  $("file").onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{
      const raw=await f.text();let saved;
      try{saved=JSON.parse(raw)}catch{}
      if(saved?.format==="treewsn-web-1"&&saved.capture){await changeCapture(T.store.fromJSON(saved.capture),"history");notice("Đã mở bản xuất đầy đủ. Ngưỡng trên máy hiện tại được giữ nguyên.")}
      else await readText(raw,f.name);
    }catch(error){notice(error.message)}finally{e.target.value=""}
  };
  $("example").onclick=()=>readText(T.example,"Fixture kiểm thử gateway · không phải RF","fixture");
  async function startSimulation(){
    await changeCapture(T.store.create("simulation","MÔ PHỎNG · "+$("simulationCount").value+" node · "+new Date().toLocaleString()),"simulation");
    $("scenario").value="normal";simulation=T.simulation.create(line=>ingest(line),{count:Number($("simulationCount").value),topology:$("simulationTopology").value});
    simulation.start();notice("Dữ liệu mô phỏng, không sử dụng làm kết quả đo RF.");render();
  }
  $("simulate").onclick=async()=>{
    if(mode==="simulation"){simulation.stop();capture.endedAt=new Date().toISOString();dirty=true;mode="history";render();await flush();await archiveList();return}
    await startSimulation();
  };
  for(const id of ["simulationCount","simulationTopology"])$(id).onchange=async()=>{if(mode==="simulation"){simulation.stop();capture.endedAt=new Date().toISOString();dirty=true;await startSimulation()}};
  $("scenario").onchange=()=>simulation?.setMode($("scenario").value);
  $("archives").onchange=async()=>{try{const s=await T.storage.load($("archives").value);if(s){await changeCapture(s,"history");notice("Đang xem dữ liệu đã lưu, không phải trạng thái trực tiếp.")}}catch(e){notice(e.message)}};
  $("node").onchange=()=>{selected=Number($("node").value);session=null;currentResult=null;loadPreferenceFields();render()};
  $("session").onchange=()=>{session=Number($("session").value);currentResult=null;render()};
  for(const id of ["search","filter"])$(id).addEventListener(id==="search"?"input":"change",scheduleRender);
  $("preferences").onsubmit=async e=>{
    e.preventDefault();const low=Number($("low").value),high=Number($("high").value);
    if(!Number.isFinite(low)||!Number.isFinite(high)||low>=high){notice("Ngưỡng thấp phải nhỏ hơn ngưỡng cao.");return}
    preferences.rooms[selected]=$("room").value.trim();preferences.limits[selected]={low,high};await savePreferences();notice("Đã lưu ngưỡng tại máy tính. Không có lệnh gửi xuống gateway.");render();
  };
  $("calculate").onclick=()=>{
    const A=capture.statistics.find(e=>e.index===Number($("statsA").value)),B=capture.statistics.find(e=>e.index===Number($("statsB").value));
    currentResult=T.measurements.interval(capture,A,B);showResult(currentResult);
  };
  $("experiment").onsubmit=e=>{
    e.preventDefault();if(selected===null){notice("Chưa có node để đo.");return}(capture.experiments??=[]).push({at:new Date().toISOString(),test:$("test").value,id:selected,session:selectedSession(),conditions:$("conditions").value,method:$("method").value,network:capture.network,result:currentResult});
    dirty=true;put("experimentSaved","Đã ghi chú trong lần ghi hiện tại. Kèm khi xuất dữ liệu.");void flush();
  };
  $("markFault").onclick=()=>{
    if(selected===null){notice("Chưa có node để đánh dấu.");return}
    const at=Date.now();capture.events.push({at,index:capture.entries.length,message:{type:"web_event",event:"WEB_MANUAL_HARDWARE_MARK",id:selected}});dirty=true;notice("Đã đánh dấu thời gian PC. Ghi nội dung thao tác trong ghi chú bài thử.");render();
  };
  $("reference").onsubmit=e=>{
    e.preventDefault();if(selected===null){notice("Chưa có node để đo.");return}const reference=Number($("referenceTemp").value),measured=Number($("measuredTemp").value);
    if(!Number.isFinite(reference)||!Number.isFinite(measured))return;
    (capture.references??=[]).push({id:selected,session:selectedSession(),at:new Date().toISOString(),reference,measured,error:measured-reference,notes:$("referenceNotes").value});
    const rows=capture.references.filter(r=>r.id===selected),errors=rows.map(r=>r.error),avg=errors.reduce((a,b)=>a+b,0)/errors.length;
    const mae=errors.reduce((a,b)=>a+Math.abs(b),0)/errors.length,sd=errors.length>1?Math.sqrt(errors.reduce((a,b)=>a+(b-avg)**2,0)/(errors.length-1)):null;
    put("referenceResult",rows.length+" cặp · Sai số trung bình "+fmt(avg)+" °C · MAE "+fmt(mae)+" °C · SD sai số "+fmt(sd)+" °C. Độ lặp lại chỉ diễn giải khi điều kiện ổn định.");dirty=true;void flush();
  };
  $("energy").onsubmit=e=>{
    e.preventDefault();
    if(selected===null){notice("Chưa có node để đo.");return}
    try{
      const period=Number($("energyPeriod").value),battery=Number($("battery").value);
      const states=$("energyStates").value.trim().split(/\r?\n/).map(line=>{const [name,ma,ms,...extra]=line.split(",");if(extra.length||!name||!ma?.trim()||!ms?.trim())throw Error("Mỗi dòng cần tên,mA,ms");return {name:name.trim(),ma:Number(ma),ms:Number(ms)}});
      if(!states.length||!Number.isFinite(period)||period<=0||!Number.isFinite(battery)||battery<=0||states.some(s=>!Number.isFinite(s.ma)||s.ma<0||!Number.isFinite(s.ms)||s.ms<=0))throw Error("Số liệu năng lượng không hợp lệ");
      if(Math.abs(states.reduce((sum,s)=>sum+s.ms,0)-period)>1)throw Error("Tổng thời gian các trạng thái phải bằng chu kỳ, các trạng thái không chồng lặp");
      const average=states.reduce((sum,s)=>sum+s.ma*s.ms,0)/period;
      const result={at:new Date().toISOString(),id:selected,period,battery,states,average,idealHours:average>0?battery/average:null,method:$("energyMethod").value};
      (capture.energy??=[]).push(result);dirty=true;
      put("energyResult","Dòng trung bình "+fmt(average)+" mA · Pin lý tưởng "+fmt(result.idealHours)+" giờ. Chưa tính suy giảm pin và hiệu suất nguồn. Đã lưu "+capture.energy.length+" cấu hình để so sánh khi xuất.");void flush();
    }catch(error){put("energyResult",error.message)}
  };
  function csv(rows){
    const keys=[...new Set(rows.flatMap(Object.keys))],quote=v=>{let str=v==null?"":typeof v==="object"?JSON.stringify(v):String(v);if(typeof v==="string"&&/^\s*[=+@-]/.test(str))str="'"+str;return '"'+str.replaceAll('"','""')+'"'};
    return "\uFEFF"+[keys.map(quote).join(","),...rows.map(r=>keys.map(k=>quote(r[k])).join(","))].join("\r\n");
  }
  function download(name,data,type){
    const link=element("a");link.download=name;link.href=URL.createObjectURL(new Blob([data],{type}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  }
  $("export").onclick=()=>{
    const name=(capture.source==="simulation"||capture.source==="fixture"?"SYNTHETIC-":"")+capture.id;
    download(name+".json",JSON.stringify({format:"treewsn-web-1",exportedAt:new Date().toISOString(),capture:T.store.toJSON(capture),preferences,selectedResult:currentResult},null,2),"application/json");
    const rows=capture.samples.map(e=>({captureId:capture.id,source:capture.source,receivedAt:e.receivedAt,recordedAt:e.recordedAt,utcOffsetMinutes:e.utcOffsetMinutes,timezone:e.timezone,connectionEpoch:e.connectionEpoch,gatewayEpoch:e.gatewayEpoch,...e.message}));
    download(name+"-samples.csv",csv(rows),"text/csv;charset=utf-8");
    download(name+"-raw.log",capture.entries.map(e=>e.recordedAt?e.raw:e.receivedAt+" RX "+e.raw).join("\n"),"text/plain;charset=utf-8");
  };
  window.addEventListener("hashchange",render);
  setInterval(()=>{if(!document.hidden){topology.render({...capture,source:mode==="history"||mode==="idle"?"file":capture.source},{connected:mode==="simulation"||connection==="connected",selected,now:Date.now()});if(active())render()}},400);
  setInterval(()=>{void flush()},2000);
  window.addEventListener("pagehide",()=>{void flush()});
  (async()=>{
    try{const stored=await T.storage.preferences();if(stored)preferences=stored;topology.setLayout(preferences.networkLayout||"tree");topology.setPositions(preferences.positions);$("networkLayout").value=preferences.networkLayout||"tree";await archiveList();put("saveStatus","Lưu lịch sử trên trình duyệt sẵn sàng")}
    catch(e){put("saveStatus","Không mở được bộ lưu lịch sử · "+e.message)}
    loadPreferenceFields();render();
  })();
  // Narrow debug surface used by local acceptance tests and manual inspection.
  T.app={getCapture:()=>capture,readText,render};
})(globalThis.TW=globalThis.TW||{});
