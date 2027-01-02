/* Protocol boundary. No DOM, radio commands or metric calculations.
 * Input is a complete UTF-8 line, optionally prefixed by the PC logger.
 * Output preserves null and unsigned integers and keeps original timestamps.
 */
(function(T){
  "use strict";
  const types=new Set(["network","node_status","sample","statistics","event","config"]);
  const u32=v=>Number.isInteger(v)&&v>=0&&v<=4294967295;
  const nodeId=v=>u32(v)&&v>0;
  const numeric=v=>v===null||(typeof v==="number"&&Number.isFinite(v));
  // Optional complete source-to-gateway path for future multi-relay firmware.
  // Without it, one relay identifies exactly two application hops.
  function pathOf(m){
    if(Array.isArray(m.path))return m.path;
    if(m.hops===1&&m.relay==null)return [m.id,0];
    if(m.hops===2&&nodeId(m.relay)&&m.relay!==m.id)return [m.id,m.relay,0];
    return null;
  }
  function validate(m){
    if(!m||typeof m!=="object"||Array.isArray(m))return "JSON phải là object";
    if(!types.has(m.type))return "unsupported";
    if(["network","node_status","sample","statistics"].includes(m.type)&&!u32(m.gw_ms))return "gw_ms không hợp lệ";
    if(["node_status","sample","statistics"].includes(m.type)&&!nodeId(m.id))return "ID nguồn phải là uint32 khác 0";
    if(m.path!==undefined&&(!Array.isArray(m.path)||m.path.length<2||m.path[0]!==m.id||m.path.at(-1)!==0||!m.path.every(u32)||m.path.slice(0,-1).some(id=>id===0)||new Set(m.path).size!==m.path.length||(m.hops!==undefined&&m.hops!==m.path.length-1)))return "path phải liệt kê nguồn → các relay → gateway 0, không lặp ID";
    if(m.type==="network"&&m.nodes!==undefined&&(!Array.isArray(m.nodes)||m.nodes.some(n=>!nodeId(typeof n==="number"?n:n?.id))))return "network.nodes không hợp lệ";
    if(m.type==="network"&&(![m.total_nodes,m.online,m.offline,m.never_seen,m.recovering,m.channel,m.pan].every(u32)||typeof m.mode!=="string"))return "network thiếu trường";
    if(m.type==="node_status"&&(!["NEVER_SEEN","OFFLINE","RECOVERING","ONLINE"].includes(m.status)||typeof m.online!=="boolean"))return "node_status không hợp lệ";
    if(m.type==="sample"){
      if(m.v!==2||m.dst!==0||!u32(m.session)||!u32(m.seq))return "Định danh sample không hợp lệ";
      if(!["is_latest","online","rtt_new"].every(k=>typeof m[k]==="boolean"))return "Thiếu cờ sample 2.2";
      if(![0,1,2,3].includes(m.sensor_error)||!numeric(m.temp_c)||!numeric(m.rh_pct))return "Dữ liệu cảm biến không hợp lệ";
      if(!u32(m.hops)||m.hops<1||!(m.relay===null||nodeId(m.relay))||m.relay===m.id)return "Tuyến sample không hợp lệ";
      if(!m.path&&((m.hops===1&&m.relay!==null)||(m.hops>=2&&m.relay===null)))return "Thiếu thông tin relay";
      if(m.path&&m.relay!==(m.path.length>2?m.path[1]:null))return "relay phải khớp chặng kế tiếp trong path";
    }
    if(m.type==="statistics"){
      const keys=["session","uptime_ms","sample_total","tx_total","queued","send_error","skipped_samples","ack_ok","ack_timeout","ack_abort","recovery_count","recovery_ms","received","max_seq"];
      if(!keys.every(k=>u32(m[k])))return "statistics thiếu bộ đếm";
    }
    if(m.type==="event"&&typeof m.event!=="string")return "event thiếu tên";
    if(m.type==="config"&&typeof m.status!=="string")return "config thiếu status";
    for(const k of ["temp_c","rh_pct","lqi","lqi_last_hop","first_hop_lqi","lqi_source_router","rtt_ms","rssi_last_hop","rssi_source_router"]){
      if(Object.hasOwn(m,k)&&!numeric(m[k]))return k+" phải là số hoặc null";
    }
    return null;
  }
  function parseLine(raw){
    const line=raw.trim();if(!line)return {kind:"ignore"};
    let body=line,recordedAt=null;
    const recorded=line.match(/^(\S+)\s+(RX|PORT|PARTIAL)\s+(.*)$/);
    if(recorded){
      recordedAt=recorded[1];body=recorded[3];
      if(recorded[2]!=="RX")return {kind:"control",control:recorded[2],detail:body,recordedAt,raw};
    }else body=line.replace(/^\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\s*->\s*/,"");
    if(!body.trim())return {kind:"ignore"};
    if(!body.trim().startsWith("{"))return {kind:"ignore",raw,detail:"Dòng ngoài JSON"};
    let message;try{message=JSON.parse(body)}catch{return {kind:"error",raw,detail:"JSON bị cắt hoặc sai cú pháp",recordedAt}}
    const error=validate(message);
    if(error)return {kind:error==="unsupported"?"ignore":"error",raw,detail:error,recordedAt};
    return {kind:"message",message,raw,recordedAt};
  }
  // Keep partial data only within the current serial connection.
  function lineBuffer(onLine,max=65536){
    let rest="";
    return {push(chunk){rest+=chunk;let at;while((at=rest.indexOf("\n"))>=0){onLine(rest.slice(0,at).replace(/\r$/,""));rest=rest.slice(at+1)}
      if(rest.length>max){onLine('{"__buffer_overflow":');rest=""}},
      reset(){const tail=rest;rest="";return tail}};
  }
  T.protocol={parseLine,validate,lineBuffer,u32,nodeId,pathOf};
})(globalThis.TW=globalThis.TW||{});
