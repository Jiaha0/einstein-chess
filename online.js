// Each room has its own random key. Only a hash is used for the MQTT topic.
const relayUrls = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const hex = bytes => Array.from(bytes,n => n.toString(16).padStart(2,'0')).join('');
const randomId = () => hex(crypto.getRandomValues(new Uint8Array(16)));
let library;
function loadMqtt() {
  return library ||= new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'mqtt.min.js';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}
async function connectRoom(code, host, receive, status) {
  const bytes = Uint8Array.from(code.match(/../g), b => parseInt(b,16));
  const topic = 'einst-v1/' + hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
  const key = await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
  await loadMqtt();
  const input = topic + (host ? '/blue' : '/red');
  const output = topic + (host ? '/red' : '/blue');
  const encode = s => new TextEncoder().encode(s);
  const ready = new Set();
  const seen = new Set();
  let closed = false;
  const clients = relayUrls.map(url => {
    const client = mqtt.connect(url,{
      clientId:'ec'+randomId().slice(0,20), clean:true, reconnectPeriod:4000,
      keepalive:25, connectTimeout:9000, queueQoSZero:false, resubscribe:false
    });
    client.on('error',()=>{});
    client.on('connect',()=>client.subscribe(input,{qos:0},(err,grants)=>{
      if (!closed && !err && grants?.[0]?.qos === 0) {
        ready.add(client);
        status(true);
      }
    }));
    client.on('close',()=>{
      ready.delete(client);
      if (!closed && !ready.size) status(false);
    });
    client.on('message',async (channel,packet)=>{
      if (closed || channel!==input || packet.length>8192 || packet.length<28) return;
      const iv = packet.subarray(0,12);
      const id = hex(iv);
      if (seen.has(id)) return;
      try {
        const data = await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encode(input)},key,packet.subarray(12));
        if (closed || seen.has(id)) return;
        seen.add(id);
        if (seen.size>512) seen.delete(seen.values().next().value);
        const msg = JSON.parse(new TextDecoder().decode(data));
        if (msg && typeof msg === 'object') receive(msg);
      } catch { /* Ignore unrelated or malformed messages. */ }
    });
    return client;
  });
  return {
    async send(msg) {
      if (closed || !ready.size) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(output)},key,encode(JSON.stringify(msg)));
      const packet = new Uint8Array(12+bytes.byteLength);
      packet.set(iv);
      packet.set(new Uint8Array(bytes),12);
      for (const client of ready) if (client.connected) client.publish(output,packet,{retain:false,qos:0});
    },
    close() {
      closed = true;
      ready.clear();
      for (const client of clients) client.end(true);
    }
  };
}
