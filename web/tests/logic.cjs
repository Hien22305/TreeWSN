/* Read-only acceptance tests. node web/tests/logic.cjs [gateway.log].
 * No firmware build, browser dependency, or Python execution.
 */
const fs=require("fs"),path=require("path"),vm=require("vm"),assert=require("assert");
const base=path.resolve(__dirname,"../js"),context={console,Date,Map,Set,Intl,Number,Math,JSON};
vm.createContext(context);
for(const name of ["protocol.js","store.js","measurements.js","charts.js","topology.js","simulation.js","example-data.js"])vm.runInContext(fs.readFileSync(path.join(base,name),"utf8"),context);
const T=context.TW;
const parse=raw=>{const s=T.store.create("file");for(const line of raw.split(/\r?\n/))T.store.ingestLine(s,line,{useRecorded:true});return s};
const fixture=parse(T.example);
assert.equal(fixture.errors,0);assert.equal(fixture.nodes.size,3);assert(fixture.statistics.length>=6);
const first=fixture.samples[0].message;
assert.equal(first.relay,3);assert.equal(fixture.nodes.get(3).role,"RELAY");
const s=T.store.create("serial");
const send=m=>T.store.ingestLine(s,JSON.stringify(m),{at:10000+m.seq});
send({...first,session:4236271923,seq:1,is_latest:true,online:true,rtt_new:false});
send({...first,session:4236271923,seq:3,temp_c:27,is_latest:true,online:true,rtt_new:true,rtt_seq:2,rtt_ms:40});
send({...first,session:4236271923,seq:2,temp_c:10,is_latest:false,online:true,rtt_new:false});
assert.equal(s.nodes.get(1).current.temp_c,27);assert.equal(s.samples.length,3);assert.equal(s.rtt.length,1);
send({...first,session:4236271923,seq:3,temp_c:27,is_latest:true,online:true,rtt_new:true,rtt_seq:2,rtt_ms:40});
assert.equal(s.samples.length,3);assert.equal(s.rtt.length,1);
send({...first,session:4236271923,seq:4,sensor_error:3,sensor_status:"CRC_ERROR",temp_c:null,rh_pct:null});
assert.equal(s.nodes.get(1).current,null);
assert.equal(T.protocol.parseLine('{"type":"event","event":"INIT_ERROR"}').kind,"message");
assert.equal(T.protocol.parseLine('{"type":"config","status":"REJECTED","code":"bad_command"}').kind,"message");
const lines=[];const buffer=T.protocol.lineBuffer(line=>lines.push(line));
buffer.push('{"a":');buffer.push('1}\r\n{"b":2}\nTAIL');
assert.equal(lines.length,2);assert.equal(buffer.reset(),"TAIL");
const counters=q=>({type:"statistics",id:1,session:4236271923,gw_ms:q*1000,uptime_ms:q*1000,sample_total:q,tx_total:q,queued:q,send_error:0,skipped_samples:0,ack_ok:q,ack_timeout:0,ack_abort:0,recovery_count:0,recovery_ms:0,received:q,max_seq:q});
const z=T.store.create("file");T.store.ingestLine(z,JSON.stringify(counters(1)));
for(const seq of [2,3])T.store.ingestLine(z,JSON.stringify({...first,session:4236271923,seq}));
T.store.ingestLine(z,JSON.stringify(counters(3)));
const result=T.measurements.interval(z,z.statistics[0],z.statistics[1]);
assert(result.valid);assert.equal(result.pdr,100);
z.gaps.push({index:2});assert.equal(T.measurements.interval(z,z.statistics[0],z.statistics[1]).valid,false);
const simulated=[];const simContext={...context,setInterval:fn=>{simContext.step=fn;return 1},clearInterval:()=>{}};
vm.createContext(simContext);vm.runInContext(fs.readFileSync(path.join(base,"simulation.js"),"utf8"),simContext);
const sim=simContext.TW.simulation.create(line=>{const p=T.protocol.parseLine(line);assert.equal(p.kind,"message",p.detail);simulated.push(p)});sim.start();for(let i=0;i<24;i++)simContext.step();sim.stop();
console.log("PASS fixture, unsigned session, out-of-order, sensor error, RTT dedup, line buffer, metric interval, gaps, simulation");
const empty=T.store.create("serial");
T.store.ingestLine(empty,JSON.stringify(counters(1)));
assert.equal(empty.nodes.get(1).status,"NEVER_SEEN");
T.store.ingestLine(empty,JSON.stringify({type:"node_status",id:1,gw_ms:100,status:"ONLINE",online:true,role:"SENSOR",session:9001,sensor_status:"OK",temp_c:25,rh_pct:50}));
assert.equal(empty.samples.length,0);
assert.equal(empty.nodes.get(1).current.temp_c,25);
T.store.ingestLine(empty,JSON.stringify({type:"event",event:"NODE_OFFLINE",id:1,gw_ms:1500}));
assert.equal(empty.nodes.get(1).current,null);
assert.equal(empty.nodes.get(1).status,"OFFLINE");
const framed=context.TW.store.toJSON(fixture),restored=context.TW.store.fromJSON(framed);
assert.equal(restored.samples.length,fixture.samples.length);
assert(restored.nodes instanceof context.Map);
console.log("PASS STATS does not set online, status does not create sample, offline clears values, serialize");
const expanded=T.store.create("file");
assert.equal(expanded.nodes.size,0);
const net={type:"network",gw_ms:100,mode:"TREE",total_nodes:10,online:0,offline:0,never_seen:10,recovering:0,channel:20,pan:1};
T.store.ingestLine(expanded,JSON.stringify(net));
assert.equal(expanded.nodes.size,0,"total count does not declare IDs");
T.store.ingestLine(expanded,JSON.stringify({...net,gw_ms:101,nodes:[17,{id:93,role:"SENSOR"}]}));
assert(expanded.nodes.has(17)&&expanded.nodes.has(93));
T.store.ingestLine(expanded,JSON.stringify({...first,id:700,gw_ms:200,relay:93,hops:2}));
T.store.ingestLine(expanded,JSON.stringify({...first,id:4000000000,gw_ms:201,relay:17,hops:3,path:[4000000000,17,93,0]}));
let graph=T.topology.model(expanded);
assert(graph.edges.has("700/93"));assert(graph.edges.has("4000000000/17"));assert(graph.edges.has("17/93"));assert(!graph.nodes.has(3));
const arrangement=T.topology.treeLayout(graph);
assert.equal(new Set(Object.values(arrangement.positions).map(p=>p.x+"/"+p.y)).size,graph.nodes.size);
T.store.ingestLine(expanded,JSON.stringify({...first,id:800,gw_ms:202,relay:17,hops:3}));
assert.equal(T.topology.model(expanded).incomplete,1,"no invented intermediate nodes");
assert.equal(T.protocol.parseLine(JSON.stringify({...first,id:7,relay:9,hops:2,path:[7,9,7]})).kind,"error");
console.log("PASS sparse/large IDs, no hardcoded nodes, dynamic relay, complete path, partial path, tree layout");
for(const style of ["tree","horizontal","radial"]){
 const layout=T.topology.layoutFor(graph,style);
 assert.equal(Object.keys(layout.positions).length,graph.nodes.size);
 assert.equal(new Set(Object.values(layout.positions).map(p=>p.x+"/"+p.y)).size,graph.nodes.size);
}
const pathData=T.charts.smoothPath([{x:0,y:1},{x:10,y:3},{x:20,y:2},{x:30,y:2}]);
assert(pathData.includes("C")&&!/NaN|Infinity/.test(pathData));
const p={message:{session:1,interval_ms:2000},connectionEpoch:1,gatewayEpoch:1,segment:1,at:1000};
const groups=T.charts.segments([{...p,value:1},{...p,at:2000,value:2},{...p,at:3000,value:null},{...p,at:4000,value:3},{...p,at:5000,connectionEpoch:2,value:4}],p=>p.value,x=>x,y=>y);
assert.equal(groups.length,3);
console.log("PASS layout templates, smooth paths, sensor/connection gaps");
if(process.argv[2]){
 const actual=parse(fs.readFileSync(process.argv[2],"utf8"));
 assert.equal(actual.errors,0);
 assert(actual.samples.length>0);
 console.log("PASS real log",actual.entries.length,"records",actual.samples.length,"samples",actual.rtt.length,"unique RTT");
 const report={types:{},errors:actual.errors,controls:[],sessions:[],counterErrors:0,windowPdrErrors:0,networkErrors:0};
 for(const e of actual.entries){
   if(e.kind==="control"){report.controls.push({type:e.control,detail:e.detail});continue}
   if(e.kind!=="message")continue;const m=e.message;report.types[m.type]=(report.types[m.type]||0)+1;
   if(m.type==="statistics"&&(m.queued!==m.ack_ok+m.ack_timeout+m.ack_abort||m.tx_total!==m.queued+m.send_error||m.sample_total!==m.tx_total+m.skipped_samples))report.counterErrors++;
   if(m.type==="sample"&&Math.abs(m.pdr_window_pct-100*m.unique/(m.max_seq-m.first_seq+1))>.011)report.windowPdrErrors++;
   if(m.type==="network"&&m.online+m.offline+m.never_seen!==m.total_nodes)report.networkErrors++;
 }
 report.sessions=[...new Set(actual.samples.map(p=>p.message.id+"/"+p.message.session))];
 console.log(JSON.stringify(report,null,2));
}
