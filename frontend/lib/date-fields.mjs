'use client';
import React,{useRef} from 'react';
import {formatVnDate,toLocalISO} from './vn-datetime.mjs';

// Ô nhập ngày. Hiển thị theo định dạng Việt Nam DD-MM-YYYY.
// Mặc định giá trị phát ra cũng là DD-MM-YYYY; đặt iso=true để phát ra
// chuỗi ISO YYYY-MM-DD (dùng cho các API nhận DateOnly).
export function DateField({value='',onInput,onChange,disabled,className='input',style,iso=false,...props}) {
  const native=useRef(null);
  const text=/^\d{4}-\d{2}-\d{2}$/.test(String(value))?formatVnDate(value):value;
  const nativeIso=toLocalISO(text)?.slice(0,10)||'';
  const emit=(event)=>{onInput?.(event);onChange?.(event);};
  const fromNative=(raw)=>emit({target:{value:iso?raw:formatVnDate(raw)}});
  return React.createElement('span',{className:'date-field',style},
    React.createElement('input',{...props,type:'text',className,value:text,disabled,placeholder:'DD-MM-YYYY',inputMode:'numeric',maxLength:10,onInput:emit}),
    React.createElement('button',{type:'button',className:'date-trigger',disabled,'aria-label':'Chọn ngày'+(props['aria-label']?' · '+props['aria-label']:''),onClick:()=>{try{native.current.showPicker();}catch{native.current.focus();}}},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-calendar'}))),
    React.createElement('input',{ref:native,type:'date',className:'native-date',lang:'vi-VN',value:nativeIso,disabled,tabIndex:-1,'aria-label':'Lịch chọn ngày',onChange:event=>fromNative(event.target.value)}));
}

export function TimeField({value='',onInput,onChange,className='input',...props}) {
  const native=useRef(null),style=props.style;delete props.style;
  const time=/^\d{2}:\d{2}/.exec(String(value))?.[0]||'';
  const emit=event=>{const next=event.target.value;onInput?.({target:{value:next}});onChange?.({target:{value:next}});};
  return React.createElement('span',{className:'time-field',style},
    React.createElement('input',{...props,type:'text',className,value:time,placeholder:'HH:mm',inputMode:'numeric',maxLength:5,pattern:'(?:[01]?[0-9]|2[0-3]):[0-5][0-9]',onInput:event=>emit(event)}),
    React.createElement('button',{type:'button',className:'time-trigger',disabled:props.disabled,'aria-label':'Chọn giờ Việt Nam',onClick:()=>{try{native.current.showPicker();}catch{native.current.focus();}}},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-clock'}))),
    React.createElement('input',{ref:native,type:'time',className:'native-time',lang:'vi-VN',step:60,value:time,disabled,tabIndex:-1,'aria-label':'Bộ chọn giờ Việt Nam',onChange:emit}));
}

// Ô nhập ngày giờ theo định dạng Việt Nam: DD-MM-YYYY và HH:mm.
// Giá trị trao đổi với form là chuỗi ISO cục bộ "YYYY-MM-DDTHH:mm" (giờ Việt Nam),
// đúng bằng giá trị mà input type=datetime-local gửi lên.
export function DateTimeField({value='',onInput,onChange,disabled,className='input',id,style,...props}) {
  const native=useRef(null);
  const text=String(value??'');
  const day=/^\d{4}-\d{2}-\d{2}/.test(text)?formatVnDate(text):'';
  const time=/^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.test(text)?text.slice(11,16):'';
  const isoDay=toLocalISO(day||'01-01-1970')?.slice(0,10)||'';
  const isoTime=time||'00:00';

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
      React.createElement('button',{type:'button',className:'datetime-trigger',disabled,'aria-label':'Chọn ngày',onClick:()=>{try{native.current.showPicker();}catch{native.current.focus();}}},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-calendar'})))),
    React.createElement('span',{className:'datetime-part datetime-time'},
      React.createElement('input',{type:'text',className:className+' datetime-hour',value:time,disabled,placeholder:'HH:mm',inputMode:'numeric',maxLength:5,pattern:'(?:[01]?[0-9]|2[0-3]):[0-5][0-9]',onInput:event=>commit(day||'01-01-1970',event.target.value)}),
      React.createElement('button',{type:'button',className:'datetime-trigger',disabled,'aria-label':'Chọn giờ Việt Nam',onClick:()=>{try{native.current.showPicker();}catch{native.current.focus();}}},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-clock'})))),
    React.createElement('input',{ref:native,type:'datetime-local',className:'native-datetime',lang:'vi-VN',value:isoDay?`${isoDay}T${isoTime}`:'',disabled,tabIndex:-1,'aria-label':'Bộ chọn ngày giờ Việt Nam',onChange:event=>{const raw=event.target.value;if(!raw)return;const parts=raw.split('T');commit(formatVnDate(parts[0]),parts[1]?.slice(0,5)||'00:00');}}));
}
