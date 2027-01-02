import { foldVoiceText } from './fold'

const UNITS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
}

const SPECIAL: Record<string, number> = {
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
}

const TENS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
}

const HUNDREDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  trescientos: 300,
  cuatrocientos: 400,
  quinientos: 500,
  seiscientos: 600,
  setecientos: 700,
  ochocientos: 800,
  novecientos: 900,
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

/** Dígitos con punto de miles y coma o punto decimal. */
export function parseDigitAmount(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '').replace(',', '.')
    const value = Number(normalized)
    return Number.isFinite(value) && value > 0 ? roundMoney(value) : null
  }

  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(trimmed)) {
    const normalized = trimmed.replace(/,/g, '')
    const value = Number(normalized)
    return Number.isFinite(value) && value > 0 ? roundMoney(value) : null
  }

  if (/^\d+(,\d{1,2})$/.test(trimmed)) {
    const value = Number(trimmed.replace(',', '.'))
    return Number.isFinite(value) && value > 0 ? roundMoney(value) : null
  }

  if (/^\d+(\.\d{1,2})$/.test(trimmed) && !/^\d{1,3}\.\d{3}$/.test(trimmed)) {
    const value = Number(trimmed)
    return Number.isFinite(value) && value > 0 ? roundMoney(value) : null
  }

  if (/^\d+$/.test(trimmed)) {
    const value = Number(trimmed)
    return Number.isFinite(value) && value > 0 ? value : null
  }

  return null
}

function parseBelowThousand(tokens: string[], start: number): { value: number; next: number } | null {
  let index = start
  let value = 0
  const hundred = HUNDREDS[tokens[index] ?? '']
  if (hundred != null) {
    value += hundred
    index += 1
  }

  const special = SPECIAL[tokens[index] ?? '']
  if (special != null) {
    return { value: value + special, next: index + 1 }
  }

  const ten = TENS[tokens[index] ?? '']
  if (ten != null) {
    value += ten
    index += 1
    if (tokens[index] === 'y') {
      const unit = UNITS[tokens[index + 1] ?? '']
      if (unit != null && unit > 0) {
        return { value: value + unit, next: index + 2 }
      }
    }
    return { value, next: index }
  }

  const unit = UNITS[tokens[index] ?? '']
  if (unit != null) {
    return { value: value + unit, next: index + 1 }
  }

  return value > 0 ? { value, next: index } : null
}

function parseWordInteger(tokens: string[], start: number): { value: number; next: number } | null {
  let index = start
  let total = 0
  let matched = false

  if (tokens[index] === 'un' && (tokens[index + 1] === 'millon' || tokens[index + 1] === 'millones')) {
    total += 1_000_000
    index += 2
    matched = true
  } else {
    const millions = parseBelowThousand(tokens, index)
    if (millions && (tokens[millions.next] === 'millon' || tokens[millions.next] === 'millones')) {
      total += millions.value * 1_000_000
      index = millions.next + 1
      matched = true
    }
  }

  if (tokens[index] === 'mil') {
    total += 1000
    index += 1
    matched = true
  } else {
    const thousands = parseBelowThousand(tokens, index)
    if (thousands && tokens[thousands.next] === 'mil') {
      total += thousands.value * 1000
      index = thousands.next + 1
      matched = true
    }
  }

  const rest = parseBelowThousand(tokens, index)
  if (rest) {
    total += rest.value
    index = rest.next
    matched = true
  }

  if (!matched || total <= 0) return null
  return { value: total, next: index }
}

function parseDecimalTail(
  tokens: string[],
  start: number,
): { cents: number; next: number } | null {
  const marker = tokens[start]
  if (marker !== 'con' && marker !== 'coma') return null
  const digits = parseDigitAmount(tokens[start + 1] ?? '')
  if (digits != null && digits < 100 && Number.isInteger(digits)) {
    const cents = (tokens[start + 1] ?? '').length === 1 ? digits * 10 : digits
    return { cents, next: start + 2 }
  }
  const words = parseWordInteger(tokens, start + 1)
  if (!words || words.value >= 100) return null
  return { cents: words.value, next: words.next }
}

export interface SpokenAmount {
  amount: number
  nextIndex: number
}

/**
 * Lee el monto al inicio de la frase, en dígitos o en palabras.
 * `tokens` ya viene plegado.
 */
export function parseSpokenAmount(tokens: string[], start = 0): SpokenAmount | null {
  const digit = parseDigitAmount(tokens[start] ?? '')
  if (digit != null) {
    const decimal = parseDecimalTail(tokens, start + 1)
    if (decimal) {
      return { amount: roundMoney(digit + decimal.cents / 100), nextIndex: decimal.next }
    }
    return { amount: digit, nextIndex: start + 1 }
  }

  const words = parseWordInteger(tokens, start)
  if (!words) return null
  const decimal = parseDecimalTail(tokens, words.next)
  if (decimal) {
    return {
      amount: roundMoney(words.value + decimal.cents / 100),
      nextIndex: decimal.next,
    }
  }
  return { amount: words.value, nextIndex: words.next }
}

export function tokenizeVoice(text: string): string[] {
  const folded = foldVoiceText(text)
    .replace(/u\$s/g, ' usd ')
    .replace(/us\$/g, ' usd ')
    .replace(/\$/g, ' $ ')
  return folded.split(' ').filter(Boolean)
}
