/* Synthetic stream. Selectable node count and observed topology, no fake relay.
 * Every emitted object passes the same parser/store as COM. No RF test claims.
 */
(function(T){
  "use strict";
  function create(emit,{count=3,topology="TREE"}={}){
    if(!Number.isInteger(count)||count<1)throw Error("Số node mô phỏng phải là số nguyên dương");
    let timer,tick=0,mode="normal";
    const relayId=Math.min(3,count),relayIds=topology==="STAR"?[]:topology==="MESH"&&count>=4?[relayId,4]:[relayId];
    const nodes=Array.from({length:count},(_,i)=>({id:i+1,session:3000000001+i,seq:0,queued:0,skipped:0,ackOK:0,status:"NEVER_SEEN",last:null,offlineAt:null}));
    const routeFor=n=>topology==="STAR"||relayIds.includes(n.id)?[n.id,0]:[n.id,relayIds[(n.id+Math.floor(n.seq/5))%relayIds.length],0];
    const message=m=>emit(JSON.stringify(m));
    function step(){
      const gw=tick*1000;tick++;
      if(mode==="gateway")return;
      if(tick%2===1){
        for(const n of nodes){
          const path=routeFor(n);
          if(mode==="relay"&&(n.id===relayId||path.slice(1,-1).includes(relayId))){n.skipped++;if(n.status==="ONLINE"&&tick>8){n.status="OFFLINE";n.offlineAt=gw;message({type:"event",event:"NODE_OFFLINE",id:n.id,session:n.session,gw_ms:gw})}continue}
          const was=n.status;
          n.status=was==="OFFLINE"?"RECOVERING":"ONLINE";
          n.seq++;n.queued++;if(n.seq>1)n.ackOK++;
          if(n.status==="ONLINE"&&was!=="ONLINE"){
            message({type:"event",event:"NODE_ONLINE",id:n.id,session:n.session,gw_ms:gw});
            if(was==="RECOVERING")message({type:"event",event:"RECOVERY_COMPLETE",id:n.id,session:n.session,seq:n.seq,gw_ms:gw,recovery_ms:gw-n.offlineAt,recovery_count:1});
          }
          const error=mode==="sensor"&&n.id===1?3:0,relay=path.length>2?path[1]:null;
          const sample={type:"sample",v:2,id:n.id,dst:0,session:n.session,seq:n.seq,sample_ms:gw,gw_ms:gw,
            temp_c:error?null:Number((24+((n.id-1)%8)*.4+Math.sin(tick/8+n.id)).toFixed(2)),rh_pct:error?null:Number((53+4*Math.sin(tick/9+n.id)).toFixed(2)),
            sensor_error:error,sensor_status:error?"CRC_ERROR":"OK",addr:200+(relay??n.id),source_addr:200+n.id,last_hop_addr:200+(relay??n.id),
            lqi:Math.round(140+30*Math.sin(tick/6)),lqi_last_hop:Math.round(140+30*Math.sin(tick/6)),lqi_source_router:relay?100:null,first_hop_lqi:relay?100:null,
            rssi_source_router:relay?-66:null,rssi_last_hop:-55,relay,hops:relay?2:1,route:relay?"RELAY":"DIRECT",
            role:relayIds.includes(n.id)?"RELAY":"SENSOR",path,mode:topology,interval_ms:2000,led:1,revision:0,applied:true,ack_queued:true,
            rtt_seq:n.seq-1,rtt_ms:n.seq>1?Math.round((relay?37:18)+6*Math.abs(Math.sin(tick/5))):null,
            rtt_new:n.seq>1,is_latest:true,online:n.status==="ONLINE",first_seq:1,max_seq:n.seq,unique:n.seq,gaps:0,duplicates:0,pdr_window_pct:100,out_of_order:0,late_packets:0};
          n.last=sample;message(sample);
        }
      }
      if(tick%5===1){
        const online=nodes.filter(n=>n.status==="ONLINE").length,never=nodes.filter(n=>n.status==="NEVER_SEEN").length;
        message({type:"network",firmware:"simulation",mode:topology==="TREE"?"TREE_STRICT":topology,id:0,role:"GATEWAY",total_nodes:count,nodes:nodes.map(n=>({id:n.id,role:relayIds.includes(n.id)?"RELAY":"SENSOR"})),gw_ms:gw,channel:20,pan:9002,online,offline:count-online-never,never_seen:never,recovering:nodes.filter(n=>n.status==="RECOVERING").length,join_open:gw<120000,debug:false,rx_drop:0,log_drop:0});
        for(const n of nodes){
          message({...(n.last||{}),type:"node_status",id:n.id,role:relayIds.includes(n.id)?"RELAY":"SENSOR",gw_ms:gw,status:n.status,online:n.status==="ONLINE",
            temp_c:n.status==="ONLINE"?n.last?.temp_c??null:null,rh_pct:n.status==="ONLINE"?n.last?.rh_pct??null:null,age_ms:n.last?gw-n.last.gw_ms:null});
          if(tick%10===1&&n.last&&n.status==="ONLINE")message({type:"statistics",id:n.id,session:n.session,gw_ms:gw,uptime_ms:gw,
            sample_total:n.queued+n.skipped,tx_total:n.queued,queued:n.queued,send_error:0,skipped_samples:n.skipped,
            ack_ok:n.queued,ack_timeout:0,ack_abort:0,recovery_count:n.offlineAt?1:0,recovery_ms:n.offlineAt?gw-n.offlineAt:0,received:n.seq,max_seq:n.seq});
        }
      }
    }
    return {start(){step();timer=setInterval(step,1000)},stop(){clearInterval(timer)},setMode(v){mode=v}};
  }
  T.simulation={create};
})(globalThis.TW=globalThis.TW||{});
