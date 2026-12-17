import { describe, expect, it } from 'vitest'
import { formatDate, isOverdue, todayString } from '../lib/date'

describe('日期工具', () => {
  it('todayString 返回本地日期 yyyy-MM-dd', () => {
    expect(todayString(new Date(2026, 11, 17))).toBe('2026-12-17')
  })

  it('isOverdue 仅当截止日期早于今天', () => {
    expect(isOverdue('2026-12-16', '2026-12-17')).toBe(true)
    expect(isOverdue('2026-12-17', '2026-12-17')).toBe(false)
    expect(isOverdue('2026-12-18', '2026-12-17')).toBe(false)
    expect(isOverdue(null, '2026-12-17')).toBe(false)
  })

  it('formatDate 当年省略年份', () => {
    const today = todayString()
    const year = today.slice(0, 4)
    expect(formatDate(`${year}-03-05`, today)).toBe('3月5日')
    expect(formatDate('2020-03-05', today)).toBe('2020年3月5日')
  })
})
