// Records the hadith in index.html as MP3s with an AI voice, for the app to play.
// Run by .github/workflows/record-hadith.yml, which is started by hand.
//
// Env: PROVIDER (openai|gemini), VOICES (comma-separated, blank for the defaults),
//      SCOPE (samples|all), API_KEY. Needs ffmpeg. No npm packages.
// DRY_RUN=1 lists what would be recorded and makes no calls.
//
// Never prints the key or the provider's error text, which can echo part of a key.
import {readFileSync,writeFileSync,mkdirSync,existsSync,statSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";

const DIR="audio/hadith",MANIFEST=join(DIR,"manifest.json"),RATE=24000;
const SAMPLES=["S12","N7","N1"]; // 6, 30 and 87 words
const STYLE="Clear, calm and formal Modern Standard Arabic (fusha), like a careful teacher reading hadith aloud. Steady, unhurried pace. Pronounce every vowel mark exactly as written.";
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
// Long hadith go out in pieces, cut at a sentence end where there is one, to stay inside the models' limits.
function pieces(t,max=800){
  const out=[];
  while(t.length>max){
    const head=t.slice(0,max);
    let cut=-1;
    for(const re of [/[.؟!](?=\s)/g,/[؛،:](?=\s)/g,/\s/g]){for(const m of head.matchAll(re))if(m.index>max*0.4)cut=m.index+1;if(cut>0)break;}
    if(cut<0)cut=max;
    out.push(t.slice(0,cut).trim());t=t.slice(cut).trim();
  }
  if(t)out.push(t);
  return out;
}

async function post(url,headers,body){
  for(let tries=1;;tries++){
    let r;
    try{r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(180000)});}
    catch(e){if(tries<3){await sleep(3000*tries);continue;}throw new Error("no answer from the provider");}
    if(r.ok)return r;
    let code="";try{const j=await r.json();code=String(j.error?.code||j.error?.status||"");}catch(e){}
    code=/^[A-Za-z0-9_]{1,40}$/.test(code)?code:"";
    const why=`HTTP ${r.status}${code?" "+code:""}`;
    if([400,401,403,404].includes(r.status)||code==="insufficient_quota")throw new Fatal(`${why}. Check that the key is valid, not expired, and has credit and access to this model.`);
    if(tries<4){await sleep(r.status===429?20000*tries:3000*tries);continue;}
    throw new Error(why);
  }
}
async function openai(text,voice,model,key){
  const r=await post("https://api.openai.com/v1/audio/speech",{Authorization:`Bearer ${key}`},{model,voice,input:text,instructions:STYLE,response_format:"pcm"});
  return Buffer.from(await r.arrayBuffer());
}
async function gemini(text,voice,model,key){
  const r=await post("https://generativelanguage.googleapis.com/v1beta/interactions",{"x-goog-api-key":key},{model,
    input:[{type:"user_input",content:[{type:"text",text,annotations:[{type:"speech_metadata",style:STYLE}]}]}],
    response_format:{type:"audio"},generation_config:{speech_config:[{voice}]}});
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
// Catches cut-off, runaway and silent results. It cannot tell whether the words are right.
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
  if(!key&&!dry)throw new Fatal(`The ${PROVIDER.toUpperCase()}_API_KEY secret is missing from this repository.`);

  const hadith=readHadith().filter(h=>SCOPE==="all"||SAMPLES.includes(h.id));
  const man=existsSync(MANIFEST)?JSON.parse(readFileSync(MANIFEST,"utf8")):{voices:[]};
  let made=0,skipped=0,failed=0,seconds=0;
  for(const voice of voices){
    const vkey=`${PROVIDER}-${voice.toLowerCase()}`,dir=join(DIR,vkey);
    let v=man.voices.find(x=>x.key===vkey);
    for(const h of hadith){
      const file=join(dir,`${h.id}.mp3`),hash=textHash(h);
      if(v?.files[h.id]?.hash===hash&&existsSync(file)&&statSync(file).size>1000){skipped++;continue;}
      const parts=pieces(spoken(h));
      if(dry){console.log(`would record ${vkey} ${h.id} (${parts.length} piece${parts.length>1?"s":""})`);made++;continue;}
      try{
        const bufs=[];let sec=0;
        for(const t of parts){
          let pcm;
          for(let tries=1;;tries++){ // one more go when a result fails the check
            pcm=await p.speak(t,voice,p.model,key);
            try{sec+=check(pcm,t);break;}catch(e){if(tries>=2)throw e;}
          }
          if(bufs.length)bufs.push(Buffer.alloc(RATE*2*0.4));
          bufs.push(pcm);
        }
        mkdirSync(dir,{recursive:true});saveMp3(Buffer.concat(bufs),file);
        if(!v){v={key:vkey,name:`${voice[0].toUpperCase()}${voice.slice(1)} (${PROVIDER==="openai"?"OpenAI":"Gemini"})`,model:p.model,files:{}};man.voices.push(v);}
        v.files[h.id]={hash,sec:+sec.toFixed(1)};
        writeFileSync(MANIFEST,JSON.stringify(man,null,1)+"\n"); // after every file, so a stopped run loses nothing
        made++;seconds+=sec;console.log(`${vkey} ${h.id}: ${sec.toFixed(1)} s`);
      }catch(e){
        if(e instanceof Fatal)throw e;
        failed++;console.log(`${vkey} ${h.id}: skipped, ${e.message}`);
        if(failed>=5)throw new Fatal("Stopped after 5 failures.");
      }
    }
  }
  console.log(`${dry?"Would record":"Recorded"} ${made}, already there ${skipped}, failed ${failed}, ${(seconds/60).toFixed(1)} minutes of audio.`);
  if(failed)process.exitCode=1;
}
main().catch(e=>{console.log(e instanceof Fatal?e.message:`Stopped: ${e.name}`);process.exitCode=1;});
