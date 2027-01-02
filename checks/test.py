"""Run with Python 3 and g++ on a PC. No RF hardware simulated."""
import json,subprocess,tempfile,pathlib,sys
root=pathlib.Path(__file__).resolve().parents[1]
def part(name,start,end):
    s=(root/'src'/name).read_text()
    return s[s.index(start):s.index(end)]
src=r'''
#include "Radio.h"
#include "NodeManager.h"
#include <cstdio>
#include <algorithm>
#include <cassert>
#include <cstdarg>
using namespace wsn;
using std::max;
int guard,portMAX_DELAY;
void xSemaphoreTake(int,int){} void xSemaphoreGive(int){}
void pulse(){}
unsigned tick=900;
unsigned millis(){return tick;}
#include "StatusLED.h"
void enableLED(bool){} void show(Light){}
unsigned esp_random(){return 11;}
struct {void restart(){abort();}} ESP;
bool sampleReady=false;unsigned requestedAt=0;
void sampleNow(){assert(!sampleReady);sampleReady=true;requestedAt=tick;}
bool nextSample(Frame& f){if(!sampleReady || tick-requestedAt<25)return false;
 f.sampleMs=requestedAt;sampleReady=false;return true;}
void delay(int ms){tick+=ms;if(tick>=46000)throw 1;}
bool radio::joined(){return tick<23000 || tick>=26000;}
uint16_t radio::pan(){return 1;}
uint8_t radio::channel(){return 20;}
uint32_t radio::drops(){return 0;}
unsigned logDrops(){return 0;}

Frame sent; uint16_t target;
bool sim=false;
unsigned lastTx=0, firstBeacon=0, lastProbe=0;
bool radio::send(Frame f,uint16_t addr){
 assert(valid(f));
 if(sim){
   if(cfg::Node==3){
     if(f.kind==BEACON){
       assert(addr==65535 && tick>=14920);
       if(!firstBeacon)firstBeacon=tick;
       return true;
     }
     if(f.kind==PROBE_REPLY){assert(addr==201 && tick>=14920);puts("PROBE_BACK_OK");return true;}
     assert(addr==0);
     if(f.kind!=PROBE)assert(firstBeacon);
   }else{
     assert(addr==(tick<16000 ? 301 : tick<20000 ? 302 : 303));
     if(tick>=27000 && tick<43020)assert(f.kind==PROBE);
     if(tick>=43020 && f.kind==DATA)puts("LEAF_RESUMED");
     assert(tick<12500 || (tick>=16000 && tick<23000) || tick>=27000);
   }
   if(f.kind==PROBE)lastProbe=tick;
   if(f.kind==STATS){
     auto c=counters(f);assert(c.queued==c.ackOK+c.timeouts);
     puts("STATS_FRAME");return true;
   }
   if(f.kind==DATA){
     assert(tick-f.sampleMs==50+200*(cfg::Node-1));
     if(f.networkMs!=UINT32_MAX){
       assert(f.networkMs%f.interval==0);
       puts("SYNC_SLOT_OK");
     }
   }
   lastTx=tick;
 }
 sent=f;target=addr;
 return true;
}
bool radio::receive(Rx& r){
 static unsigned readAt=0;
 if(tick==readAt)return false;
 readAt=tick;
 if(cfg::Node==3 && (tick==2000 || tick==15100)){
   Frame p;p.kind=PROBE;p.src=1;p.dst=3;p.session=17;p.seq=1;
   r={p,tick,201,90};return true;
 }
 if(cfg::Node!=3 && (tick==1000 || tick==16000 || tick==16500 || tick==20000 || (tick>=27000 && (tick-27000)%5000==0))){
   Frame b;b.kind=BEACON;b.src=3;b.seq=1;b.session=(tick==1000||tick==16500)?123:456;
   r={b,tick,uint16_t(b.session==123?301:tick<20000?302:303),80};return true;
 }
 if(!lastTx)return false;
 unsigned age=tick-lastTx;
 if(sent.kind==PROBE){
   Frame p=probeReply(sent);
   if(age==5)p.session++;
   else if(age==10)p.seq++;
   else if(age==15){r={p,tick,999,80};return true;}
   else if(age!=20 || (cfg::Node==3 && tick<14900) ||
           (cfg::Node!=3 && tick>=27000 && tick<43020))return false;
   r={p,tick,target,80};return true;
 }
 Frame a=reply(sent);if(cfg::Node!=3){a.relay=3;a.hops=2;}a.networkMs=a.clockMs=tick;
 if(age==5)a.session++;
 else if(age==10)a.seq++;
 else if(age==15){r={a,tick,999,80};return true;}
 else if(age!=(lastTx<16000?1550:40))return false;
 r={a,tick,target,80};return true;
}
void emitLine(const char* fmt,...){
 char buf[1152];va_list a;va_start(a,fmt);int n=vsnprintf(buf,sizeof buf,fmt,a);va_end(a);
 assert(n>0&&n<1152);puts(buf);
}
NodeState nodes[4]; Frame desired[4];
namespace radio {
bool verbose=false;
bool debug(){return verbose;}
void setDebug(bool on){verbose=on;}
int neighborRssi(uint16_t addr){return addr==300?-61:addr==201?-68:127;}
using QueueHandle_t=int;
constexpr int pdTRUE=1,ESP_ZB_AF_HA_PROFILE_ID=260;
int inbox=1,lost=0;
bool fullInbox=false;
struct esp_zb_apsde_data_ind_t {
 uint8_t status=0,dst_endpoint=10,src_endpoint=10,dst_addr_mode=2;
 uint16_t profile_id=260,cluster_id=cfg::Cluster,dst_short_addr=0xffff,src_short_addr=301;
 uint8_t* asdu=nullptr;uint32_t asdu_length=48;int lqi=90;
};
struct esp_zb_apsde_data_confirm_t : esp_zb_apsde_data_ind_t {
 struct {uint16_t addr_short=0xffff;} dst_addr;
};
bool zb_apsde_data_indication_handler(esp_zb_apsde_data_ind_t){return false;}
'''
src+=part("Radio.cpp","struct BeaconEvent","static QueueHandle_t events")
src+=r'''
BeaconEvent event{},previous{};
void note(BeaconEvent e){previous=event;event=e;}
int xQueueSend(int, Rx*, int){return !fullInbox;}
'''
src+=part("Radio.cpp","static void confirmed","class LabEndpoint")
src+=part("Radio.cpp","static bool incoming","bool begin()")
src+=r'''
void checkCallbacks(){
 Frame f;f.src=3;f.kind=BEACON;f.session=99;f.seq=7;
 esp_zb_apsde_data_confirm_t in;
 in.asdu=reinterpret_cast<uint8_t*>(&f);
 in.status=5;confirmed(in);
 assert(!event.reason && event.status==5 && event.seq==7 && event.session==99);
 in.status=0;assert(incoming(in) && event.raw && event.seq==7 && event.addr==301);
 assert(event.dst==65535 && event.mode==2 && event.cluster==cfg::Cluster && event.lqi==90);
 in.dst_endpoint=255;assert(!incoming(in) && !strcmp(event.reason,"DST_EP"));
 assert(previous.raw && previous.dstEp==255);
 in.dst_endpoint=10;in.asdu_length=44;incoming(in);assert(!strcmp(event.reason,"LENGTH"));
 assert(previous.raw && previous.length==44 && !previous.session);
 in.cluster_id=123;in.profile_id=42;
 assert(!incoming(in) && event.raw && event.cluster==123 && event.profile==42);
 in.cluster_id=cfg::Cluster;in.profile_id=260;
 in.asdu_length=48;f.seq=0;incoming(in);assert(!strcmp(event.reason,"SEQ"));
 f.seq=7;fullInbox=true;incoming(in);assert(lost==1 && !strcmp(event.reason,"QUEUE_FULL"));
 in.dst_addr.addr_short=301;f.kind=DATA;
 confirmed(in);assert(!strcmp(event.confirmation,"DATA_CONFIRM") && event.source==3);
 f.src=1;f.relay=3;f.hops=2;
 confirmed(in);assert(!strcmp(event.confirmation,"FORWARD_CONFIRM") && event.source==1);
 f=reply(f);confirmed(in);assert(!strcmp(event.confirmation,"ACK_CONFIRM") && event.source==1);
}
}
'''
src+=part("ZigbeeNode.cpp","struct ReturnPath","void startNode")
src+=part("ZigbeeGateway.cpp","struct Command","static void commands()")
src+=part("ZigbeeGateway.cpp","static const char* role","static void receiver")
src+=part("ZigbeeGateway.cpp","static void networkStatus","static void monitor")
src+=r'''
void checkHistory(){
 NodeState n;Frame f;f.session=41;f.seq=1;
 assert(!strcmp(n.status(),"NEVER_SEEN"));
 nodeStatus(1,n,0);
 n.accept(f,100);f.seq=3;f.previousSeq=1;f.previousRtt=44;
 n.accept(f,200);assert(n.newRtt && n.gaps()==1);
 assert(n.expire(7800));f.seq=2;
 n.accept(f,7900);assert(!n.latest && !n.online && n.lastSeen==200 && !n.gaps());
 assert(n.lastSample.seq==3 && n.lastDataAt==200 && !strcmp(n.status(),"OFFLINE"));
 nodeStatus(1,n,7900);
 assert(n.outOfOrder==1 && n.latePackets==1 && !n.newRtt);
 f.seq=4;n.accept(f,8000);assert(!n.online && !n.newRtt);
 assert(n.lastDataAt==8000 && !strcmp(n.status(),"RECOVERING"));
 f.seq=5;f.previousSeq=4;n.accept(f,8100);
 assert(n.online && n.newRtt && n.recoveryCount==1 && n.recoveryMs==300);
 assert(!strcmp(n.status(),"ONLINE"));
 f.seq=70;n.accept(f,8200);f.seq=5;
 assert(n.accept(f,8300)==Result::Stale && n.latePackets==2);
 assert(n.expire(16000));f.session=42;f.seq=1;f.previousSeq=0;
 n.accept(f,17000);assert(!n.online && n.recovering);
 n.expire(25000);assert(!n.probeSeq);
 f.seq=2;f.previousSeq=1;n.accept(f,26000);assert(!n.online);
 f.seq=3;f.previousSeq=2;n.accept(f,28000);assert(n.online && n.recoveryCount==2);
}
void checkPaths(){
 Frame f;f.src=1;f.session=73;f.seq=10;
 route({f,800,301,50});auto ack=reply(sent);
 f.seq++;route({f,810,301,50});auto ack2=reply(sent);
 route({ack,830,0,60});assert(target==301 && sent.seq==10);
 tick=2400;route({ack2,2400,0,60});assert(sent.seq==10);
 tick=900;
}
void checkWeb(){
 Frame ping;ping.kind=PROBE;ping.src=3;ping.dst=0;ping.session=77;ping.seq=88;
 assert(valid(ping));process({ping,800,300,90});
 assert(sent.kind==PROBE_REPLY && sent.seq==88 && target==300 && !nodes[3].session);
 ping.dst=3;assert(!valid(ping));
 command("DEBUG ON");assert(radio::debug());
 command("DEBUG OFF");assert(!radio::debug());
 command("SET 1 STAR 2000 1 1");
 command("SET 1 TREE 1999 1 1");
 command("SET 1 TREE 5000 0 3");
 command("SET 1 TREE 5000 0 2");
 assert(commandsById[1].pending && desired[1].revision==3);
 Frame f;f.src=1;f.session=700;f.seq=1;f.error=3;
 route({f,850,201,90});process({sent,860,300,105});
 assert(sent.kind==ACK && sent.clockMs==tick && sent.revision==3 && commandsById[1].pending);
 f=desired[1];f.src=1;f.session=700;f.seq=2;
 route({f,880,201,90});process({sent,890,300,105});
 assert(!commandsById[1].pending);
 nodeStatus(1,nodes[1],950);
 Frame report=statsFrame(700,10000,{18,2,1,15,2,1,450});
 report.src=f.src;
 assert(valid(report));
 route({report,900,201,98});
 assert(sent.kind==STATS && sent.relay==3 && target==0);
 Frame forwarded=sent;
 process({forwarded,910,300,100});
 process({forwarded,920,300,100});
 forwarded.seq--;process({forwarded,930,300,100});
 forwarded.session++;process({forwarded,940,300,100});
 assert(sent.kind==STATS && nodes[1].received==2 && nodes[1].lastSeen==890);
 command("SET 1 TREE 6000 1 4");command("SET 1 TREE 7000 1 5");
 expireCommands(tick+23000);assert(commandsById[1].expired);
 for(unsigned i=1;i<=3;i++){nodes[i]={};desired[i]={};commandsById[i]={};}
 memset(paths,0,sizeof paths);
}
void example(){
 puts("BEGIN_EXAMPLE");
 for(unsigned id=1;id<=3;++id){nodes[id]={};desired[id]={};commandsById[id]={};}
 networkStatus(100,0,0,0,true);
 for(unsigned id=1;id<=3;++id)nodeStatus(id,nodes[id],100);
 for(unsigned round=1;round<=10;++round){
   for(unsigned id=1;id<=3;++id){
     tick=2000*round+200*(id-1);
     Frame f;f.src=id;f.session=9000+id;f.seq=round;f.sampleMs=tick-40;f.networkMs=2000*round;
     f.temp100=2350+10*id+round;f.rh100=5000+id;
     if(id!=3){f.relay=3;f.hops=2;f.firstLqi=90;f.clockMs=firstLink(200+id,-68);}
     if(round>1){f.previousSeq=round-1;f.previousRtt=id==3?20:40;}
     if(id==2 && round==3)f.error=3;
     if(id==1 && round>=3){f.led=0;f.revision=1;}
     process({f,tick,300,100});
   }
   if(round==1)command("SET 1 TREE 2000 0 1");
   if(round==2 || round==5 || round==7 || round==10){
     tick=round*2000+500;
     networkStatus(tick,3,3,0,true);
     for(unsigned id=1;id<=3;++id)nodeStatus(id,nodes[id],tick);
   }
   if(round%5==0)for(unsigned id=1;id<=3;++id){
     Frame f=statsFrame(9000+id,tick,{round,0,0,round,0,0,0});
     f.src=id;if(id<3){f.relay=3;f.hops=2;}
     process({f,tick+id*100,300,100});
   }
 }
}
int main(){

 if(cfg::Node==3){
   sim=true;try{run(nullptr);}catch(int){}
   assert(firstBeacon==14920 && lastProbe>=26000);
   return 0;
 }
 radio::checkCallbacks();
 checkHistory();checkPaths();checkWeb();
 sim=true;
 try{run(nullptr);}catch(int){}
 sim=false;tick=900;
 for(int i=1;i<=2;++i){
 Frame f;f.src=i;f.session=11+i;f.seq=1;f.temp100=-123;f.rh100=8200;
 desired[i].revision=15;desired[i].interval=5000;desired[i].tree=0;
 unsigned short addr=200+i;
 route({f,10,addr,99});assert(target==0&&sent.relay==3);
 Frame forwarded=sent;
 process({forwarded,20,300,120});assert(target==300&&matches(sent,f));
 route({sent,30,0,110});assert(target==addr&&matches(sent,f)&&sent.interval==5000&&sent.tree==0);
 process({forwarded,40,300,120});assert(nodes[i].received==1);
 f.seq=3;f.interval=5000;f.tree=0;f.revision=15;
 process({f,50,addr,80});assert(target==addr&&nodes[i].gaps()==1);
 assert(!nodes[i].expire(1000)&&nodes[i].expire(20000));
 }
 example();
}
'''
with tempfile.TemporaryDirectory() as d:
    f=pathlib.Path(d)/'test.cpp'
    f.write_text(src)
    exe=f.with_suffix('.exe')
    def simulate(device):
        subprocess.run(['g++','-std=c++17',f'-DDEVICE_ID={device}','-I',root/'include',f,root/'src/NodeManager.cpp','-o',exe],check=True)
        return subprocess.check_output([exe],text=True).splitlines()
    router=simulate(3)
    assert router.count('PROBE_BACK_OK')==1
    for device in (2,1):
        lines=simulate(device)
        assert 'LEAF_RESUMED' in lines
        assert any(x.startswith('LINK_RECHECK') for x in lines)
        assert not any(x.startswith('TX ') and 'via=0' in x for x in lines)
    print('PASS: delayed gateway, per-hop probes, strict recheck after three timeouts')
    cut=lines.index("BEGIN_EXAMPLE")
    example_lines=lines[cut+1:]
    lines=lines[:cut]
    assert "SYNC_SLOT_OK" in lines
    assert "STATS_FRAME" in lines
    demo=[json.loads(line) for line in example_lines]
    for x in demo:
        if x['type']=='sample':
            assert x['cycle_id']==x['seq'] and x['phase_ms']==0 and x['sync_status']=='ESTIMATED'
    assert {x['type'] for x in demo}=={'network','node_status','statistics','config','event','sample'}
    assert [x['status'] for x in demo if x['type']=='config']==['PENDING','APPLIED']
    path=root/'gateway_example.jsonl'
    if '--write-example' in sys.argv:
        path.write_text('\n'.join(example_lines)+'\n',encoding='utf8')
    assert path.read_text(encoding='utf8').splitlines()==example_lines
    assert any(x.startswith('BEACON_RX ') and 'addr=301 ' in x for x in lines)
    for event in ['NO_BEACON','ROUTER_DISCOVERED','ROUTER_TIMEOUT','BEACON_EXPIRED',
                  'ROUTER_RECOVERED','ROUTER_ADDRESS_UPDATE','REJOIN_SUCCESS','NETWORK_LOST','RECOVERY_COMPLETE',
                  'reason=SESSION','reason=SEQUENCE','reason=ADDRESS','ACK_LATE','ACK_TIMEOUT']:
        assert any(event in line for line in lines),event
    assert not any(x.startswith('TX ') and 'via=0' in x for x in lines)
    for line in lines:
        if line.startswith('STATS '):
            stats=dict(field.split('=') for field in line.split()[1:])
            assert int(stats['sample_total'])==int(stats['tx_total'])+int(stats['skipped_samples'])
            finished=sum(int(stats[k]) for k in ('ack_ok','ack_timeout','ack_abort'))
            assert 0<=int(stats['queued'])-finished<=1
    print('PASS: strict outage, changed router, rejoin, ACK rejection, return paths, history')
    data=[json.loads(x) for x in lines if x.startswith('{')]
    samples=[x for x in data if x['type']=='sample']
    unseen,offline,active=[x for x in data if x['type']=='node_status']
    assert unseen['age_ms'] is None and unseen['route'] is None
    assert offline['seq']==3 and offline['age_ms']==7700 and not offline['online']
    assert active['source_addr']==201 and active['last_hop_addr']==300
    assert active['rssi_source_router']==-68 and active['rssi_last_hop']==-61
    assert [x['status'] for x in data if x['type']=='config']==[
        'REJECTED','REJECTED','PENDING','REJECTED','APPLIED','PENDING','SUPERSEDED','PENDING','EXPIRED']
    assert offline['temp_c'] is None and active['temp_c']==0
    assert next(x for x in data if x.get('code')=='old_revision')['last_revision']==3
    stats,=[x for x in data if x['type']=='statistics']
    assert stats['sample_total']==21 and stats['ack_abort']==1 and stats['recovery_ms']==450
    assert samples[0]['temp_c'] is None and samples[0]['sensor_status']=='CRC_ERROR'
    assert samples[1]['applied']
    samples=samples[2:]
    assert len(samples)==4
    for a,b in zip(samples[::2],samples[1::2]):
        assert a['hops']==2 and a['relay']==3 and a['lqi_source_router']==99 and a['lqi']==120 and not a['applied']
        assert b['relay'] is None and b['hops']==1 and b['applied'] and b['duplicates']==1
    print('PASS: relay, ACK, config echo, direct, loss, duplicate, offline, JSON')
