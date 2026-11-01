import React from 'react';
export function DesignSelect({children,value,defaultValue,multiple,onChange,...props}) {
  const selected=[]; let first;
  const options = nodes => React.Children.map(nodes,node=>{
    if (!React.isValidElement(node)) return node;
    if (node.type === 'option') {
      const optionValue = node.props.value ?? node.props.children;
      first ??= optionValue;
      if (node.props.selected === true) selected.push(optionValue);
      return React.cloneElement(node,{selected:undefined});
    }
    if (node.type === React.Fragment || node.type === 'optgroup') return React.cloneElement(node,{},options(node.props.children));
    return node;
  });
  const content=options(children);
  const chosen=value ?? defaultValue ?? (multiple ? selected : selected[0] ?? first ?? '');
  return React.createElement('select',{...props,multiple,onChange,...(onChange ? {value:chosen} : {defaultValue:chosen})},content);
}
