import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";

export type Operation = { symbol:string; action:string; quantity:number; cash_delta:number; created_at:string };
type Prices = Record<string,number>;
export function summarize(ops:Operation[], start:string, opening:Prices, current:Prices) {
  return [...new Set(ops.map(t=>t.symbol))].sort().map(symbol=>{
    let initial=0, bought=0, sold=0, spent=0, proceeds=0, earned=0;
    for(const t of ops) {
      if(t.symbol!==symbol) continue;
      const n=Number(t.quantity);
      if(Date.parse(t.created_at)<Date.parse(start)) initial+=t.action==="sell"?-n:n;
      else if(t.action==="buy"){bought+=n; spent-=Number(t.cash_delta);}
      else if(t.action==="sell"){sold+=n; proceeds+=Number(t.cash_delta);}
      else earned+=n;
    }
    const clean=(x:number)=>Math.abs(x)<1e-12?0:x;
    initial=clean(initial);
    const qty=clean(initial+bought+earned-sold);
    const now=current[symbol], base=opening[symbol];
    const pnl=(initial&&!base)||(qty&&!now)?null:proceeds-spent+(qty?qty*now:0)-(initial?initial*base:0);
    return {symbol,initial,bought,sold,spent,earned,qty,now,base,pnl};
  }).filter(r=>r.initial||r.bought||r.sold||r.earned);
}
const fmt=(x:number,d=2)=>x.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:d});
const price=(x:number)=>x?"$"+fmt(x,6):"—";
export async function makeReport(name:string,balance:number,start:string,end:string,rows:ReturnType<typeof summarize>) {
  const doc=await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font=await doc.embedFont(await readFile(path.join(process.cwd(),"node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf")),{subset:true});
  const ink=rgb(.07,.15,.25), muted=rgb(.29,.38,.48),green=rgb(.01,.43,.35),red=rgb(.76,.19,.2),white=rgb(1,1,1);
  const total=rows.every(r=>r.pnl!==null)?rows.reduce((s,r)=>s+(r.pnl??0),0):null;
  const pages=Math.max(1,Math.ceil(rows.length/5));
  const date=(s:string)=>s.slice(0,10).split("-").reverse().join(".");
  for(let i=0;i<pages;i++){
    const p=doc.addPage([595,842]);
    function label(text:string,x:number,y:number,size=10,color=ink,w=520){
      p.drawText(text,{x,y,font,size:Math.min(size,size*w/Math.max(1,font.widthOfTextAtSize(text,size))),color});
    }
    p.drawRectangle({x:0,y:706,width:595,height:136,color:ink});
    label("MarketLab    /    Спотовый портфель",32,805,16,white);
    label(name,32,767,22,white,280);
    label(date(start)+" — "+date(end)+"   "+end.slice(11,16)+" UTC",326,769,12,white,238);
    label("Баланс: $"+fmt(balance),32,727,12,white,245);
    label("PnL за период: "+(total===null?"нет данных":"$"+fmt(total)),326,727,13,white,240);
    if(!rows.length) label("За этот период нет покупок и открытых позиций.",32,650,14);
    rows.slice(i*5,i*5+5).forEach((r,j)=>{
      const y=665-j*106;
      p.drawRectangle({x:30,y:y-73,width:535,height:96,color:rgb(.95,.97,.98)});
      label(r.symbol,42,y,14);
      label("PnL   "+(r.pnl===null?"нет данных":"$"+fmt(r.pnl)),380,y,12,r.pnl===null?muted:r.pnl<0?red:green,170);
      label("Куплено: "+fmt(r.bought,12)+"   на $"+fmt(r.spent)+"     •     Продано: "+fmt(r.sold,12)+"     •     Earn: "+fmt(r.earned,12),42,y-20,10,ink,508);
      label("Цена в начале: "+price(r.base)+"     →     Сейчас: "+price(r.now)+"     "+(r.base&&r.now?"("+fmt((r.now/r.base-1)*100)+"%)":""),42,y-40,10,ink,508);
      label("Остаток: "+fmt(r.qty,12)+"     •     Средняя цена покупки: "+price(r.bought?r.spent/r.bought:0)+(r.bought&&r.now?"   ("+fmt((r.now*r.bought/r.spent-1)*100)+"%)":""),42,y-60,10,muted,508);
    });
    label("PnL = стоимость в конце − стоимость в начале + продажи − покупки (USD).",32,110,10);
    label("Включены начисления Earn. Переводы в стейкинг не меняют количество активов.",32,91,10,muted);
    label("Начало — 00:00 UTC. Прочерк означает, что цена недоступна или покупок не было.",32,72,10,muted);
    label("MarketLab   /   Учебный счёт",32,30,9,green);
    label((i+1)+" / "+pages,520,30,9,muted);
  }
  return doc.save();
}
