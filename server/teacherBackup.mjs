import { normalizeTeacherSnapshot, TEACHER_BACKUP_MAX } from '../src/utils/teacherBackupShape.ts';

const PREFIX='/api/teacher-backup';
const reply=(data,status=200)=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
}});
const deny=()=>reply({error:'NOT_AVAILABLE'},404);
const emailText=v=>typeof v==='string'?v.trim().toLowerCase():'';
export async function verifiedTeacher(context,env) {
  if(env.TEACHER_BACKUP_ENABLED!=='true'||typeof env.TEACHER_BACKUP_EMAILS!=='string')return undefined;
  const allowed=new Set(env.TEACHER_BACKUP_EMAILS.split(',').map(emailText).filter(Boolean));
  if(!allowed.size||typeof context?.access?.getIdentity!=='function')return undefined;
  try{
    const email=emailText((await context.access.getIdentity())?.email);
    if(!email||!allowed.has(email))return undefined;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('league-teacher:'+email));
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  }catch{return undefined;}
}
async function readBody(request) {
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))throw Error('INVALID');
  const reader=request.body?.getReader();
  if(!reader)throw Error('INVALID');
  let bytes=0, raw='';
  const text=new TextDecoder('utf-8',{fatal:true});
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>TEACHER_BACKUP_MAX)throw Error('LARGE');
      raw+=text.decode(value,{stream:true});
    }
    return JSON.parse(raw+text.decode());
  }catch(e){await reader.cancel().catch(()=>{});throw e;}
  finally{reader.releaseLock();}
}
const revisionOk=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
export async function handleTeacherBackup(request,env,context) {
  const key=await verifiedTeacher(context,env);
  if(!key)return deny();
  if(!env.DB)return reply({error:'UNAVAILABLE'},503);
  const url=new URL(request.url);
  try{
    if(request.method==='GET'&&url.pathname===PREFIX+'/status'){
      const row=await env.DB.prepare('SELECT revision, updated_at FROM teacher_league_backups WHERE owner_key = ?').bind(key).first();
      return reply({accountKey:key,revision:row?.revision??null,updatedAt:row?.updated_at??null});
    }
    if(request.method!=='POST'||![PREFIX+'/save',PREFIX+'/restore'].includes(url.pathname))return deny();
    if(request.headers.get('Origin')!==url.origin||request.headers.get('X-Teacher-Backup-Account')!==key)return reply({error:'ACCOUNT_OR_ORIGIN_CHANGED'},403);
    let body;
    try{body=await readBody(request);}catch(e){return reply({error:'INVALID_DATA'},e.message==='LARGE'?413:400);}
    const revision=body?.revision;
    if(url.pathname===PREFIX+'/restore'){
      if(!revisionOk(revision))return reply({error:'INVALID_DATA'},400);
      const row=await env.DB.prepare('SELECT snapshot FROM teacher_league_backups WHERE owner_key = ? AND revision = ?').bind(key,revision).first();
      return row?reply({snapshot:JSON.parse(row.snapshot)}):reply({error:'REVISION_CHANGED'},409);
    }
    if(revision!==null&&!revisionOk(revision))return reply({error:'INVALID_DATA'},400);
    let snapshot;
    try{snapshot=JSON.stringify(normalizeTeacherSnapshot(body?.snapshot));}
    catch{return reply({error:'INVALID_DATA'},400);}
    const next=crypto.randomUUID(),updatedAt=new Date().toISOString();
    const saved=revision===null?
      await env.DB.prepare('INSERT OR IGNORE INTO teacher_league_backups (owner_key, revision, updated_at, snapshot) VALUES (?, ?, ?, ?)').bind(key,next,updatedAt,snapshot).run():
      await env.DB.prepare('UPDATE teacher_league_backups SET revision = ?, updated_at = ?, snapshot = ? WHERE owner_key = ? AND revision = ?').bind(next,updatedAt,snapshot,key,revision).run();
    return saved.meta.changes===1?reply({accountKey:key,revision:next,updatedAt}):reply({error:'REVISION_CHANGED'},409);
  }catch{return reply({error:'UNAVAILABLE'},503);}
}
