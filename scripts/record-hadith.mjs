// Records the hadith in index.html as MP3s with an AI voice, for the app to play.
// Run by .github/workflows/record-hadith.yml, which is started by hand.
//
// Env: PROVIDER (openai|gemini), VOICES (comma-separated, blank for the defaults),
//      SCOPE (samples|all), API_KEY, CHECK_KEY (a Gemini key). Needs ffmpeg. No npm packages.
//
// Every piece is played back to a Gemini model, which writes down what it hears. That is compared with
// the hadith, word by word. A hadith whose words still differ after 3 takes is not published.
// This is a filter, not proof: the listener ignores vowel marks and can overlook or "correct" a mistake.
// DRY_RUN=1 lists what would be recorded and makes no calls.
//
// Never prints the key or the provider's error text, which can echo part of a key.
import {readFileSync,writeFileSync,appendFileSync,mkdirSync,existsSync,statSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";

const DIR="audio/hadith",MANIFEST=join(DIR,"manifest.json"),RATE=24000;
const NEW=process.env.NEW_DIR||"new-recordings"; // new files go here; save-recordings.mjs puts them in the repository
const SAMPLES=["S12","N7","N1"]; // 6, 30 and 87 words
const STYLE="calm, clear, formal Arabic reading"; // kept short: Google says long style text makes a voice drift
const LISTENER="gemini-3.8-flash",TAKES=3,STOP_AFTER=100*60*1000;
const LISTEN="Write down exactly the Arabic words spoken in this audio, in order. Include every added, repeated, dropped or wrong word just as you hear it. The speaker may make mistakes. Do not correct them, and do not complete the text from a hadith or verse you know. Write numbers as words. No vowel marks, no punctuation, no comments. Give only the words."
const PROVIDERS={
  openai:{model:"gpt-4o-mini-tts",defaults:["marin","cedar"],
    voices:["alloy","ash","ballad","coral","echo","fable","nova","onyx","sage","shimmer","verse","marin","cedar"],speak:openai},
  gemini:{model:"gemini-3.8-flash-tts",defaults:["Charon","Kore"],
    voices:["Zephyr","Puck","Charon","Kore","Fenrir","Leda","Orus","Aoede","Callirrhoe","Autonoe","Enceladus","Iapetus","Umbriel","Algieba","Despina","Erinome","Algenib","Rasalgethi","Laomedeia","Achernar","Alnilam","Schedar","Gacrux","Pulcherrima","Achird","Zubenelgenubi","Vindemiatrix","Sadachbia","Sadaltager","Sulafat"],speak:gemini}
};
class Fatal extends Error{}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function readHadith(){
  const m=readFileSync("index.html","utf8").match(/const HADITH=(\[\n[\s\S]*?\n\]);/);
  if(!m)throw new Fatal("Could not find the HADITH list in index.html.");
  return JSON.parse(m[1]);
}
// Must match textHash() in index.html.
function textHash(h){let x=2166136261;for(const c of new TextEncoder().encode(JSON.stringify([h.ar,h.say||[]]))){x^=c;x=Math.imul(x,16777619)>>>0;}return x.toString(16).padStart(8,"0");}

// The wording and vowel marks stay as they are. Only quote marks, brackets and dashes go.
function spoken(h){
  let t=h.ar.replace(/[«»"﴿﴾]/g,"").replace(/[-–—]/g," ").replace(/\s+([،,.:؛؟!])/g,"$1").replace(/\s+/g," ").trim();
  for(const [a,b] of h.say||[])t=t.replace(new RegExp(`(^|\\s)${a}(?=[\\s،,.:؛؟!]|$)`,"g"),`$1${b}`);
  return t;
}
// Long hadith go out in short pieces, cut at a sentence end where there is one. Voices add words in long text.
function pieces(t,max=350){
  const out=[];
  while(t.length>max*1.25){
    const head=t.slice(0,max);
    let cut=-1;
    for(const re of [/[.؟!](?=\s)/g,/[؛،:](?=\s)/g,/\s/g]){for(const m of head.matchAll(re))if(m.index>max*0.4)cut=m.index+1;if(cut>0)break;}
    if(cut<0)cut=max;
    out.push(t.slice(0,cut).trim());t=t.slice(cut).trim();
  }
  if(t)out.push(t);
  return out;
}

async function post(url,headers,body,who){
  for(let tries=1;;tries++){
    let r;
    try{r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(180000)});}
    catch(e){if(tries<3){await sleep(3000*tries);continue;}throw new Error("no answer from the provider");}
    if(r.ok)return r;
    let code="";try{const j=await r.json();code=String(j.error?.code||j.error?.status||"");}catch(e){}
    code=/^[A-Za-z0-9_]{1,40}$/.test(code)?code:"";
    if(r.status===402)throw new Fatal(who==="gemini"?"The Gemini prepay balance is empty (HTTP 402). Add credit on the Billing page in Google AI Studio, then run this again. Google Cloud billing is separate.":"OpenAI asks for payment (HTTP 402). Add credit there, then run this again.");
    const why=`HTTP ${r.status}${code?" "+code:""}`;
    if([400,401,403,404].includes(r.status)||code==="insufficient_quota")throw new Fatal(`${why}. Check that the key is valid, not expired, and has credit and access to this model.`);
    if(tries<4){await sleep(r.status===429?20000*tries:3000*tries);continue;}
    throw new Error(why);
  }
}
async function openai(text,voice,model,key){
  const r=await post("https://api.openai.com/v1/audio/speech",{Authorization:`Bearer ${key}`},{model,voice,input:text,instructions:STYLE,response_format:"pcm"},"openai");
  return Buffer.from(await r.arrayBuffer());
}
async function gemini(text,voice,model,key){
  const r=await post("https://generativelanguage.googleapis.com/v1beta/interactions",{"x-goog-api-key":key},{model,
    input:[{type:"user_input",content:[{type:"text",text,annotations:[{type:"speech_metadata",style:STYLE}]}]}],
    response_format:{type:"audio"},generation_config:{speech_config:[{voice}]}},"gemini");
  const j=await r.json();
  const a=(j.steps||[]).filter(s=>s.type==="model_output").flatMap(s=>s.content||[]).filter(c=>c.type==="audio").pop();
  if(!a?.data)throw new Error("the answer held no audio");
  return pcmOf(Buffer.from(a.data,"base64"));
}
// Takes the samples out of a WAV. Bytes with no header are already samples.
function pcmOf(b){
  if(b.toString("latin1",0,4)!=="RIFF")return b;
  let o=12;
  while(o+8<=b.length){
    const id=b.toString("latin1",o,o+4),n=b.readUInt32LE(o+4);
    if(id==="fmt "&&(b.readUInt16LE(o+10)!==1||b.readUInt32LE(o+12)!==RATE||b.readUInt16LE(o+22)!==16))throw new Error("the audio is not 24 kHz mono 16-bit");
    if(id==="data")return b.subarray(o+8,Math.min(b.length,o+8+n));
    o+=8+n+(n&1);
  }
  throw new Error("the WAV held no samples");
}
// ---- listen back ----
function wavOf(pcm){
  const h=Buffer.alloc(44);h.write("RIFF",0);h.writeUInt32LE(36+pcm.length,4);h.write("WAVEfmt ",8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
  h.writeUInt32LE(RATE,24);h.writeUInt32LE(RATE*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write("data",36);h.writeUInt32LE(pcm.length,40);
  return Buffer.concat([h,pcm]);
}
async function hear(pcm,key){
  const r=await post("https://generativelanguage.googleapis.com/v1beta/interactions",{"x-goog-api-key":key},{model:LISTENER,
    input:[{type:"text",text:LISTEN},{type:"audio",data:wavOf(pcm).toString("base64"),mime_type:"audio/wav"}],
    generation_config:{thinking_level:"low"}},"gemini");
  const j=await r.json();
  const t=(j.steps||[]).filter(s=>s.type==="model_output").flatMap(s=>s.content||[]).filter(c=>c.type==="text").map(c=>c.text).join(" ");
  if(!t.trim())throw new Error("the listen-back gave no words");
  return t;
}
// Spelling that sounds the same, or that the listener may write either way, counts as the same.
function words(t,say=[]){
  const norm=x=>x.replace(/ﷺ/g," صلى الله عليه وسلم ").replace(/ﷻ/g," جل جلاله ").replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,"")
    .replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/ؤ/g,"و").replace(/ئ/g,"ي").replace(/ء/g,"")
    .toLowerCase().replace(/[^\u0621-\u064Aa-z0-9]+/g," ").trim();
  const swap=new Map(say.map(([a,b])=>[norm(a),norm(b)]));
  return norm(t).split(" ").filter(Boolean).map(w=>w==="ابن"?"بن":w==="الرحمان"?"الرحمن":w).flatMap(w=>(swap.get(w)||w).split(" "));
}
function letters(a,b){ // edit distance
  let p=[...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=q;}
  return p[b.length];
}
// Lines the two up. "bad" means a word was added, dropped or changed. "near" means one letter is swapped, or an alef
// is missing, in a longer word, which is as likely the listener's spelling, so it is reported for a person to hear.
function compare(want,got){
  const n=want.length,m=got.length,D=Array.from({length:n+1},()=>Array(m+1).fill(null));
  D[0][0]={c:0};
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
    if(!i&&!j)continue;
    const o=[],add=(pi,pj,c,k,t)=>{if(pi>=0&&pj>=0)o.push({c:D[pi][pj].c+c,pi,pj,k,t});};
    if(i&&j){
      const a=want[i-1],b=got[j-1],near=a!==b&&Math.min(a.length,b.length)>=4&&letters(a,b)===1&&(a.length===b.length||a.replaceAll("ا","")===b.replaceAll("ا",""));
      add(i-1,j-1,a===b?0:near?0.5:1.1,a===b?"":near?"near":"bad",`${a} heard as ${b}`);
      if(i>1&&want[i-2]+a===b)add(i-2,j-1,0,"");
      if(j>1&&got[j-2]+b===a)add(i-1,j-2,0,"");
    }
    if(i)add(i-1,j,1,"bad",`dropped ${want[i-1]}`);
    if(j)add(i,j-1,1,"bad",`added ${got[j-1]}`);
    D[i][j]=o.reduce((x,y)=>y.c<x.c?y:x);
  }
  const bad=[],near=[];
  for(let i=n,j=m;i||j;){const d=D[i][j];if(d.k==="bad")bad.unshift(d.t);if(d.k==="near")near.unshift(d.t);i=d.pi;j=d.pj;}
  return {bad,near};
}

