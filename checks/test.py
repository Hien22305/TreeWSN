"""Run with Python 3 and g++ on a PC. No RF hardware simulated."""
import json,subprocess,tempfile,pathlib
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
bool sampleReady=false;
void sampleNow(){sampleReady=true;}
bool nextSample(Frame& f){f.sampleMs=tick;bool ok=sampleReady;sampleReady=false;return ok;}
void delay(int ms){tick+=ms;if(tick>=32000)throw 1;}
bool radio::joined(){return tick<23000 || tick>=26000;}
uint16_t radio::pan(){return 1;}
uint8_t radio::channel(){return 20;}

Frame sent; uint16_t target;
bool sim=false;
unsigned lastTx=0;
bool radio::send(Frame f,uint16_t addr){
 assert(valid(f));sent=f;target=addr;
 if(sim){
   assert(addr==(tick<16000 ? 301 : tick<20000 ? 302 : 303));
   assert(tick<12500 || (tick>=16000 && tick<23000) || tick>=27000);
   lastTx=tick;
 }
 return true;
}
bool radio::receive(Rx& r){
 static unsigned readAt=0;
 if(tick==readAt)return false;
 readAt=tick;
 if(tick==1000 || tick==16000 || tick==16500 || tick==20000 || tick==27000){
   Frame b;b.kind=BEACON;b.src=3;b.seq=1;b.session=(tick==1000||tick==16500)?123:456;
   r={b,tick,uint16_t(b.session==123?301:tick<20000?302:303),80};return true;
 }
 if(!lastTx)return false;
 unsigned age=tick-lastTx;
 Frame a=reply(sent);a.relay=3;a.hops=2;a.clockMs=tick;
 if(age==5)a.session++;
 else if(age==10)a.seq++;
 else if(age==15){r={a,tick,999,80};return true;}
 else if(age!=(lastTx<16000?1550:40))return false;
 r={a,tick,target,80};return true;
}
void emitLine(const char* fmt,...){
 char buf[768];va_list a;va_start(a,fmt);int n=vsnprintf(buf,sizeof buf,fmt,a);va_end(a);
 assert(n>0&&n<768);puts(buf);
}
NodeState nodes[4]; Frame desired[4];
namespace radio {
using QueueHandle_t=int;
constexpr int pdTRUE=1,ESP_ZB_AF_HA_PROFILE_ID=260;
int inbox=1,lost=0;
bool fullInbox=false;
struct esp_zb_apsde_data_ind_t {
 uint8_t status=0,dst_endpoint=10,src_endpoint=10,dst_addr_mode=2;
 uint16_t profile_id=260,cluster_id=cfg::Cluster,dst_short_addr=0xffff,src_short_addr=301;
 uint8_t* asdu=nullptr;uint32_t asdu_length=44;int lqi=90;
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
 in.dst_endpoint=10;in.asdu_length=43;incoming(in);assert(!strcmp(event.reason,"LENGTH"));
 assert(previous.raw && previous.length==43 && !previous.session);
 in.cluster_id=123;in.profile_id=42;
 assert(!incoming(in) && event.raw && event.cluster==123 && event.profile==42);
 in.cluster_id=cfg::Cluster;in.profile_id=260;
 in.asdu_length=44;f.seq=0;incoming(in);assert(!strcmp(event.reason,"SEQ"));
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
src+=part("ZigbeeGateway.cpp","static void process","static void receiver")
src+=r'''
void checkHistory(){
 NodeState n;Frame f;f.session=41;f.seq=1;
 n.accept(f,100);f.seq=3;f.previousSeq=1;f.previousRtt=44;
 n.accept(f,200);assert(n.newRtt && n.gaps()==1);
 assert(n.expire(7800));f.seq=2;
 n.accept(f,7900);assert(!n.latest && !n.online && n.lastSeen==200 && !n.gaps());
 assert(n.outOfOrder==1 && n.latePackets==1 && !n.newRtt);
 f.seq=4;n.accept(f,8000);assert(!n.online && !n.newRtt);
 f.seq=5;f.previousSeq=4;n.accept(f,8100);
 assert(n.online && n.newRtt && n.recoveryCount==1 && n.recoveryMs==300);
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
int main(){

 radio::checkCallbacks();
 checkHistory();checkPaths();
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
}
'''
with tempfile.TemporaryDirectory() as d:
    f=pathlib.Path(d)/'test.cpp'
    f.write_text(src)
    exe=f.with_suffix('.exe')
    subprocess.run(['g++','-std=c++17','-DDEVICE_ID=1','-I',root/'include',f,root/'src/NodeManager.cpp','-o',exe],check=True)
    lines=subprocess.check_output([exe],text=True).splitlines()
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
    assert len(samples)==4
    for a,b in zip(samples[::2],samples[1::2]):
        assert a['hops']==2 and a['relay']==3 and a['lqi_source_router']==99 and a['lqi']==120 and not a['applied']
        assert b['relay'] is None and b['hops']==1 and b['applied'] and b['duplicates']==1
    print('PASS: relay, ACK, config echo, direct, loss, duplicate, offline, JSON')
