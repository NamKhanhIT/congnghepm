export const VN_TIME_ZONE='Asia/Ho_Chi_Minh';
export function toLocalISO(day,time='00:00') {
  const d=/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(day).trim());
  const t=/^(\d{1,2}):(\d{2})$/.exec(String(time).trim());
  if(!d||!t)return null;
  const [,dd,mm,yy]=d.map(Number),h=+t[1],m=+t[2];
  const check=new Date(Date.UTC(yy,mm-1,dd));
  if(yy<1900||yy>9999||check.getUTCFullYear()!==yy||check.getUTCMonth()!==mm-1||check.getUTCDate()!==dd||h>23||m>59)return null;
  return `${yy}-${String(mm).padStart(2,'0')}-${String(dd).padStart(2,'0')}T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}
function localParts(value) {
  if(value==null||value==='')return null;
  const text=String(value);
  if(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$/.test(text))return {day:text.slice(0,10),time:text.slice(11,16)||'00:00'};
  const date=value instanceof Date?value:new Date(text);
  if(!Number.isFinite(date.getTime()))return null;
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:VN_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
  return {day:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}
export function formatVnDate(value){const p=localParts(value);return p?`${p.day.slice(8,10)}-${p.day.slice(5,7)}-${p.day.slice(0,4)}`:'';}
export function formatVnTime(value){return localParts(value)?.time||'';}

export function toVnLocalISO(value){const p=localParts(value);return p?`${p.day}T${p.time}`:'';}

export function fromVnLocalISO(text){
  const p=localParts(text);
  if(!p)return null;
  // Giờ nhập là giờ Việt Nam nên gắn +07:00 (trước đây gắn Z làm hạn chót lệch 7 tiếng mỗi lần lưu)
  const millis=Date.parse(`${p.day}T${p.time}:00+07:00`);
  return Number.isFinite(millis)?new Date(millis).toISOString():null;
}
export function vnWallMillis(value){const p=localParts(value);return p?Date.parse(p.day+'T'+p.time+':00Z'):NaN;}