// Catches cut-off, runaway and silent results. The listen-back checks the words.
function check(pcm,text){
  const sec=pcm.length/2/RATE,words=text.split(" ").length,min=Math.max(0.5,words*0.22),max=words*1.6+5;
  let peak=0;for(let i=0;i+1<pcm.length;i+=2)peak=Math.max(peak,Math.abs(pcm.readInt16LE(i)));
  if(sec<min||sec>max)throw new Error(`${sec.toFixed(1)} s is not plausible for ${words} words`);
  if(peak<500)throw new Error("the audio is silent");
  return sec;
}
function saveMp3(pcm,file){
  const r=spawnSync("ffmpeg",["-v","error","-y","-f","s16le","-ar",String(RATE),"-ac","1","-i","-","-af","loudnorm=I=-16:TP=-1.5","-ar",String(RATE),"-c:a","libmp3lame","-b:a","48k",file],{input:pcm,env:{PATH:process.env.PATH},maxBuffer:1e8});
  if(r.status!==0)throw new Fatal("ffmpeg could not write the MP3.");
}

async function main(){
  const {PROVIDER="",SCOPE="samples"}=process.env,key=(process.env.API_KEY||"").trim(),dry=process.env.DRY_RUN==="1";
  const p=Object.hasOwn(PROVIDERS,PROVIDER)?PROVIDERS[PROVIDER]:null;
  if(!p)throw new Fatal("PROVIDER must be openai or gemini.");
  if(!["samples","all"].includes(SCOPE))throw new Fatal("SCOPE must be samples or all.");
  const asked=(process.env.VOICES||"").split(",").map(v=>v.trim()).filter(Boolean);
  const voices=[...new Set((asked.length?asked:p.defaults).map(v=>p.voices.find(x=>x.toLowerCase()===v.toLowerCase())))];
  if(voices.includes(undefined))throw new Fatal(`Unknown voice. Choose from: ${p.voices.join(", ")}.`);
  if(SCOPE==="all"&&asked.length!==1)throw new Fatal("To record all hadith, name exactly one voice.");
  if(voices.length>4)throw new Fatal("Name at most 4 voices.");
  const checkKey=(process.env.CHECK_KEY||"").trim();
  if(!key&&!dry)throw new Fatal(`The ${PROVIDER.toUpperCase()}_API_KEY secret is missing from this repository.`);
  if(!checkKey&&!dry)throw new Fatal("The GEMINI_API_KEY secret is missing. It is needed to check the words of each recording.");

  const hadith=readHadith().filter(h=>SCOPE==="all"||SAMPLES.includes(h.id)),began=Date.now();
  const man=existsSync(MANIFEST)?JSON.parse(readFileSync(MANIFEST,"utf8")):{voices:[]},fresh={voices:[]};
  let made=0,skipped=0,errors=0,seconds=0;const failed=[],listen=[];
  const report=()=>{
    const out=[`${dry?"Would record":"Recorded"} ${made}, already there ${skipped}, not published ${failed.length}, ${(seconds/60).toFixed(1)} minutes of audio.`];
    if(failed.length)out.push("","Not published:",...failed.map(x=>`- ${x}`));
    if(listen.length)out.push("","Published, but one letter was heard differently. Listen to these first:",...listen.map(x=>`- ${x}`));
    if(made&&!dry)out.push("","The check ignores vowel marks and can miss mistakes. Someone who knows the text should still listen.");
    console.log(out.join("\n"));
    if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,out.join("\n")+"\n");
  };
  // One piece: record, check length and loudness, listen back. Up to 3 takes.
  async function take(h,text,voice){
    let why="";
    for(let n=1;n<=TAKES;n++){
      const pcm=await p.speak(text,voice,p.model,key);let sec;
      try{sec=check(pcm,text);}catch(e){why=e.message;continue;}
      const {bad,near}=compare(words(text,h.say),words(await hear(pcm,checkKey),h.say));
      if(!bad.length)return {pcm,sec,near};
      why=bad.slice(0,4).join("; ")+(bad.length>4?`; and ${bad.length-4} more`:"");
    }
    throw Object.assign(new Error(why),{words:true});
  }
  try{
    for(const voice of voices){
      const vkey=`${PROVIDER}-${voice.toLowerCase()}`,dir=join(NEW,vkey),old=man.voices.find(x=>x.key===vkey);
      let v;
      for(const h of hadith){
        const file=join(dir,`${h.id}.mp3`),have=join(DIR,vkey,`${h.id}.mp3`),hash=textHash(h);
        if(old?.files[h.id]?.hash===hash&&existsSync(have)&&statSync(have).size>1000){skipped++;continue;}
        const parts=pieces(spoken(h));
        if(dry){console.log(`would record ${vkey} ${h.id} (${parts.length} piece${parts.length>1?"s":""})`);made++;continue;}
        if(Date.now()-began>STOP_AFTER)throw new Fatal("Stopped to save the work before GitHub's time limit. Run it again to carry on.");
        try{
          const bufs=[],near=[];let sec=0;
          for(const [i,t] of parts.entries()){
            const got=await take(h,t,voice);
            if(i)bufs.push(Buffer.alloc(RATE*2*(/[.؟!]$/.test(parts[i-1])?0.45:0.2)));
            bufs.push(got.pcm);near.push(...got.near);sec+=got.sec;
          }
          mkdirSync(dir,{recursive:true});saveMp3(Buffer.concat(bufs),file);
          if(!v){v={key:vkey,name:`${voice[0].toUpperCase()}${voice.slice(1)} (${PROVIDER==="openai"?"OpenAI":"Gemini"})`,model:p.model,files:{}};fresh.voices.push(v);}
          v.files[h.id]={hash,sec:+sec.toFixed(1),checked:true};
          writeFileSync(join(NEW,"manifest.json"),JSON.stringify(fresh,null,1)+"\n"); // after every file, so a stopped run loses nothing
          made++;seconds+=sec;console.log(`${vkey} ${h.id}: ${sec.toFixed(1)} s, words match`);
          if(near.length)listen.push(`${vkey} ${h.ref}: ${near.join("; ")}`);
        }catch(e){
          if(e instanceof Fatal)throw e;
          failed.push(`${vkey} ${h.ref}: ${e.message}`);console.log(`${vkey} ${h.id}: not published, ${e.message}`);
          if(!e.words&&++errors>=5)throw new Fatal("Stopped after 5 errors.");
        }
      }
    }
  }finally{report();}
  if(failed.length)process.exitCode=1;
}
main().catch(e=>{
  const m=e instanceof Fatal?e.message:`Stopped: ${e.name}`;console.log(m);process.exitCode=1;
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,`\n${m}\n`);
});
