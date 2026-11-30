import { describe, expect, test } from 'bun:test'
import { safeCsvCell } from './csv-export-policy'
describe('spreadsheet-safe CSV', () => {
  test('neutralizes formula prefixes, including hidden and compatibility characters', () => {
    for (const value of ['=1+1', '+1', '-1', '@SUM(1)', '\t=1', '\r=1', '\u200b=1', '\ufeff+1', '\u3164=1', '\u034f=1', '＝1', '  @x', '+233123456789']) {
      expect(safeCsvCell(value)).toBe('"\'' + value + '"')
    }
  })
  test('quotes separators, newlines, quotes and empty values without altering normal text', () => {
    expect(safeCsvCell('A,"B"\r\nC')).toBe('"A,""B""\r\nC"')
    expect(safeCsvCell('Ama Mensah')).toBe('"Ama Mensah"')
    expect(safeCsvCell(1250)).toBe('"1250"')
    expect(safeCsvCell(null)).toBe('""')
    expect(safeCsvCell('\u0000=1')).toBe('"\'=1"')
  })
})
