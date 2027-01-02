/* Durable browser storage. Each capture is independent, including simulations.
 * Save failures propagate to the UI. This is local IndexedDB, not a server.
 */
(function(T){
  "use strict";
  let database;
  async function open(){
    if(database)return database;
    database=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("treewsn-web-1",1);
      r.onupgradeneeded=()=>{r.result.createObjectStore("captures",{keyPath:"id"});r.result.createObjectStore("preferences")};
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });return database;
  }
  async function request(store,mode,action){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store,mode),r=action(tx.objectStore(store));
      tx.oncomplete=()=>resolve(r.result);tx.onerror=tx.onabort=()=>reject(tx.error||r.error);
    });
  }
  T.storage={
    open,save:s=>request("captures","readwrite",o=>o.put(T.store.toJSON(s))),
    async list(){const all=await request("captures","readonly",o=>o.getAll());return all.map(c=>({id:c.id,label:c.label,source:c.source,startedAt:c.startedAt})).sort((a,b)=>b.startedAt.localeCompare(a.startedAt))},
    async load(id){const o=await request("captures","readonly",o=>o.get(id));return o?T.store.fromJSON(o):null},
    preferences:()=>request("preferences","readonly",o=>o.get("settings")),
    setPreferences:p=>request("preferences","readwrite",o=>o.put(p,"settings"))
  };
})(globalThis.TW=globalThis.TW||{});
