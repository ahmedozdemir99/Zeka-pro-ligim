import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleTeacherBackup} from '../server/teacherBackup.mjs';

test('teacher backups are disabled by default, isolated by teacher, and revision safe', async()=>{
  const sql=new DatabaseSync(':memory:');
  try {
    sql.exec(readFileSync(new URL('../drizzle/0002_teacher_league_backups.sql',import.meta.url),'utf8'));
    const db={prepare:s=>({bind:(...args)=>({first:async()=>sql.prepare(s).get(...args),run:async()=>({meta:sql.prepare(s).run(...args)})})})};
    const env={TEACHER_BACKUP_ENABLED:'true',TEACHER_BACKUP_EMAILS:'teacher@example.test,other@example.test',DB:db};
    const ctx=email=>({access:{getIdentity:async()=>({email})}});
    const home='https://league.test', base=home+'/api/teacher-backup/';
    const req=()=>new Request(base+'status',{headers:{'cf-access-authenticated-user-email':'teacher@example.test'}});
    const teacher=ctx('Teacher@EXAMPLE.TEST'), other=ctx('other@example.test');
    const post=(path,key,payload,origin=home)=>new Request(base+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Teacher-Backup-Account':key},body:JSON.stringify(payload)});
    for(const actor of [undefined,ctx('student@example.test'),{access:{getIdentity:async()=>{throw Error('no');}}}]){
      assert.equal((await handleTeacherBackup(req(),env,actor)).status,404);
    }
    assert.equal((await handleTeacherBackup(req(),{...env,TEACHER_BACKUP_ENABLED:'false'},teacher)).status,404);
    assert.equal((await handleTeacherBackup(req(),{...env,DB:undefined},teacher)).status,503);
    const st=await handleTeacherBackup(req(),env,teacher);
    assert.equal(st.headers.get('Cache-Control'),'private, no-store');
    const {accountKey:key}=await st.json(), {accountKey:otherKey}=await (await handleTeacherBackup(req(),env,other)).json();
    assert.notEqual(key,otherKey);
    const snapshot={classes:[{id:'c',name:'8A',grade:'8',branch:'A',students:['Örnek'],extra:'not-saved'}],
      teams:[],fixtures:[{id:'f',classId:'c',p1:'a',p2:'b',status:'Tamamlandı',result:'3:2'}]};
    const body={revision:null,snapshot};
    assert.equal((await handleTeacherBackup(post('save',key,body,'https://other.test'),env,teacher)).status,403);
    assert.equal((await handleTeacherBackup(post('save',key,body),env,other)).status,403);
    assert.equal((await handleTeacherBackup(post('save',key,{...body,junk:'x'.repeat(130*1024)}),env,teacher)).status,413);
    assert.equal((await handleTeacherBackup(post('save',key,{revision:null,snapshot:{...snapshot,classes:[]}}),env,teacher)).status,400);
    const saved=await handleTeacherBackup(post('save',key,body),env,teacher);
    assert.equal(saved.status,200);
    const {revision}=await saved.json();
    assert.equal((await handleTeacherBackup(post('restore',otherKey,{revision}),env,other)).status,409);
    const restored=await (await handleTeacherBackup(post('restore',key,{revision}),env,teacher)).json();
    assert.equal(restored.snapshot.classes[0].extra,undefined);
    assert.equal(restored.snapshot.fixtures[0].result,'3:2');
    assert.equal((await handleTeacherBackup(post('save',key,body),env,teacher)).status,409);
    assert.equal((await handleTeacherBackup(post('save',key,{...body,revision}),env,teacher)).status,200);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM teacher_league_backups').get().n,1);
  }finally{sql.close();}
});
