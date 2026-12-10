import test from 'node:test';
import assert from 'node:assert/strict';
import {providerAchievements} from '../services/marketplace/providerAchievements.js';
const base={answered:0,observed:0,timeSamples:0,averageMinutes:null,selected:0,completed:0};
const get=(overrides={})=>Object.fromEntries(providerAchievements({...base,...overrides}).map(x=>[x.id,x]));
test('new provider has no unearned recognition and missing data is not zero activity',()=>{assert.equal(Object.values(get()).filter(x=>x.earned).length,0);assert.equal(providerAchievements(null),null);});
test('quick responder requires three measured replies and <=30 minutes',()=>{assert.equal(get({timeSamples:2,averageMinutes:5}).quick.earned,false);assert.equal(get({timeSamples:3,averageMinutes:31}).quick.earned,false);assert.equal(get({timeSamples:3,averageMinutes:30}).quick.earned,true);});
test('consistent responder requires five assessed opportunities and at least 80 percent',()=>{assert.equal(get({answered:4,observed:4}).consistent.earned,false);assert.equal(get({answered:3,observed:5}).consistent.earned,false);assert.equal(get({answered:4,observed:5}).consistent.earned,true);});
test('selection cannot substitute for completion and milestones are independent of subscriptions',()=>{const x=get({answered:3,observed:4,selected:5,completed:0,paid:true});assert.equal(x.engaged.earned,true);assert.equal(x.selected.earned,true);assert.equal(x.completed.earned,false);assert.equal(x['five-jobs'].earned,false);assert.equal(get({completed:5})['five-jobs'].earned,true);});
