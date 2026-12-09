import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../types';
import { normalizeTeacherSnapshot, TEACHER_BACKUP_MAX } from '../utils/teacherBackupShape';

type Status={accountKey:string;revision:string|null;updatedAt:string|null};
function statusFrom(x:unknown):Status {
  if(!x||typeof x!=='object'||!('accountKey' in x)||typeof x.accountKey!=='string'||!/^[a-f0-9]{64}$/.test(x.accountKey)||
    !('revision' in x)||!(x.revision===null||typeof x.revision==='string'&&/^[a-f0-9-]{36}$/.test(x.revision))||
    !('updatedAt' in x)||!(x.updatedAt===null||typeof x.updatedAt==='string'&&Number.isFinite(Date.parse(x.updatedAt))))throw Error('Bu oturumda bulut yedeği kullanılamıyor.');
  return {accountKey:x.accountKey,revision:x.revision,updatedAt:x.updatedAt};
}

async function request(path:string, input:RequestInit={}) {
  const response=await fetch('/api/teacher-backup/'+path,{...input,credentials:'same-origin',cache:'no-store'});
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Bu yayında özel bulut yedeği bağlı değil.');
  if(!response.ok){
    if(response.status===409)throw Error('Bulut yedeği başka bir sekmede değişmiş. Önce durumu yenile.');
    if(response.status===403||response.status===404)throw Error('Öğretmen oturumu değişti veya sona erdi.');
    if(response.status===413)throw Error('Yedek 128 KiB sınırını aşıyor.');
    throw Error('Bulut işlemi tamamlanamadı.');
  }
  return response.json() as Promise<unknown>;
}

export function TeacherCloudBackup({state,apply}:{state:AppState;apply:(state:AppState)=>void}) {
  const [status,setStatus]=useState<Status>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const saving=useRef(false);
  const latest=useRef(state);
  useEffect(()=>{latest.current=state;},[state]);
  useEffect(()=>{
    const controller=new AbortController();
    void request('status',{signal:controller.signal}).then(statusFrom).then(s=>{
      if(!controller.signal.aborted)setStatus(s);
    }).catch(()=>{}); // Public Pages and student sessions must not show controls.
    return ()=>controller.abort();
  },[]);
  if(!status)return null;
  function run(action:()=>Promise<void>){
    if(saving.current)return;
    saving.current=true;setBusy(true);setMessage('');setError('');
    void action().catch(e=>setError(e instanceof Error?e.message:'Yedek işlemi tamamlanamadı.'))
      .finally(()=>{saving.current=false;setBusy(false);});
  }
  async function send(path:string,body:unknown){
    const raw=JSON.stringify(body);
    if(new TextEncoder().encode(raw).length>TEACHER_BACKUP_MAX)throw Error('Yedek 128 KiB sınırını aşıyor. Cihaz yedeğini indir.');
    return request(path,{method:'POST',headers:{'Content-Type':'application/json','X-Teacher-Backup-Account':status!.accountKey},body:raw});
  }
  return <section aria-label="Özel öğretmen bulut yedeği" className="space-y-3 rounded-xl border border-current/20 p-4">
    <h3 className="text-sm font-bold">Özel öğretmen bulut yedeği</h3>
    <p className="text-xs">Sınıflar, takımlar ve fikstür sonuçları bu öğretmen hesabına özel saklanır. Kişisel oyun geçmişi bu yedeğe dahil değildir.</p>
    {status.updatedAt&&<p className="text-xs">Son yedek: {new Date(status.updatedAt).toLocaleString('tr-TR')}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="min-h-11 rounded-lg border px-3" disabled={busy} onClick={()=>{
        if(!window.confirm('Sınıflar, takımlar ve fikstürler bu hesaba yedeklensin mi? Yeni yedek başarılı olunca öncekinin yerini alır.'))return;
        run(async()=>{setStatus(statusFrom(await send('save',{revision:status.revision,snapshot:normalizeTeacherSnapshot(latest.current)})));setMessage('Öğretmen yedeği buluta kaydedildi.');});
      }}>Buluta yedekle</button>
      <button type="button" className="min-h-11 rounded-lg border px-3" disabled={busy||!status.revision} onClick={()=>run(async()=>{
        const original=latest.current;
        const packet=await send('restore',{revision:status.revision});
        const backup=normalizeTeacherSnapshot(packet&&typeof packet==='object'&&'snapshot'in packet?packet.snapshot:null);
        if(latest.current!==original)throw Error('Cihazdaki kayıtlar değişti. Geri yüklemeyi yeniden başlat.');
        if(!window.confirm(`Yedekte ${backup.classes.length} sınıf, ${backup.teams.length} takım ve ${backup.fixtures.length} fikstür var. Bu üç bölüm cihazda yedekle değiştirilecek. Devam edilsin mi?`))return;
        try{apply({...latest.current,...backup});}catch{throw Error('Yedek cihaza kaydedilemedi. Mevcut kayıtlar değiştirilmedi.');}
        setMessage('Sınıflar, takımlar ve fikstürler geri yüklendi.');
      })}>Buluttan geri yükle</button>
      <button type="button" className="min-h-11 rounded-lg border px-3" disabled={busy}
        onClick={()=>run(async()=>setStatus(statusFrom(await request('status'))))}>Durumu yenile</button>
    </div>
    {busy&&<p role="status">İşleniyor…</p>}
    {message&&<p role="status">{message}</p>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
