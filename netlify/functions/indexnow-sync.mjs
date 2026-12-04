import { getStore } from "@netlify/blobs";
async function listPosts(){
 const store=getStore("firebird-blog-posts");
 const {blobs=[]}=await store.list();
 const posts=[];
 for(const blob of blobs){const post=await store.get(blob.key,{type:"json"});if(post)posts.push(post);}
 return posts;
}
const host="firebirddpc.com",key="ada6e6af36774db881dddfec78339bc6";
const base="https://"+host;
export const config={schedule:"*/15 * * * *"};
export default async function(){
 const store=getStore("indexnow-state");
 const previous=await store.get("urls",{type:"json"})||{};
 const now=new Date();
 const posts=(await listPosts()).filter(p=>["published","scheduled"].includes(p.status)&&new Date(p.date)<=now);
 const current=Object.fromEntries(posts.map(p=>[base+"/blog/"+encodeURIComponent(p.slug)+"/",p.updatedAt||p.date]));
 const staticPaths=["/","/contact","/services","/about","/membership","/employers","/osteopathic-manipulation-worthington-ohio","/privacy-notice.html","/privacy-notice","/direct-primary-care-worthington-ohio",...["lewis-center","clintonville","north-columbus","powell","columbus"].map(s=>"/direct-primary-care-"+s+"-ohio")];
 const deployId=process.env.DEPLOY_ID||process.env.COMMIT_REF;
 if(deployId){for(const path of staticPaths)current[base+path]=deployId;}else{for(const [url,version] of Object.entries(previous)){if(!url.startsWith(base+"/blog/"))current[url]=version;}for(const path of staticPaths)if(!(base+path in current))current[base+path]="initial";}
 const changed=[...new Set([...Object.keys(current).filter(u=>current[u]!==previous[u]),...Object.keys(previous).filter(u=>!(u in current))])];
 if(!changed.length){console.log("IndexNow: no changes");return new Response("No changes");}
 for(let i=0;i<changed.length;i+=1000){
 const res=await fetch("https://api.indexnow.org/indexnow",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({host,key,keyLocation:base+"/"+key+".txt",urlList:changed.slice(i,i+1000)}),signal:AbortSignal.timeout(10000)});
 if(![200,202].includes(res.status))throw new Error("IndexNow status "+res.status);
 }
 await store.setJSON("urls",current);
 console.log("IndexNow accepted "+changed.length+" URLs");
 return new Response("IndexNow submitted "+changed.length+" URLs");
}
