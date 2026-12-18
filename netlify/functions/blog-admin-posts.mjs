import{connectLambda}from"@netlify/blobs";import{requireEditor}from"./_blog-auth.mjs";import{json,listPosts,normalizePost,parseEasternPublishDate,postStore,text}from"./_blog-data.mjs";
export async function handler(e){connectLambda(e);const a=await requireEditor(e);if(a.response)return a.response;const s=postStore();if(e.httpMethod==="GET"){const posts=await listPosts(),now=new Date();for(const p of posts){let changed=false;if((p.status==="draft"||p.status==="scheduled")&&new Date(p.date)>now&&/T00:00:00(?:\.000)?Z$/.test(p.date)){p.date=parseEasternPublishDate(p.date.slice(0,10)+"T07:00:00");changed=true}if(p.status==="draft"&&new Date(p.date)>now){p.status="scheduled";changed=true}if(changed){p.updatedAt=new Date().toISOString();await s.setJSON(p.id,p)}}return json(200,posts)}if(e.httpMethod==="DELETE"){const id=e.queryStringParameters?.id;if(!id)return text(400,"Post ID is required.");await s.delete(id);return json(200,{deleted:id})}if(!["POST","PUT"].includes(e.httpMethod))return text(405,"Method not allowed");try{const i=JSON.parse(e.body||"{}");if(e.httpMethod==="POST"&&Object.hasOwn(i,"bulk"))return await bulkSchedule(i);const old=i.id?await s.get(i.id,{type:"json"}):null;if(e.httpMethod==="PUT"&&!old)return text(404,"Post not found.");const p=normalizePost(i,old||{});if((await listPosts()).some(x=>x.slug===p.slug&&x.id!==p.id))return text(409,"That URL name is already in use.");await s.setJSON(p.id,p);return json(e.httpMethod==="POST"?201:200,p)}catch(x){return text(400,x.message||"Invalid post.")}}

import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";

const samePost = (a,b) => ["title","slug","description","author","date","status","featuredImage","imageAlt","body"].every(k => (a[k] ?? "") === (b[k] ?? ""));
const dayET = d => new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(d));

async function bulkSchedule(input) {
  if (!Array.isArray(input.bulk) || input.bulk.length < 1 || input.bulk.length > 100)
    return text(400,"Import requires 1–100 posts.");
  if (typeof input.preview !== "boolean") return text(400,"Preview or schedule mode is required.");
  const candidates = [];
  const slugs = new Set(), dates = new Set(), titles = new Set();
  for (const item of input.bulk) {
    if (!item || typeof item !== "object" || item.status !== "scheduled" ||
      typeof item.date !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(item.date) ||
      !["title","slug","description","body","author"].every(k => typeof item[k] === "string" && item[k].trim()))
      return text(400,"Each post needs a title, URL name, summary, author, article, future Eastern date/time and scheduled status.");
    const [ymd,hm] = item.date.split("T");
    const dt = new Date(item.date + "Z");
    if (!Number.isFinite(dt.getTime()) || dt.toISOString().slice(0,19) !== item.date)
      return text(400,"Invalid date: " + item.date);
    const normalized = normalizePost({title:item.title,slug:item.slug,description:item.description,body:item.body,author:item.author,date:item.date,status:"scheduled",featuredImage:item.featuredImage,imageAlt:item.imageAlt});
    if (new Date(normalized.date) <= new Date()) return text(400,"Import date must be in the future: " + normalized.title);
    if (slugs.has(normalized.slug) || dates.has(dayET(normalized.date)) || titles.has(normalized.title.toLowerCase()))
      return text(409,"Duplicate URL, title or publication day within file: " + normalized.title);
    slugs.add(normalized.slug); dates.add(dayET(normalized.date)); titles.add(normalized.title.toLowerCase());
    normalized.id = "bulk-" + createHash("sha256").update(normalized.slug).digest("hex");
    candidates.push(normalized);
  }
  const strong = getStore({name:"firebird-blog-posts",consistency:"strong"});
  const keys = await strong.list();
  const existing = [];
  for (let i=0;i<keys.blobs.length;i+=12) {
    const chunk = await Promise.all(keys.blobs.slice(i,i+12).map(b => strong.get(b.key,{type:"json"})));
    existing.push(...chunk.filter(Boolean));
  }
  const plan=[];
  for (const p of candidates) {
    const old=existing.find(x=>x.slug===p.slug);
    if(old) {
      if (!samePost(old,p)) return text(409,"An existing URL contains different content: " + p.slug);
      plan.push({p,action:"Already present"});continue;
    }
    if (existing.some(x=>x.title.toLowerCase()===p.title.toLowerCase() || dayET(x.date)===dayET(p.date)))
      return text(409,"An existing post has the same title or publication day: " + p.title);
    plan.push({p,action:"Schedule"});
  }
  const pending=plan.filter(x=>x.action==="Schedule");
  if(input.preview) return json(200,{create:pending.length,skip:plan.length-pending.length,
    posts:plan.map(({p,action})=>({title:p.title,date:p.date,action}))});
  let created=0, skipped=plan.length-pending.length;
  // Deterministic keys and atomic creation protect retries from overwriting prior posts.
  for (let i=0;i<pending.length;i+=6) {
    const results=await Promise.all(pending.slice(i,i+6).map(async ({p})=>{
      const result=await strong.setJSON(p.id,p,{onlyIfNew:true});
      if(result.modified) return true;
      const prior=await strong.get(p.id,{type:"json"});
      if(prior && samePost(prior,p)) return false;
      throw Error("A conflicting post already exists: " + p.slug);
    }));
    created+=results.filter(Boolean).length; skipped+=results.filter(x=>!x).length;
  }
  return json(200,{created,skipped});
}
