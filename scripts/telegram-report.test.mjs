import {summarize,makeReport} from '../src/lib/server/telegram-report.ts';

import assert from 'node:assert/strict';
const start='2026-12-21T00:00:00.000Z', end='2026-12-22T13:00:00.000Z';
const ops=[['buy',1,-90,'2026-12-20'],['buy',2,-200,end],['sell',1,115,end]].map(([action,quantity,cash_delta,created_at])=>({symbol:'SOL',action,quantity,cash_delta,created_at}));
const [row]=summarize(ops,start,{SOL:95},{SOL:110});
assert.equal(row.pnl,40);
assert.equal(summarize(ops,start,{},{SOL:110})[0].pnl,null);
assert.equal(summarize(ops.slice(1),start,{},{SOL:110})[0].pnl,25);
assert.equal(summarize(ops,start,{SOL:95},{})[0].pnl,null);
const bytes=await makeReport('Мария',3250,start,end,Array(6).fill(row));
assert.equal(Buffer.from(bytes).subarray(0,4).toString(),'%PDF');