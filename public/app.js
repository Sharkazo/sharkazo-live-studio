const totalEl=document.getElementById("totalFollowers");
const profileCard=document.getElementById("profileCard");
const messageEl=document.getElementById("message");
const profileBtn=document.getElementById("profileBtn");
const updateBtn=document.getElementById("updateBtn");
const updateMessage=document.getElementById("updateMessage");
let allStats={},metric="followersGained",range={from:"",to:""};
const info={
 followersGained:{label:"Abonnés gagnés",format:v=>Math.round(v).toLocaleString("fr-FR"),available:true},
 views:{label:"Vues",format:v=>Math.round(v).toLocaleString("fr-FR"),available:false},
 revenue:{label:"Revenus",format:v=>Number(v).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €",available:false}
};
function today(){const d=new Date(Date.now()-new Date().getTimezoneOffset()*60000);return d.toISOString().slice(0,10)}
function showPage(name){
 document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+name));
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
 const t={dashboard:["Tableau de bord","Ton profil TikTok et ton nombre d'abonnés."],stats:["Statistiques","Visualise l'évolution de tes statistiques."],settings:["Paramètres","Configuration de l'application."]}[name];
 document.getElementById("pageTitle").textContent=t[0];document.getElementById("pageSubtitle").textContent=t[1];
 if(name==="stats")renderChart();
}
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
function render(d){
 totalEl.textContent=Number.isFinite(d.totalFollowers)?Number(d.totalFollowers).toLocaleString("fr-FR"):"—";
 if(d.profile){
  profileCard.hidden=false;
  document.getElementById("profileName").textContent=d.profile.nickname||d.username;
  document.getElementById("profileHandle").textContent="@"+(d.profile.uniqueId||d.username);
  const a=document.getElementById("profileAvatar");a.textContent="S";
  if(d.profile.avatar){const im=document.createElement("img");im.src=d.profile.avatar;im.alt="";im.onerror=()=>{im.remove();a.textContent="S"};a.replaceChildren(im)}
  document.getElementById("username").value=d.username||d.profile.uniqueId||"";
 }
 document.getElementById("totalHint").textContent=Number.isFinite(d.totalFollowers)?"Nombre actuel d'abonnés récupéré sur TikTok":"TikTok ne rend pas le nombre d'abonnés accessible actuellement";
}
async function json(url,opts={}){
 const r=await fetch(url,opts),d=await r.json().catch(()=>({error:"Réponse serveur invalide. Redémarre l'application."}));
 if(!r.ok)throw Error(d.error||"Erreur inconnue");return d;
}
document.getElementById("profileForm").addEventListener("submit",async e=>{
 e.preventDefault();profileBtn.disabled=true;messageEl.textContent="Récupération du profil TikTok…";
 try{
  const d=await json("/api/profile",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:document.getElementById("username").value.trim()})});
  render(d);messageEl.textContent=Number.isFinite(d.totalFollowers)?"Profil connecté ! Le total se mettra à jour automatiquement.":"Profil récupéré, mais TikTok masque actuellement le nombre d'abonnés.";
 }catch(x){messageEl.textContent=x.message}finally{profileBtn.disabled=false}
});
function getRange(){
 if(range.from&&range.to)return range;
 const n=Number(document.getElementById("rangePreset").value),end=new Date(),start=new Date();
 start.setDate(start.getDate()-(n===1?0:n-1));
 return{from:new Date(start.getTime()-start.getTimezoneOffset()*60000).toISOString().slice(0,10),to:today()};
}
function renderChart(){
 const {from,to}=getRange(),dates=[],d=new Date(from+"T12:00:00"),end=new Date(to+"T12:00:00");
 if(!from||!to||isNaN(d)||isNaN(end)||d>end)return;
 while(d<=end&&dates.length<370){dates.push(d.toISOString().slice(0,10));d.setDate(d.getDate()+1)}
 const available=info[metric].available,vals=dates.map(x=>Number(allStats[x]?.[metric]||0)),sum=vals.reduce((a,b)=>a+b,0);
 document.getElementById("chartMetricLabel").textContent=info[metric].label;
 document.getElementById("chartTotal").textContent=available?info[metric].format(sum):"—";
 document.getElementById("chartPeriod").textContent=from+" → "+to;
 document.getElementById("dataNote").textContent=metric==="followersGained"?"Comptage automatique des hausses du nombre public d'abonnés. L'application vérifie le compteur périodiquement lorsqu'elle reste ouverte.":"Cette donnée n'est pas accessible automatiquement avec la connexion publique actuelle. Une intégration officielle TikTok Analytics est nécessaire pour l'afficher sans saisie manuelle.";
 const svg=document.getElementById("statsChart"),ns="http://www.w3.org/2000/svg";svg.replaceChildren();
 if(!available){const t=document.createElementNS(ns,"text");t.setAttribute("x","450");t.setAttribute("y","135");t.setAttribute("text-anchor","middle");t.setAttribute("fill","#b7a9c9");t.textContent="Données indisponibles via l'API publique actuelle";svg.append(t)}
 else{
  const left=48,right=880,top=22,bottom=228,max=Math.max(1,...vals);
  for(let i=0;i<4;i++){const y=top+(bottom-top)*i/3,l=document.createElementNS(ns,"line");l.setAttribute("x1",left);l.setAttribute("x2",right);l.setAttribute("y1",y);l.setAttribute("y2",y);l.setAttribute("stroke","#302a3d");l.setAttribute("stroke-dasharray","4 5");svg.append(l)}
  const pts=vals.map((v,i)=>[left+(dates.length===1?0:i*(right-left)/(dates.length-1)),bottom-v/max*(bottom-top)]);
  if(vals.some(v=>v>0)){const poly=document.createElementNS(ns,"polyline");poly.setAttribute("points",pts.map(p=>p.join(",")).join(" "));poly.setAttribute("fill","none");poly.setAttribute("stroke","#b78aff");poly.setAttribute("stroke-width","3");poly.setAttribute("stroke-linecap","round");poly.setAttribute("stroke-linejoin","round");svg.append(poly);pts.forEach((p,i)=>{if(dates.length<=31||i===0||i===pts.length-1){const c=document.createElementNS(ns,"circle");c.setAttribute("cx",p[0]);c.setAttribute("cy",p[1]);c.setAttribute("r","4");c.setAttribute("fill","#d7baff");svg.append(c)}})}
  else{const t=document.createElementNS(ns,"text");t.setAttribute("x","450");t.setAttribute("y","135");t.setAttribute("text-anchor","middle");t.setAttribute("fill","#92899f");t.textContent="Aucune hausse détectée sur cette période";svg.append(t)}
 }
 const axis=document.getElementById("chartAxis");axis.replaceChildren();
 [0,Math.floor((dates.length-1)/2),dates.length-1].filter((x,i,a)=>a.indexOf(x)===i).forEach(i=>{const s=document.createElement("span");s.textContent=new Date(dates[i]+"T12:00:00").toLocaleDateString("fr-FR",{day:"2-digit",month:"short"});axis.append(s)});
}
document.querySelectorAll(".metric-tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".metric-tab").forEach(x=>x.classList.toggle("active",x===b));metric=b.dataset.metric;renderChart()}));
document.getElementById("rangePreset").addEventListener("change",e=>{range={from:"",to:""};document.getElementById("customRange").hidden=e.target.value!=="custom";if(e.target.value!=="custom")renderChart()});
document.getElementById("applyRange").addEventListener("click",()=>{range={from:document.getElementById("dateFrom").value,to:document.getElementById("dateTo").value};if(!range.from||!range.to||range.from>range.to){document.getElementById("dataNote").textContent="Choisis une période valide.";return}renderChart()});
async function loadStats(){try{allStats=await json("/api/stats");renderChart()}catch(e){document.getElementById("dataNote").textContent=e.message}}
async function checkUpdates(){
 updateBtn.disabled=true;updateMessage.textContent="Vérification de GitHub…";
 try{const d=await json("/api/update-check");updateMessage.textContent=d.updateAvailable?"Nouvelle version disponible : "+d.latestVersion:"Tu utilises la dernière version ("+d.currentVersion+").";updateBtn.textContent=d.updateAvailable?"Installer la mise à jour":"Vérifier à nouveau";updateBtn.dataset.available=d.updateAvailable?"true":"false"}
 catch(e){updateMessage.textContent=e.message}finally{updateBtn.disabled=false}
}
updateBtn.addEventListener("click",async()=>{
 if(updateBtn.dataset.available!=="true")return checkUpdates();updateBtn.disabled=true;
 try{const d=await json("/api/update",{method:"POST"});updateMessage.textContent=d.message;setTimeout(()=>location.reload(),3500)}
 catch(e){updateMessage.textContent=e.message;updateBtn.disabled=false}
});
fetch("/api/status").then(r=>r.json()).then(render).catch(()=>{});loadStats();checkUpdates();