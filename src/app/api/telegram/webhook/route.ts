import { createHash, randomBytes } from "node:crypto";
import { matchesSecret } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { refreshStorageQuotes } from "@/lib/server/storage";
import { telegramSettingsUrl } from "@/lib/server/telegram-site";
import { storageAssets } from "@/lib/storage";
import { makeReport, summarize, type Operation } from "@/lib/server/telegram-report";

const menu=[["Профиль","Отчёт"],["Уведомления","Активы"],["Отвязать аккаунт"]];
const back=["Меню"];
const periods=[["Сегодня","7 дней"],["30 дней","90 дней"],["За всё время","Своя дата"],back];
const options={weekly:"Еженедельная сводка",alerts:"Изменения цен",tournaments:"Анонсы турниров"};
const symbols:string[]=storageAssets.map(a=>a.symbol);
const day=86400000;

export async function POST(request:Request){
  if(!matchesSecret(request.headers.get("x-telegram-bot-api-secret-token"),process.env.TELEGRAM_WEBHOOK_SECRET))
    return new Response(null,{status:403});
  const {message:m}=await request.json();
  if(m?.chat?.type!=="private"||m.from?.id!==m.chat.id||!Number.isSafeInteger(m.chat.id)||
    !Number.isSafeInteger(m.message_id)||typeof m.text!=="string") return new Response(null);
  const chat=m.chat.id, cmd:string=m.text.trim();
  const reply=(text:string,keyboard=menu)=>Response.json({method:"sendMessage",chat_id:chat,text,
    reply_markup:{keyboard,resize_keyboard:true,is_persistent:true}});
  const db=getSupabaseAdmin();
  const limit=async(key:string,n:number,seconds:number)=>{
    const r=await db.rpc("take_request_slot",{p_key:key+":"+chat,p_limit:n,p_seconds:seconds});
    if(r.error) throw r.error;
    return r.data;
  };
  try{
    if(!await limit("tg-menu",60,60)) return new Response(null);
    const link=await db.from("telegram_chats").select("user_id,weekly,alerts,tournaments,tracked,message_id").eq("telegram_id",chat).maybeSingle();
    if(link.error) throw link.error;
    const c=link.data;
    const uid=c?.user_id;
    if(!uid){
      const keys=[["Получить код"],back];
      if(!/^\/(start|link)(\s|$)/.test(cmd)&&cmd!=="Получить код")
        return reply("Сначала привяжите личный аккаунт MarketLab.",keys);
      if(!await limit("telegram-issue",5,600))return reply("Повторите через 10 минут.",keys);
      const settingsUrl=telegramSettingsUrl(process.env.SITE_URL);
      const code=randomBytes(6).toString("hex").toUpperCase();
      const issued=await db.rpc("telegram_issue",{p_chat:chat,p_message:m.message_id,p_hash:createHash("sha256").update(code).digest("hex")});
      if(issued.error)throw issued.error;
      if(!issued.data)return new Response(null);
      return Response.json({method:"sendMessage",chat_id:chat,parse_mode:"HTML",text:
        "Код MarketLab: <code>"+code+"</code>\nДействует 10 минут. Никому его не сообщайте.\nВведите код в "+settingsUrl+" и нажмите «Меню».",
        reply_markup:{keyboard:keys,resize_keyboard:true}});
    }
    const save=async(fields:Record<string,unknown>)=>{
      const r=await db.from("telegram_chats").update({...fields,message_id:m.message_id})
        .eq("telegram_id",chat).eq("user_id",uid).eq("message_id",c.message_id).lt("message_id",m.message_id).select("telegram_id").maybeSingle();
      if(r.error||!r.data)throw Error("stale");
    };
    if(cmd==="Отвязать аккаунт")return reply("Отключить Telegram и сбросить подписки?",[["Да, отвязать"],back]);
    if(cmd==="Да, отвязать"){
      await save({user_id:null,code_hash:null});
      return reply("Аккаунт отвязан.",[["Получить код"]]);
    }
    const mark=(v:boolean)=>v?"✅ ":"➕ ";
    const key=Object.keys(options).find(k=>cmd.replace(/^(✅|➕) /,"")===options[k as keyof typeof options]) as keyof typeof options|undefined;
    if(key||cmd==="Уведомления"){
      if(key){
        c[key]=cmd.startsWith("➕ ");
        await save({[key]:c[key]});
      }
      return reply("✅ Включено   ➕ Выключено\nНажмите на подписку, чтобы изменить её.",[
        ...Object.entries(options).map(([k,v])=>[mark(c[k as keyof typeof options])+v]),["Активы"],back]);
    }
    const asset=cmd.replace(/^(✅|➕) /,"");
    if(cmd==="Активы"||symbols.includes(asset)){
      const tracked=new Set<string>(c.tracked);
      if(symbols.includes(asset)){
        if(cmd.startsWith("✅ "))tracked.delete(asset);else tracked.add(asset);
        await save({tracked:[...tracked]});
      }
      const buttons=symbols.map(s=>mark(tracked.has(s))+s);
      return reply("Дополнительные активы для сводок и уведомлений. Купленные активы учитываются автоматически.",
        [buttons.slice(0,3),buttons.slice(3,6),buttons.slice(6,9),buttons.slice(9),["Уведомления"],back]);
    }
    if(["Отчёт","Отчет","/report","Своя дата"].includes(cmd))
      return reply("Выберите период или отправьте дату начала в формате ДД.ММ.ГГГГ. Отчёт по спотовому портфелю до текущего момента, время UTC.",periods);
    const profile=await db.from("app_users").select("username,balance,created_at").eq("id",uid).single();
    if(profile.error)throw profile.error;
    const {username,balance,created_at}=profile.data;
    const now=new Date(),today=now.toISOString().slice(0,10);
    const date=cmd.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    const days:Record<string,number>={"Сегодня":1,"7 дней":7,"30 дней":30,"90 дней":90};
    let from="";
    if(date)from=date[3]+"-"+date[2]+"-"+date[1];
    else if(cmd==="За всё время")from=created_at.slice(0,10);
    else if(Object.hasOwn(days,cmd))from=new Date(+now-(days[cmd]-1)*day).toISOString().slice(0,10);
    else if(/^\d/.test(cmd))return reply("Введите дату в формате ДД.ММ.ГГГГ.",periods);
    else return reply("MarketLab  ·  "+username+"\nБаланс: $"+Number(balance).toFixed(2)+"\n\nВыберите действие.");
    const start=from+"T00:00:00.000Z";
    if(!Number.isFinite(Date.parse(start))||new Date(start).toISOString()!==start||from>today||from<"1970-01-01")
      return reply("Проверьте дату. Она должна существовать и быть не позже сегодняшней.",periods);
    if(!await limit("tg-report",5,60))return reply("Подождите минуту перед следующим отчётом.",periods);
    await refreshStorageQuotes();
    const ops:Operation[]=[];
    for(let offset=0;;offset+=500){
      const r=await db.from("storage_transactions").select("symbol,quantity,action,cash_delta,created_at")
        .eq("user_id",uid).in("action",["buy","sell","earn"]).lte("created_at",now.toISOString())
        .order("created_at").order("id").range(offset,offset+499);
      if(r.error)throw r.error;
      ops.push(...r.data);
      if(r.data.length<500)break;
    }
    const opening:Record<string,number>={},current:Record<string,number>={};
    const quotes=await db.from("asset_quotes").select("symbol,price_usd,quoted_at");
    if(quotes.error)throw quotes.error;
    for(const q of quotes.data)if(Math.abs(Date.now()-Date.parse(q.quoted_at))<360000)current[q.symbol]=Number(q.price_usd);
    await Promise.all([...new Set(ops.map(t=>t.symbol))].map(async symbol=>{
      const r=await db.from("spot_quote_history").select("price_usd").eq("symbol",symbol).lte("quoted_at",start)
        .gte("quoted_at",new Date(Date.parse(start)-600000).toISOString()).order("quoted_at",{ascending:false}).limit(1).maybeSingle();
      if(r.error)throw r.error;
      if(r.data)opening[symbol]=Number(r.data.price_usd);
    }));
    const rows=summarize(ops,start,opening,current);
    const pdf=await makeReport(username,Number(balance),start,now.toISOString(),rows);
    const live=await db.from("telegram_chats").select("telegram_id").eq("telegram_id",chat).eq("user_id",uid).maybeSingle();
    if(!live.data)return new Response(null);
    const body=new FormData();
    body.set("chat_id",String(chat));
    body.set("document",new Blob([new Uint8Array(pdf)],{type:"application/pdf"}),username.replace(/[^\p{L}\p{N}_.-]/gu,"_")+"_report_"+today+".pdf");
    body.set("reply_markup",JSON.stringify({keyboard:menu,resize_keyboard:true}));
    const sent=await fetch("https://api.telegram.org/bot"+process.env.TELEGRAM_BOT_TOKEN+"/sendDocument",
      {method:"POST",body,signal:AbortSignal.timeout(15000)});
    if(!sent.ok)throw Error("delivery");
    return new Response(null);
  }catch{return reply("Не удалось выполнить действие. Повторите через минуту.");}
}
