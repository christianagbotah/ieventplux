import {describe,expect,it} from 'bun:test'
import {openInputPicker} from './input-picker'

describe('opening date and time inputs from a user gesture',()=>{
 it('opens date and time controls across the whole input',()=>{
  for(const type of ['date','datetime-local','time','month','week']){
   let calls=0
   expect(openInputPicker({type,disabled:false,readOnly:false,showPicker(){calls++}})).toBe(true)
   expect(calls).toBe(1)
  }
 })
 it('retains native editing if an input cannot open a picker',()=>{
  const failed=()=>{throw Error('User gesture needed')}
  expect(openInputPicker({type:'date',disabled:false,readOnly:false,showPicker:failed})).toBe(false)
  expect(openInputPicker({type:'date',disabled:false,readOnly:false})).toBe(false)
  expect(openInputPicker({type:'date',disabled:true,readOnly:false,showPicker:failed})).toBe(false)
  expect(openInputPicker({type:'time',disabled:false,readOnly:true,showPicker:failed})).toBe(false)
  expect(openInputPicker({type:'text',disabled:false,readOnly:false,showPicker:failed})).toBe(false)
 })
})
