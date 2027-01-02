/* State and ownership boundary.
 * Firmware owns node state, window PDR, ACK and RTT measurement.
 * This module preserves raw observations and builds separate live/history views.
 */
(function(T){
  "use strict";
  const clone=m=>JSON.parse(JSON.stringify(m));
  const sensorOK=m=>(m.sensor_error===0||m.sensor_status==="OK")&&Number.isFinite(m.temp_c)&&Number.isFinite(m.rh_pct);
  function create(source="serial",label="Lần ghi mới"){
    return {id:globalThis.crypto?.randomUUID?.()||"capture-"+Date.now()+"-"+Math.random().toString(16).slice(2),
      source,label,startedAt:new Date().toISOString(),endedAt:null,entries:[],samples:[],rtt:[],statistics:[],events:[],
      nodes:new Map(),
      network:null,lastNetworkAt:null,lastAt:null,connectionEpoch:1,gatewayEpoch:1,lastGw:null,
      gaps:[],warnings:[],errors:0,ignored:0,seen:new Set(),rttSeen:new Set(),alarms:new Map()};
  }
  function ensureNode(s,id,role){
    if(!T.protocol.nodeId(id))return null;
    if(!s.nodes.has(id))s.nodes.set(id,{id,role:role||"UNKNOWN",status:"NEVER_SEEN",current:null,session:null,segment:0});
    const node=s.nodes.get(id);if(role)node.role=role;return node;
  }
  function gap(s,reason,at=Date.now()){
    s.gaps.push({index:s.entries.length,at,reason});s.connectionEpoch++;
    for(const n of s.nodes.values())n.segment++;
  }
  function alarm(s,n,m,entry,limits){
    if(!sensorOK(m)){n.current=null;return}
    const limit=limits?.[n.id]||{low:10,high:35};
    const next=m.temp_c>limit.high?"HIGH":m.temp_c<limit.low?"LOW":"NORMAL";
    const old=s.alarms.get(n.id);
    if(old?.state===next)return;
    s.alarms.set(n.id,{state:next,value:m.temp_c,at:entry.at});
    s.events.push({at:entry.at,message:{type:"web_event",event:"WEB_TEMP_"+next,id:n.id,temp_c:m.temp_c},index:entry.index});
  }
  function ingest(s,parsed,options={}){
    const at=Number.isFinite(options.at)?options.at:Date.now();
    if(parsed.kind==="ignore"&&!parsed.raw){s.ignored++;return}
    const entry={...parsed,at,receivedAt:new Date(at).toISOString(),
      utcOffsetMinutes:-new Date(at).getTimezoneOffset(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      captureId:s.id,connectionEpoch:s.connectionEpoch,gatewayEpoch:s.gatewayEpoch,index:s.entries.length};
    s.entries.push(entry);
    if(parsed.kind==="ignore"){s.ignored++;return}
    if(parsed.kind==="error"){s.errors++;s.gaps.push({index:entry.index,at,reason:parsed.detail});return}
    if(parsed.kind==="control"){
      if(parsed.control==="PARTIAL"||/RETRY|STOP/.test(parsed.detail))gap(s,"Recorder "+parsed.control+" "+parsed.detail,at);
      return;
    }
    const m=parsed.message;
    // No boot ID is emitted. A large clock regression is an uncertain boundary,
    // while a near-uint32 wrap keeps the epoch. Do not claim a confirmed reset.
    if(Number.isInteger(m.gw_ms)){
      if(s.lastGw!==null&&m.gw_ms+1000<s.lastGw&&!(s.lastGw>0xf0000000&&m.gw_ms<0x0fffffff)){
        s.gatewayEpoch++;gap(s,"Đồng hồ gateway giảm, nghi khởi động lại",at);
        s.network=null;
        for(const n of s.nodes.values()){n.status="NEVER_SEEN";n.current=null;n.updatedGw=null;n.latest=null;n.routeSnapshot=null;n.lastSampleAt=null;n.segment++}
      }
      s.lastGw=m.gw_ms;
    }
    entry.gatewayEpoch=s.gatewayEpoch;entry.connectionEpoch=s.connectionEpoch;
    s.lastAt=at;
    if(m.type==="network"){
      if(s.network&&m.log_drop>s.network.log_drop)s.gaps.push({index:entry.index,at,reason:"log_drop tăng"});
      s.network=clone(m);s.lastNetworkAt=at;
      for(const item of m.nodes||[])ensureNode(s,typeof item==="number"?item:item.id,typeof item==="number"?null:item.role);
      return;
    }
    if(m.type==="event"||m.type==="config"){
      s.events.push(entry);
      const n=ensureNode(s,m.id,m.role);
      if(n&&m.event==="NODE_OFFLINE"){n.status="OFFLINE";n.current=null;n.segment++}
      if(n&&m.event==="NODE_ONLINE")n.status="ONLINE";
      return;
    }
    const n=ensureNode(s,m.id,m.role);if(!n)return;
    for(const id of (T.protocol.pathOf(m)||[]).slice(1,-1)){
      const known=s.nodes.get(id);
      ensureNode(s,id,known?.role==="UNKNOWN"||!known?"RELAY":null);
    }
    if(m.type==="statistics"){s.statistics.push(entry);return}
    if(m.type==="node_status"){
      const delta=n.updatedGw==null?0:(m.gw_ms-n.updatedGw+4294967296)%4294967296;
      if(n.updatedGw!=null&&delta>2147483647)return;
      if(n.session!=null&&m.session!=null&&n.session!==m.session){n.segment++;n.latest=null;n.lastSampleAt=null}
      if(n.status==="ONLINE"&&m.status!=="ONLINE")n.segment++;
      Object.assign(n,{session:m.session??n.session,status:m.status,role:m.role||n.role,updatedGw:m.gw_ms,snapshot:clone(m),observedAt:at});
      n.current=m.online&&m.status==="ONLINE"&&sensorOK(m)?clone(m):null;
      n.routeSnapshot=clone(m);return;
    }
    // Retain unique DATA even when it is out of order or recovering.
    const key=[m.id,m.session,m.seq].join("/");
    if(!s.seen.has(key)){
      s.seen.add(key);
      const point={...entry,segment:n.segment,liveEligible:m.is_latest&&m.online};
      s.samples.push(point);
    }
    const rk=[m.id,m.session,m.rtt_seq].join("/");
    if(m.rtt_new&&T.protocol.u32(m.rtt_seq)&&Number.isFinite(m.rtt_ms)&&!s.rttSeen.has(rk)){
      s.rttSeen.add(rk);s.rtt.push({...entry,segment:n.segment});
    }
    const order=n.updatedGw==null?0:(m.gw_ms-n.updatedGw+4294967296)%4294967296;
    if(!m.is_latest||order>2147483647)return;
    if(n.session!==m.session){n.segment++;n.current=null}
    if(n.status==="ONLINE"&&!m.online)n.segment++;
    n.session=m.session;n.status=m.online?"ONLINE":"RECOVERING";
    n.updatedGw=m.gw_ms;n.observedAt=at;n.latest=clone(m);n.routeSnapshot=clone(m);n.lastSampleAt=at;
    const point=s.samples.findLast(p=>p.message.id===m.id&&p.message.session===m.session&&p.message.seq===m.seq);
    if(point)point.segment=n.segment;
    n.current=m.online&&sensorOK(m)?clone(m):null;
    if(m.online)alarm(s,n,m,entry,options.limits);
  }
  function ingestLine(s,line,options={}){
    const p=T.protocol.parseLine(line);
    const recorded=Date.parse(p.recordedAt);
    ingest(s,p,{...options,at:options.useRecorded&&Number.isFinite(recorded)?recorded:options.at});
  }
  function toJSON(s){return {...s,nodes:[...s.nodes],seen:[...s.seen],rttSeen:[...s.rttSeen],alarms:[...s.alarms]}}
  function fromJSON(o){const s={...o};for(const k of ["nodes","alarms"])s[k]=new Map(o[k]);for(const k of ["seen","rttSeen"])s[k]=new Set(o[k]);return s}
  T.store={create,ingest,ingestLine,gap,toJSON,fromJSON,sensorOK,ensureNode};
})(globalThis.TW=globalThis.TW||{});
