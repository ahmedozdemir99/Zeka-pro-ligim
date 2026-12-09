import type { AppState } from '../types';
export const LEAGUE_BACKUP_MAX = 8 * 1024 * 1024;
const invalid = () => new Error('Bu dosya geçerli bir Zekâ Pro Ligi yedeği değil. Mevcut kayıtlar değiştirilmedi.');
const object = (v:unknown): v is Record<string,unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const label = (v:unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const nonnegative = (v:unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const texts = (v:unknown) => Array.isArray(v) && v.every(x => typeof x === 'string');
const fields = (v:Record<string,unknown>, names:string[]) => names.every(x => typeof v[x] === 'string');
const team = (v:unknown) => object(v) && label(v.name) && texts(v.members) && (v.id === undefined || label(v.id));
const ranking = (v:unknown) => object(v) &&
  ['played','wins','draws','losses','correct','points'].every(key => nonnegative(v[key]));
const validClass = (v:Record<string,unknown>) => label(v.name) && fields(v,['grade','branch']) && texts(v.students)
  && (v.ranking === undefined || object(v.ranking) && Object.values(v.ranking).every(ranking));
const validFixture = (v:Record<string,unknown>) => fields(v,['classId','p1','p2']) &&
  (v.status === 'Bekliyor' || v.status === 'Tamamlandı') && (v.result === null || typeof v.result === 'string') &&
  (v.mode === undefined || v.mode === 'duel' || v.mode === 'team') &&
  (v.teamIds === undefined || Array.isArray(v.teamIds) && v.teamIds.length === 2 && texts(v.teamIds));
const validMatch = (v:Record<string,unknown>) => fields(v,['date','classId','className','p1','p2','winner']) &&
  nonnegative(v.correct1) && nonnegative(v.correct2) && texts(v.answers1) && texts(v.answers2) &&
  (v.team1 === undefined || team(v.team1)) && (v.team2 === undefined || team(v.team2));
function validRows(v:unknown, row:(r:Record<string,unknown>) => boolean) {
  if (!Array.isArray(v)) return false;
  const ids = new Set<string>();
  return v.every(x => {
    if (!object(x) || !label(x.id) || ids.has(x.id) || !row(x)) return false;
    ids.add(x.id);
    return true;
  });
}

export function readLeagueBackup(raw: string): AppState {
  if (new TextEncoder().encode(raw).length > LEAGUE_BACKUP_MAX) throw new Error('Yedek dosyası 8 MB sınırını aşıyor.');
  let v: unknown;
  try { v = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { throw invalid(); }
  if (!object(v)) throw invalid();
  // Older app versions did not yet include teams or game statistics.
  const teams = v.teams === undefined ? [] : v.teams;
  const games = v.games === undefined ? {sudoku:[], kendoku:[], apartman:[], resfebe:[]} : v.games;
  if (!['score','solved','streak'].every(key => nonnegative(v[key])) || typeof v.soundEnabled !== 'boolean' ||
      !validRows(v.classes,validClass) || !validRows(v.fixtures,validFixture) ||
      !validRows(teams,x => team(x) && label(x.classId)) || !validRows(v.matches,validMatch) ||
      !validRows(v.history,validMatch) || !object(games) ||
      !['sudoku','kendoku','apartman','resfebe'].every(x => texts(games[x]))) throw invalid();
  return {
    score:v.score, solved:v.solved, streak:v.streak, soundEnabled:v.soundEnabled,
    classes:v.classes, fixtures:v.fixtures, teams, matches:v.matches, history:v.history, games,
  } as AppState;
}

export function persistLeagueRestore(storage: Pick<Storage,'setItem'>, key:string, state:AppState, apply:(value:AppState)=>void) {
  // A storage exception must not change the view or announce successful restore.
  storage.setItem(key,JSON.stringify(state));
  apply(state);
}
