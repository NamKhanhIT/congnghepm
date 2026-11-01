'use client';
import React,{useRef} from 'react';
import {formatVnDate,toLocalISO} from './vn-datetime.mjs';

export function DateField({value='',onInput,onChange,disabled,className='input',style,...props}) {
  const native=useRef(null);
  const text=/^\d{4}-\d{2}-\d{2}$/.test(String(value))?formatVnDate(value):value;
  const iso=toLocalISO(text)?.slice(0,10)||'';
  const emit=(event)=>{onInput?.(event);onChange?.(event);};
  return React.createElement('span',{className:'date-field',style},
    React.createElement('input',{...props,type:'text',className,value:text,disabled,placeholder:'DD-MM-YYYY',inputMode:'numeric',maxLength:10,onInput:emit}),
    React.createElement('button',{type:'button',className:'date-trigger',disabled,'aria-label':'Chọn ngày'+(props['aria-label']?' · '+props['aria-label']:''),onClick:()=>{try{native.current.showPicker();}catch{native.current.focus();}}},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-calendar'}))),
    React.createElement('input',{ref:native,type:'date',className:'native-date',lang:'vi-VN',value:iso,disabled,tabIndex:-1,'aria-label':'Lịch chọn ngày',onChange:event=>emit({target:{value:formatVnDate(event.target.value)}})}));
}
export function TimeField({value='',onInput,onChange,className='input',...props}) {
  const native=useRef(null),style=props.style;delete props.style;
  const time=/^\d{2}:\d{2}/.exec(String(value))?.[0]||'';
  const emit=event=>{const next=event.target.value;onInput?.({target:{value:next}});onChange?.({target:{value:next}});};
  return React.createElement('span',{className:'time-field',style},
    React.createElement('input',{...props,type:'text',className,value:time,placeholder:'HH:mm',inputMode:'numeric',maxLength:5,pattern:'(?:[01]?[0-9]|2[0-3]):[0-5][0-9]',onInput:event=>emit(event)}),
    React.createElement('button',{type:'button',className:'time-trigger',disabled:props.disabled,'aria-label':'Chọn giờ Việt Nam',onClick:()=>{try{native.current.showPicker();}catch{native.current.focus();}}},React.createElement('svg',{className:'ic ic-sm',viewBox:'0 0 24 24'},React.createElement('use',{href:'#i-clock'}))),
    React.createElement('input',{ref:native,type:'time',className:'native-time',lang:'vi-VN',step:60,value:time,disabled:props.disabled,tabIndex:-1,'aria-label':'Bộ chọn giờ Việt Nam',onChange:emit}));
}
