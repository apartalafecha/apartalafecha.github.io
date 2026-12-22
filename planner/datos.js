// Capa de datos: Supabase. Cada planner solo recibe y escribe lo suyo (reglas en la base, funciones pl_*).
const TIPOS=["tareas","categorias","proveedores","pagos","citas","tablero","invitados","plano","logistica","dia","imprevistos"];
const DB={ev:{},d:{},pub:{},cola:{},listo:false,sb:null,uid:null,correo:"",admin:false,desde:null,mov:0,assets:null,desc:null,pubT:{}};
const nuevoId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7).padEnd(5,"0");
const esObj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const mezcla=(a,b)=>{const r={...a};for(const k in b)r[k]=esObj(b[k])&&esObj(r[k])?mezcla(r[k],b[k]):b[k];return r};
let alCambiar=()=>{},alEstado=()=>{},alPublicar=()=>{};
const L=(k,ev=S.ev)=>Object.entries(DB.d[ev+"~"+k]?.items||{}).filter(([,v])=>v).map(([id,v])=>({...v,id}));
const uno=(k,id,ev=S.ev)=>{const v=id&&DB.d[ev+"~"+k]?.items?.[id];return v?{...v,id}:null};
function guardar(k,id,patch,ev=S.ev){const c=ev+"~"+k,viejo=DB.d[c]||{items:{}},prev=viejo.items?.[id];
  DB.d[c]={...viejo,items:{...viejo.items,[id]:patch&&prev?mezcla(prev,patch):patch}};encolar("datos/"+c,{items:{[id]:patch}});tocaPub(ev,k);return id}
function guardarVarios(k,mapa,ev=S.ev){const c=ev+"~"+k,viejo=DB.d[c]||{items:{}};DB.d[c]={...viejo,items:mezcla(viejo.items||{},mapa)};encolar("datos/"+c,{items:mapa});tocaPub(ev,k)}
function guardarEv(id,patch){DB.ev[id]=mezcla(DB.ev[id]||{},patch);encolar("eventos/"+id,patch);tocaPub(id,"evento")}
function encolar(ruta,patch){const q=DB.cola[ruta]??={pend:null};q.pend=q.pend?mezcla(q.pend,patch):patch;DB.mov++;alEstado("Guardando…");clearTimeout(q.t);q.t=setTimeout(()=>vaciar(ruta),350)}
async function vaciar(ruta){const q=DB.cola[ruta];if(!q||q.ocupado||!q.pend||!DB.uid)return;
  q.ocupado=true;const envio=q.pend;q.enviando=envio;q.pend=null;const [c,r]=ruta.split("/"),[ev,k]=r.split("~");let error;
  try{({error}=await DB.sb.rpc("pl_guardar",{p_evento:ev,p_tipo:c==="eventos"?"evento":k,p_patch:envio}))}catch(x){error=x}
  if(error){q.pend=q.pend?mezcla(envio,q.pend):envio;q.err=(q.err||0)+1;console.warn("guardar",ruta,error.message)}else q.err=0;
  q.ocupado=false;q.enviando=null;DB.mov++;
  if(q.err>3)return alEstado("Sin guardar",()=>{q.err=0;vaciar(ruta)});
  if(q.pend)setTimeout(()=>vaciar(ruta),q.err?1500*q.err:50);else if(!pendientes())alEstado("Guardado")}
const pendientes=()=>Object.values(DB.cola).some(q=>q.pend||q.ocupado)||Object.values(DB.pubT).some(Boolean);
const conCola=(ruta,x)=>{const q=DB.cola[ruta];if(q?.enviando)x=mezcla(x,q.enviando);if(q?.pend)x=mezcla(x,q.pend);return x};
async function cargar(todo){const mov=DB.mov,{data,error}=await DB.sb.rpc("pl_todo",{p_desde:todo?null:DB.desde});
  if(error)throw error;
  if(!todo&&(mov!==DB.mov||pendientes()))return; // hubo cambios locales mientras llegaba: se toma en la siguiente vuelta
  if(todo){DB.ev={};DB.d={}}
  for(const x of data.docs){if(x.t==="evento")DB.ev[x.e]=conCola("eventos/"+x.e,x.d);else{const c=x.e+"~"+x.t;DB.d[c]=conCola("datos/"+c,x.d)}}
  const antes=JSON.stringify(DB.pub);DB.pub=data.pub||{};DB.admin=data.admin;DB.desde=data.ahora;DB.listo=true;if(todo||data.docs.length||antes!==JSON.stringify(DB.pub))alCambiar()}
