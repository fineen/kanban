export function todayString(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isOverdue(dueDate: string | null, today: string = todayString()): boolean {
  return dueDate !== null && dueDate !== '' && dueDate < today
}

export function formatDate(date: string, today: string = todayString()): string {
  const [year, month, day] = date.split('-')
  if (!year || !month || !day) return date
  const label = `${Number(month)}月${Number(day)}日`
  return year === today.slice(0, 4) ? label : `${year}年${label}`
}
