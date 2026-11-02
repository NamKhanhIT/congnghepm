import React from 'react';
export { toStyle } from './style.mjs';
export { DesignSelect } from './select.mjs';
export { DateField,DateTimeField,TimeField } from './date-fields.mjs';

/** React base for the approved design's component methods. */
export class DCLogic extends React.Component {
  renderVals() {
    return this.props;
  }
  present(view) {
    const base={ runtimeNote: 'Bản thiết kế prototype — không kết nối hệ thống thật.', accountHint: 'Mật khẩu: nhập bất kỳ từ 8 ký tự (trừ “saimatkhau”). OTP đúng: 482913.', uploadHint:'PDF, Word, Excel · tối đa 20 MB mỗi tệp (mô phỏng — chưa tải lên thật)', attachmentLabel:'Đính kèm tệp (mô phỏng)',showDemoTools:true,remember:false,setRemember:()=>{},...view };
    return typeof window !== 'undefined' && window.UBND?.adaptView ? window.UBND.adaptView(this,base) : base;
  }
}
