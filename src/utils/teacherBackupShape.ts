import { readLeagueBackup } from './leagueBackup';
import type { AppState } from '../types';
export type TeacherSnapshot = Pick<AppState, 'classes'|'teams'|'fixtures'>;
export const TEACHER_BACKUP_MAX = 128 * 1024;

export function normalizeTeacherSnapshot(data: unknown): TeacherSnapshot {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Geçersiz okul yedeği.');
  const {classes,teams,fixtures}=data as Record<string,unknown>;
  if (![classes,teams,fixtures].every(Array.isArray)) throw new Error('Geçersiz okul yedeği.');
  const v=readLeagueBackup(JSON.stringify({score:0,solved:0,streak:0,soundEnabled:true,matches:[],history:[],classes,teams,fixtures}));
  const ids=new Set(v.classes.map(x=>x.id));
  if ([...v.teams,...v.fixtures].some(x=>!ids.has(x.classId))) throw new Error('Sınıf bağlantısı geçersiz.');
  return {
    classes:v.classes.map(({id,name,grade,branch,students,ranking})=>({
      id,name,grade,branch,students,...(ranking&&{ranking:Object.fromEntries(Object.entries(ranking).map(([n,r])=>[
        n,{played:r.played,wins:r.wins,draws:r.draws,losses:r.losses,correct:r.correct,points:r.points},
      ]))}),
    })),
    teams:v.teams.map(({id,classId,name,members})=>({id,classId,name,members})),
    fixtures:v.fixtures.map(({id,classId,p1,p2,status,result,mode,teamIds})=>({
      id,classId,p1,p2,status,result,...(mode&&{mode}),...(teamIds&&{teamIds}),
    })),
  };
}
