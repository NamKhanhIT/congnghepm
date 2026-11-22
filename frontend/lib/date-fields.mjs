'use client';
import React,{useRef} from 'react';
import {formatVnDate,toLocalISO} from './vn-datetime.mjs';

// Mở bộ chọn ngày giờ
function openNativePicker(el){
  if(!el) return false;
  try{
    if(typeof el.showPicker==='function'){ el.showPicker(); return true; }
  }catch{
    // Thử cách khác
  }
  try{ el.click(); return true; }catch{
  }
  try{ el.focus(); }catch{
  }
  return false;
}

// Hook mở bộ chọn
function usePickerTrigger(open){
  const last=useRef(0);
  return {
    onPointerDown:event=>{ event.preventDefault(); last.current=Date.now(); open(); },
    onClick:()=>{ if(Date.now()-last.current<700) return; open(); },
  };
}

// Ô nhập ngày
export function DateField({value='',onInput,onChange,disabled,className='input',style,iso=false,...props}) {
  const native=useRef(null);
  const text=/^\d{4}-\d{2}-\d{2}$/.test(String(value))?formatVnDate(value):value;
  const nativeIso=toLocalISO(text)?.slice(0,10)||'';
  const emit=(event)=>{onInput?.(event);onChange?.(event);};
  const fromNative=(raw)=>emit({target:{value:iso?raw:formatVnDate(raw)}});
  return React.createElement('span',{className:'date-field',style},
    React.createElement('input',{...props,type:'text',className,value:text,disabled,placeholder:'DD-MM-YYYY',inputMode:'numeric',maxLength:10,onInput:emit}),
    React.createElement('button',{type:'button',className:'date-trigger',disabled,'aria-label':'Chọn ngày'+(props['aria-label']?' · '+props['aria-label']:''),...usePickerTrigger(()=>openNativePicker(native.current))},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-calendar'}))),
    React.createElement('input',{ref:native,type:'date',className:'native-date',lang:'vi-VN',value:nativeIso,disabled,tabIndex:-1,'aria-label':'Lịch chọn ngày',onChange:event=>fromNative(event.target.value)}));
}

export function TimeField({value='',onInput,onChange,className='input',...props}) {
  const native=useRef(null),style=props.style;delete props.style;
  const time=/^\d{2}:\d{2}/.exec(String(value))?.[0]||'';
  const emit=event=>{const next=event.target.value;onInput?.({target:{value:next}});onChange?.({target:{value:next}});};
  return React.createElement('span',{className:'time-field',style},
    React.createElement('input',{...props,type:'text',className,value:time,placeholder:'HH:mm',inputMode:'numeric',maxLength:5,pattern:'(?:[01]?[0-9]|2[0-3]):[0-5][0-9]',onInput:event=>emit(event)}),
    React.createElement('button',{type:'button',className:'time-trigger',disabled:props.disabled,'aria-label':'Chọn giờ Việt Nam',onPointerDown:event=>{event.preventDefault();openNativePicker(native.current);},onClick:()=>openNativePicker(native.current)},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-clock'}))),
    React.createElement('input',{ref:native,type:'time',className:'native-time',lang:'vi-VN',step:60,value:time,disabled:props.disabled,tabIndex:-1,'aria-label':'Bộ chọn giờ Việt Nam',onChange:emit}));
}

// Ô nhập ngày giờ
export function DateTimeField({value='',onInput,onChange,disabled,className='input',id,style,...props}) {
  const nativeDate=useRef(null);
  const nativeTime=useRef(null);
  const text=String(value??'');
  // Giá trị dạng YYYY-MM-DDTHH:mm
  const isoMatch=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(text);
  const day=isoMatch?`${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`:'';
  const time=isoMatch?.[4]||'';
  const isoDay=isoMatch?`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`:'';
  const isoTime=/^\d{2}:\d{2}$/.test(time)?time:'';
  const dayOrFallback=day||'01-01-1970';

  const emit=(next)=>{
    const payload={target:{value:next}};
    onInput?.(payload);
    onChange?.(payload);
  };

  const commit=(nextDay,nextTime)=>{
    const iso=toLocalISO(nextDay,nextTime);
    emit(iso?iso.slice(0,16):'');
  };

  return React.createElement('span',{className:'datetime-field',style},
    React.createElement('span',{className:'datetime-part'},
      React.createElement('input',{...props,id,type:'text',className:className+' datetime-day',value:day,disabled,placeholder:'DD-MM-YYYY',inputMode:'numeric',maxLength:10,onInput:event=>commit(event.target.value,time||'00:00')}),
      React.createElement('button',{type:'button',className:'datetime-trigger',disabled,'aria-label':'Chọn ngày',onPointerDown:event=>{event.preventDefault();openNativePicker(nativeDate.current);},onClick:()=>openNativePicker(nativeDate.current)},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-calendar'}))),
      React.createElement('input',{ref:nativeDate,type:'date',className:'native-picker',lang:'vi-VN',value:isoDay,disabled,tabIndex:-1,'aria-label':'Lịch chọn ngày',onChange:event=>{const raw=event.target.value;if(!raw)return;commit(formatVnDate(raw),time||'00:00');}})),
    React.createElement('span',{className:'datetime-part datetime-time'},
      React.createElement('input',{type:'text',className:className+' datetime-hour',value:time,disabled,placeholder:'HH:mm',inputMode:'numeric',maxLength:5,pattern:'(?:[01]?[0-9]|2[0-3]):[0-5][0-9]',onInput:event=>commit(dayOrFallback,event.target.value)}),
      React.createElement('button',{type:'button',className:'datetime-trigger',disabled,'aria-label':'Chọn giờ Việt Nam',onPointerDown:event=>{event.preventDefault();openNativePicker(nativeTime.current);},onClick:()=>openNativePicker(nativeTime.current)},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-clock'}))),
      React.createElement('input',{ref:nativeTime,type:'time',className:'native-picker',lang:'vi-VN',step:60,value:isoTime,disabled,tabIndex:-1,'aria-label':'Bộ chọn giờ Việt Nam',onChange:event=>{const raw=event.target.value;if(!raw)return;commit(dayOrFallback,raw);}})));
}