async function abrirDatos(){
  DB.sb=window.supabase.createClient(AF_SUPABASE_URL,AF_SUPABASE_KEY,{auth:{storageKey:"af-planner-sesion",persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  DB.desc={save:({filename,data})=>{const a=document.createElement("a");a.href=URL.createObjectURL(data);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}};
  const m=/^#acceso-(invite|recovery)-([\w-]+)$/.exec(location.hash);if(m)return pantalla("clave",{tipo:m[1],ficha:m[2]});
  const {data}=await DB.sb.auth.getSession();data.session?entrar(data.session):pantalla("entrar")}
async function entrar(ses){DB.uid=ses.user.id;DB.correo=ses.user.email;DB.assets=true;
  try{await cargar(true)}catch(x){if(/SIN_ACCESO/.test(x.message)){await DB.sb.auth.signOut();DB.uid=null;return pantalla("entrar",{msj:"Esta cuenta no tiene acceso al Planner. Escríbenos para activarla."})}return pantalla("fallo")}
  clearInterval(DB.rel);DB.rel=setInterval(()=>document.visibilityState==="visible"&&refrescar(),30000)}
const refrescar=()=>DB.uid&&DB.listo&&!pendientes()?cargar(false).catch(()=>{}):null;
document.addEventListener("visibilitychange",()=>document.visibilityState==="visible"&&refrescar());
addEventListener("beforeunload",ev=>{if(DB.uid&&pendientes()){ev.preventDefault();ev.returnValue=""}});
// ----- archivos
async function subirFoto(file,lado=1400,privado){let b=file,ext="pdf";
  if(file.type.startsWith("image/")){const img=await createImageBitmap(file),k=Math.min(1,lado/Math.max(img.width,img.height)),c=document.createElement("canvas");c.width=img.width*k;c.height=img.height*k;const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);b=await new Promise(r=>c.toBlob(r,"image/jpeg",.82));ext="jpg"}
  else if(file.type.startsWith("audio/")||/\.(mp3|m4a)$/i.test(file.name))ext=/mp3$/i.test(file.name)?"mp3":"m4a";
  else if(file.type!=="application/pdf")throw Error("Ese tipo de archivo no se puede subir.");
  if(b.size>10485760)throw Error("El archivo pesa más de 10 MB.");
  const ruta=`${DB.uid}/${S.ev}/${nuevoId()}.${ext}`,{error}=await DB.sb.storage.from(privado?"planner-docs":"planner").upload(ruta,b,{contentType:{jpg:"image/jpeg",pdf:"application/pdf",mp3:"audio/mpeg",m4a:"audio/mp4"}[ext],cacheControl:"31536000"});
  if(error)throw Error("No se pudo subir el archivo. Intenta de nuevo.");return ruta}
// ----- publicación: un toque la primera vez; después los cambios suben solos
const publicada=ev=>DB.pub[ev]?.activa?DB.pub[ev]:null;
const linkInv=(ev,g)=>`${location.origin}/i/?b=${DB.pub[ev].slug}${g?"&g="+g:""}`;
function datosPublicos(id){const x=DB.ev[id],h=k=>L(k,id);return{a:x.a,b:x.b,fecha:x.fecha,hora:x.hora,lugar:x.lugar,direccion:x.direccion,mapa:x.mapa,estilo:{vestimenta:x.estilo.vestimenta,detalle:x.estilo.detalle},inv:x.inv,
  itin:h("dia").filter(d=>d.publico).sort((a,b)=>a.min-b.min).map(d=>({hora:horaDe(d.min),titulo:d.titulo})),hosp:h("logistica").filter(z=>z.tipo==="hotel").map(z=>({nombre:z.nombre,punto:z.punto,codigo:z.codigo}))}}
async function publicar(ev){const {data,error}=await DB.sb.rpc("pl_publicar",{p_evento:ev,p_slug:slug(DB.ev[ev]),p_data:datosPublicos(ev)});if(error)throw error;DB.pub[ev]={slug:data,activa:true};return data}
function tocaPub(ev,k){if(!publicada(ev)||!["evento","dia","logistica"].includes(k))return;clearTimeout(DB.pubT[ev]);alPublicar("Actualizando el link…");
  DB.pubT[ev]=setTimeout(()=>subePub(ev,0),1500)}
async function subePub(ev,n){try{if(publicada(ev))await publicar(ev);DB.pubT[ev]=null;alPublicar("El link está al día.");if(!pendientes())alEstado("Guardado")}
  catch{if(n<4)DB.pubT[ev]=setTimeout(()=>subePub(ev,n+1),3000*(n+1));else{DB.pubT[ev]=null;alPublicar("El link no se pudo actualizar. Toca Actualizar ahora.")}}}
// Crea una boda completa a partir de las plantillas
function crearBoda(x){const id=nuevoId(),hoy=hoyISO(),falta=x.fecha?dias(hoy,x.fecha):360,fac=Math.min(1,Math.max(0,falta)/360),est=TPL.estilos[x.estilo]||TPL.estilos["Jardín romántico"];
  const ev={a:x.a,b:x.b,fecha:x.fecha||"",hora:x.hora||"17:00",lugar:x.lugar||"",direccion:"",mapa:"",telefono:"",aforo:0,presupuesto:+x.presupuesto||0,invitados:+x.invitados||100,estado:"activa",creado:hoy,notas:"",estilo:{nombre:x.estilo,pal:est.pal,concepto:"",luz:est.luz,papeleria:est.papeleria,ambientacion:est.ambientacion,vestimenta:est.vestimenta,detalle:est.detalle,evitar:"Blanco y marfil, reservados para la novia",protocolo:TPL.protocolo}};
  ev.inv=invInicial(ev);guardarEv(id,ev);const m={},pon=(k,arr)=>{m[k]={};arr.forEach((o,i)=>m[k]["p"+String(i).padStart(2,"0")]=o)};
  pon("categorias",TPL.categorias.map(([n,p],i)=>({nombre:n,estimado:Math.round(ev.presupuesto*p/100),orden:i})));
  pon("tareas",[...TPL.tareas.map(([d,t,a,p])=>({titulo:t,area:a,alta:!!p,hecho:false,quien:"Planner",vence:x.fecha?suma(x.fecha,-Math.round(d<=30?Math.min(d,falta):Math.max(30,d*fac))):""})),
    ...["venue","kit","cierre"].flatMap(l=>TPL[l].map((t,i)=>({titulo:t,lista:l,orden:i,hecho:false})))]);
  const [h,mi]=ev.hora.split(":").map(Number);pon("dia",TPL.dia.map(([d,dur,t,pub])=>({min:h*60+mi+d,dur,titulo:t,publico:!!pub,quien:"",hecho:false})));
  for(const k of TIPOS)guardarVarios(k,m[k]||{},id);return id}
