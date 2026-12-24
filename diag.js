const net=require('net'),{etatServeur}=require('./src/etat.js')
const vi=n=>{const o=[];do{let b=n&127;n>>>=7;if(n)b|=128;o.push(b)}while(n);return Buffer.from(o)}
const pk=(...m)=>{const c=Buffer.concat(m);return Buffer.concat([vi(c.length),c])}
const H='91.197.6.164',P=22974
function brut(nom,pv){return new Promise(r=>{const t0=Date.now();let b=Buffer.alloc(0),ev=[];const s=net.connect(P,H);const f=()=>{console.log(nom,ev.join(' '),'octets',b.length,'debut',b.subarray(0,16).toString('hex'),JSON.stringify(b.toString('latin1').slice(3,260)),'fin',JSON.stringify(b.toString('latin1').slice(-160)));s.destroy();r()}
 s.on('connect',()=>{ev.push('connect@'+(Date.now()-t0));const h=Buffer.from(H),p=Buffer.alloc(2);p.writeUInt16BE(P);s.write(Buffer.concat([pk(vi(0),vi(pv),vi(h.length),h,p,vi(1)),pk(vi(0))]))});s.on('data',d=>{b=Buffer.concat([b,d]);ev.push('d'+d.length+'@'+(Date.now()-t0))});s.on('error',e=>ev.push('err '+e.code));s.on('close',()=>ev.push('close@'+(Date.now()-t0)));setTimeout(f,15000)})}
;(async()=>{console.log('lanceur',await etatServeur(H+':'+P));await brut('brut',767);console.log('lanceur 20s',await etatServeur(H+':'+P,20000))})()
