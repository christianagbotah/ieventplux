import {test,expect} from 'bun:test'
import {textSlot} from './card-slots'
test('card text slots reserve identical lines at accessibility font scales',()=>{expect(textSlot(2,18,1)).toBe(36);expect(textSlot(2,18,1.3)).toBe(47);expect(textSlot(2,18,0.8)).toBe(36)})
