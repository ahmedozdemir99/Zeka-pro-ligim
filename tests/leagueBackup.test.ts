import assert from 'node:assert/strict';
import test from 'node:test';
import {persistLeagueRestore,readLeagueBackup} from '../src/utils/leagueBackup';
const basic = {score:10,solved:1,streak:1,soundEnabled:false,classes:[],fixtures:[],matches:[],history:[]};
test('legacy archive still restores; unrelated or malformed JSON is rejected', () => {
  const valid = readLeagueBackup(JSON.stringify(basic));
  assert.equal(valid.score,10);
  assert.deepEqual(valid.teams,[]);
  assert.deepEqual(valid.games.sudoku,[]);
  for (const v of [{classes:[]},{...basic,matches:null},{...basic,history:[null]},{...basic,classes:[{id:'class',name:'A',grade:'8',branch:'A',students:[null]}]}]) {
    assert.throws(() => readLeagueBackup(JSON.stringify(v)),/Mevcut kayıtlar değiştirilmedi/);
  }
});
test('storage failure does not apply the backup', () => {
  const state = readLeagueBackup(JSON.stringify(basic));
  let applied = false;
  assert.throws(() => persistLeagueRestore({setItem(){throw Error('quota');}},'league',state,() => { applied = true; }),/quota/);
  assert.equal(applied,false);
  persistLeagueRestore({setItem(k,v){assert.equal(k,'league');assert.equal(readLeagueBackup(v).score,10);}},'league',state,() => { applied = true; });
  assert.equal(applied,true);
});
