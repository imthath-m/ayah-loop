// Puts the MP3s that record-hadith.mjs made into the repository, on top of the newest main.
// Run by .github/workflows/record-hadith.yml. Makes no paid calls.
//
// It never merges manifest.json as text. Each try starts from main as it is now, adds the new entries
// by voice and hadith, and pushes. If someone pushed in between, it tries again.
import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {join} from "node:path";

const NEW=process.env.NEW_DIR||"new-recordings",DIR="audio/hadith",MANIFEST=join(DIR,"manifest.json");
const git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}).trim();
const read=f=>existsSync(f)?JSON.parse(readFileSync(f,"utf8")):{voices:[]};

const made=read(join(NEW,"manifest.json"));
const count=made.voices.reduce((n,v)=>n+Object.keys(v.files).length,0);
if(!count){console.log("Nothing new to save.");process.exit(0);}

for(let tries=1;;tries++){
  git("fetch","-q","--depth=1","origin","main");
  git("reset","-q","--hard","FETCH_HEAD");
  const man=read(MANIFEST);
  for(const v of made.voices){
    let to=man.voices.find(x=>x.key===v.key);
    if(!to){to={...v,files:{}};man.voices.push(to);}
    mkdirSync(join(DIR,v.key),{recursive:true});
    for(const [id,f] of Object.entries(v.files)){copyFileSync(join(NEW,v.key,`${id}.mp3`),join(DIR,v.key,`${id}.mp3`));to.files[id]=f;}
  }
  writeFileSync(MANIFEST,JSON.stringify(man,null,1)+"\n");
  git("add",DIR);
  if(!git("diff","--cached","--name-only")){console.log("These recordings are already saved.");break;}
  git("commit","-qm","Add AI-generated hadith recordings");
  try{git("push","-q","origin","HEAD:main");console.log(`Saved ${count} recordings.`);break;}
  catch(e){
    if(tries>=5){console.log("::error::Could not save to main. The recordings are safe under Artifacts on this run's page.");process.exit(1);}
    await new Promise(r=>setTimeout(r,2000*tries));
  }
}
