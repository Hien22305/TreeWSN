/* Reproducible interval metrics. Window PDR remains a firmware field.
 * A/B are source counter snapshots of one id/session and gateway epoch.
 * N is DATA seq in (A.queued, B.queued], including late arrivals.
 */
(function(T){
  "use strict";
  function describe(values){
    const a=values.filter(Number.isFinite).sort((x,y)=>x-y),n=a.length;
    return n?{count:n,min:a[0],mean:a.reduce((x,y)=>x+y,0)/n,p95:a[Math.ceil(.95*n)-1],max:a[n-1]}:{count:0};
  }
  function interval(s,A,B){
    if(!A||!B)return {valid:false,reason:"Chọn đủ hai mốc statistics."};
    const a=A.message,b=B.message;
    if(a.id!==b.id||a.session!==b.session||A.gatewayEpoch!==B.gatewayEpoch||A.index>=B.index)return {valid:false,reason:"Hai mốc phải cùng nguồn, session, phiên gateway và đúng thứ tự."};
    if(s.gaps.some(g=>g.index>A.index&&g.index<=B.index))return {valid:false,reason:"Log gián đoạn hoặc mất dữ liệu giữa hai mốc."};
    const keys=["queued","sample_total","ack_ok","ack_timeout","ack_abort","send_error","skipped_samples","tx_total"];
    const delta=Object.fromEntries(keys.map(k=>[k,b[k]-a[k]]));
    if(Object.values(delta).some(v=>v<0)||!delta.queued||!delta.sample_total)return {valid:false,reason:"Bộ đếm giảm hoặc mẫu số bằng 0."};
    for(const m of [a,b]){
      if(m.queued!==m.ack_ok+m.ack_timeout+m.ack_abort||m.tx_total!==m.queued+m.send_error||m.sample_total!==m.tx_total+m.skipped_samples)return {valid:false,reason:"Quan hệ bộ đếm không nhất quán."};
    }
    const seqs=new Set(s.entries.filter(e=>e.kind==="message"&&e.gatewayEpoch===A.gatewayEpoch&&e.message.type==="sample"&&e.message.id===a.id&&e.message.session===a.session&&e.message.seq>a.queued&&e.message.seq<=b.queued).map(e=>e.message.seq));
    if(seqs.size>delta.queued)return {valid:false,reason:"Số DATA vượt chênh lệch queued."};
    const rtt=s.rtt.filter(e=>e.gatewayEpoch===A.gatewayEpoch&&e.message.id===a.id&&e.message.session===a.session&&e.message.rtt_seq>a.queued&&e.message.rtt_seq<=b.queued).map(e=>e.message.rtt_ms);
    return {valid:true,N:seqs.size,delta,pdr:100*seqs.size/delta.queued,completeness:100*seqs.size/delta.sample_total,ack:100*delta.ack_ok/delta.queued,rtt:describe(rtt),
      observedUntil:s.entries.at(-1)?.receivedAt,A:A.index,B:B.index};
  }
  T.measurements={describe,interval};
})(globalThis.TW=globalThis.TW||{});
