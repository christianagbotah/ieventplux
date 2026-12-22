type PickerInput=Pick<HTMLInputElement,'type'|'disabled'|'readOnly'>&{showPicker?:()=>void}
const pickerTypes=new Set(['date','datetime-local','month','week','time'])

export function openInputPicker(input:PickerInput){
 if(input.disabled||input.readOnly||!pickerTypes.has(input.type)||typeof input.showPicker!=='function')return false
 try{input.showPicker();return true}catch{return false}
}
