/* Read-only Web Serial adapter. No writer, SET, DEBUG, ACK or reset commands.
 * Reconnects the already granted port. A new permission needs user interaction.
 */
(function(T){
  "use strict";
  function create({onLine,onState,onGap}){
    let port,reader,running=false,generation=0,retry;
    async function pump(token){
      try{
        await port.open({baudRate:115200,dataBits:8,stopBits:1,parity:"none",flowControl:"none"});
        onState("connected");reader=port.readable.getReader();
        const decoder=new TextDecoder(),buffer=T.protocol.lineBuffer(onLine);
        try{while(running&&token===generation){
          const {value,done}=await reader.read();if(done)break;buffer.push(decoder.decode(value,{stream:true}));
        }}finally{
          const tail=buffer.reset();if(tail)onGap("Dòng dở bị loại khi ngắt COM");
          reader.releaseLock();reader=null;
        }
      }catch(e){onState("error",e.message)}
      finally{
        if(port)await port.close().catch(()=>{});
        if(running&&token===generation){onGap("Mất kết nối COM");onState("retry");retry=setTimeout(()=>pump(token),2000)}
      }
    }
    return {
      async connect(){
        if(!navigator.serial)throw Error("Trình duyệt chưa hỗ trợ Web Serial. Hãy mở bằng Chrome hoặc Edge.");
        if(running)return;
        port=await navigator.serial.requestPort();running=true;const token=++generation;
        onState("opening");void pump(token);
      },
      async stop(){
        running=false;generation++;clearTimeout(retry);
        await reader?.cancel().catch(()=>{});
        if(port)await port.close().catch(()=>{});
        onState("disconnected");
      }
    };
  }
  T.serial={create};
})(globalThis.TW=globalThis.TW||{});
