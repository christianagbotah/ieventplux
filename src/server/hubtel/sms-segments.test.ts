import {expect,test} from 'bun:test'
import {estimateSegments} from './sms-segments'
test('standard GSM single and concatenated boundaries',()=>{
 for(const [n,segments] of [[0,0],[1,1],[160,1],[161,2],[306,2],[307,3]]){
  expect(estimateSegments('a'.repeat(n))).toEqual({segments,encoding:'GSM-7',chars:n})
 }
 expect(estimateSegments('_\n\r@£')).toEqual({segments:1,encoding:'GSM-7',chars:5})
})
test('GSM extension characters occupy two septets and never split',()=>{
 for(const c of ['^','{','}','\\','[',']','~','|','€','\f']){
  expect(estimateSegments(c.repeat(80))).toEqual({segments:1,encoding:'GSM-7',chars:80})
  expect(estimateSegments(c.repeat(81))).toEqual({segments:2,encoding:'GSM-7',chars:81})
  expect(estimateSegments(c.repeat(153))).toEqual({segments:3,encoding:'GSM-7',chars:153})
 }
 expect(estimateSegments('a'.repeat(152)+'^'+'a'.repeat(152)).segments).toBe(3)
})
test('Unicode uses code units including surrogate pairs and Ghanaian letters',()=>{
 for(const [n,segments] of [[70,1],[71,2],[134,2],[135,3]]){
  expect(estimateSegments('ɛ'.repeat(n))).toEqual({segments,encoding:'UCS-2',chars:n})
 }
 expect(estimateSegments('😀'.repeat(35))).toEqual({segments:1,encoding:'UCS-2',chars:35})
 expect(estimateSegments('😀'.repeat(36))).toEqual({segments:2,encoding:'UCS-2',chars:36})
 expect(estimateSegments('😀'.repeat(67))).toEqual({segments:3,encoding:'UCS-2',chars:67})
 expect(estimateSegments('a'.repeat(70)+'’')).toEqual({segments:2,encoding:'UCS-2',chars:71})
})
