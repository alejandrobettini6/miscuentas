import { CATEGORY_LABELS } from '@/constants/categories'
import { AccountType, Category, Currency } from '@/types/enums'
import { foldVoiceText } from './fold'
import { parseSpokenAmount, tokenizeVoice } from './parseSpokenAmount'

const FILLER = new Set(['de', 'del', 'en', 'el', 'la', 'los', 'las', 'por'])

const ARS_WORDS = new Set(['peso', 'pesos', 'ars'])
const USD_WORDS = new Set(['dolar', 'dolares', 'usd'])

export interface VoiceCategoryOption {
  category: Category
  customName: string | null
  label: string
}

export interface VoiceParseContext {
  enabledAccounts: AccountType[]
  enabledCurrencies: Currency[]
  defaultCurrency: Currency
  categories: VoiceCategoryOption[]
  /** null = pestaña Totales: no hay cuenta por defecto. */
  tabAccount: AccountType | null
}

export interface VoiceExpenseDraft {
  transcript: string
  amount: number | null
  currency: Currency
  /** true si solo apareció $ y hay que poder cambiar la moneda antes de guardar. */
  currencyFromDollarSign: boolean
  currencyNotice: string | null
  detail: string | null
  category: Category | null
  customCategoryName: string | null
  categoryLabel: string | null
  accountType: AccountType | null
  accountMissing: boolean
  accountNotice: string | null
}

export function voiceCategoryOptions(
  enabledFixed: Category[],
  customCategories: string[],
): VoiceCategoryOption[] {
  const fixed = enabledFixed
    .filter((category) => category !== Category.REFUNDS)
    .map((category) => ({
      category,
      customName: null,
      label: CATEGORY_LABELS[category],
    }))
  const custom = customCategories
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({
      category: Category.OTHER,
      customName: name,
      label: name,
    }))
  return [
    ...fixed,
    { category: Category.OTHER, customName: null, label: CATEGORY_LABELS[Category.OTHER] },
    ...custom,
  ]
}

function currencyWord(token: string): Currency | null {
  if (ARS_WORDS.has(token)) return Currency.ARS
  if (USD_WORDS.has(token)) return Currency.USD
  return null
}

function accountWord(token: string): AccountType | null {
  if (token === 'blanco') return AccountType.WHITE
  if (token === 'negro' || token === 'barrani') return AccountType.CASH
  return null
}

function findCurrencyWord(tokens: string[]): Currency | null {
  for (const token of tokens) {
    const currency = currencyWord(token)
    if (currency) return currency
  }
  return null
}

function findAccountWord(tokens: string[]): AccountType | null {
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const account = accountWord(tokens[index] ?? '')
    if (account) return account
  }
  return null
}

function categoryTokens(label: string): string[] {
  return tokenizeVoice(label).filter((token) => token !== '$')
}

function findCategory(
  tokens: string[],
  categories: VoiceCategoryOption[],
): { option: VoiceCategoryOption; start: number; end: number } | null {
  const ranked = [...categories].sort(
    (left, right) => categoryTokens(right.label).length - categoryTokens(left.label).length,
  )

  let best: { option: VoiceCategoryOption; start: number; end: number; precededByEn: boolean } | null =
    null

  for (const option of ranked) {
    const needle = categoryTokens(option.label)
    if (needle.length === 0) continue
    for (let start = 0; start <= tokens.length - needle.length; start += 1) {
      const matches = needle.every((part, offset) => tokens[start + offset] === part)
      if (!matches) continue
      const precededByEn = start > 0 && tokens[start - 1] === 'en'
      const candidate = { option, start, end: start + needle.length, precededByEn }
      if (!best) {
        best = candidate
        continue
      }
      if (candidate.precededByEn && !best.precededByEn) {
        best = candidate
        continue
      }
      if (candidate.precededByEn === best.precededByEn && candidate.start >= best.start) {
        best = candidate
      }
    }
  }

  return best ? { option: best.option, start: best.start, end: best.end } : null
}

function detailFrom(tokens: string[]): string | null {
  const words = tokens.filter((token) => !FILLER.has(token) && token !== '$' && !currencyWord(token) && !accountWord(token))
  const detail = words.join(' ').trim()
  return detail.length > 0 ? detail : null
}

function resolveCurrency(
  spoken: Currency | null,
  dollarSign: boolean,
  context: VoiceParseContext,
): Pick<VoiceExpenseDraft, 'currency' | 'currencyFromDollarSign' | 'currencyNotice'> {
  if (context.enabledCurrencies.length === 1) {
    const only = context.enabledCurrencies[0] ?? context.defaultCurrency
    const notice =
      spoken && spoken !== only
        ? `Esta cuenta usa solo ${only === Currency.ARS ? 'pesos' : 'dólares'}.`
        : null
    return { currency: only, currencyFromDollarSign: false, currencyNotice: notice }
  }

  if (spoken && context.enabledCurrencies.includes(spoken)) {
    return { currency: spoken, currencyFromDollarSign: false, currencyNotice: null }
  }

  const fallback = context.enabledCurrencies.includes(context.defaultCurrency)
    ? context.defaultCurrency
    : (context.enabledCurrencies[0] ?? context.defaultCurrency)

  return {
    currency: fallback,
    currencyFromDollarSign: dollarSign,
    currencyNotice: dollarSign
      ? 'El signo $ no indica la moneda. Revisala antes de guardar.'
      : null,
  }
}

function resolveAccount(
  spoken: AccountType | null,
  context: VoiceParseContext,
): Pick<VoiceExpenseDraft, 'accountType' | 'accountMissing' | 'accountNotice'> {
  if (context.enabledAccounts.length === 1) {
    const only = context.enabledAccounts[0] ?? AccountType.WHITE
    const notice =
      spoken && spoken !== only
        ? `Esta cuenta no está activa. Se registra en ${only === AccountType.WHITE ? 'Blanco' : 'Negro'}.`
        : null
    return { accountType: only, accountMissing: false, accountNotice: notice }
  }

  if (spoken && context.enabledAccounts.includes(spoken)) {
    return { accountType: spoken, accountMissing: false, accountNotice: null }
  }

  if (context.tabAccount && context.enabledAccounts.includes(context.tabAccount)) {
    return { accountType: context.tabAccount, accountMissing: false, accountNotice: null }
  }

  return { accountType: null, accountMissing: true, accountNotice: null }
}

function parseOne(transcript: string, context: VoiceParseContext): VoiceExpenseDraft {
  const tokens = tokenizeVoice(transcript)
  const dollarSign = tokens.includes('$')
  const spokenCurrency = findCurrencyWord(tokens)
  const spokenAccount = findAccountWord(tokens)

  let amount: number | null = null
  let amountEnd = 0
  const amountStart = tokens[0] === '$' ? 1 : 0
  const spokenAmount = parseSpokenAmount(tokens, amountStart)
  if (spokenAmount) {
    amount = spokenAmount.amount
    amountEnd = spokenAmount.nextIndex
  } else {
    for (let index = 0; index < tokens.length; index += 1) {
      const found = parseSpokenAmount(tokens, index)
      if (found) {
        amount = found.amount
        amountEnd = found.nextIndex
        break
      }
    }
  }

  const categoryHit = findCategory(tokens, context.categories)
  const detailTokens = tokens.filter((token, index) => {
    if (index < amountEnd) return false
    if (categoryHit && index >= categoryHit.start && index < categoryHit.end) return false
    if (token === '$' || currencyWord(token) || accountWord(token)) return false
    return true
  })

  const currency = resolveCurrency(spokenCurrency, dollarSign && !spokenCurrency, context)
  const account = resolveAccount(spokenAccount, context)

  return {
    transcript,
    amount,
    ...currency,
    detail: detailFrom(detailTokens),
    category: categoryHit?.option.category ?? null,
    customCategoryName: categoryHit?.option.customName ?? null,
    categoryLabel: categoryHit?.option.label ?? null,
    ...account,
  }
}

/**
 * Interpreta una o más alternativas del reconocedor.
 * Si la primera trae $ sin palabra de moneda, una alternativa con “pesos” o “dólares” manda.
 */
export function parseVoiceExpense(
  transcripts: string[],
  context: VoiceParseContext,
): VoiceExpenseDraft {
  const primary = transcripts.find((item) => item.trim()) ?? ''
  const parsed = parseOne(primary, context)
  if (!parsed.currencyFromDollarSign || context.enabledCurrencies.length < 2) {
    return parsed
  }

  for (const alternative of transcripts.slice(1)) {
    const spoken = findCurrencyWord(tokenizeVoice(alternative))
    if (spoken && context.enabledCurrencies.includes(spoken)) {
      return {
        ...parsed,
        currency: spoken,
        currencyFromDollarSign: false,
        currencyNotice: null,
      }
    }
  }

  return parsed
}

/** Respuesta corta a “¿Blanco o negro?”. */
export function parseVoiceAccountReply(
  transcript: string,
  enabledAccounts: AccountType[],
): AccountType | null {
  const spoken = findAccountWord(tokenizeVoice(transcript))
  if (!spoken) return null
  if (enabledAccounts.length === 1) return enabledAccounts[0] ?? null
  return enabledAccounts.includes(spoken) ? spoken : null
}

export function voiceCurrencyHint(defaultCurrency: Currency, enabledCurrencies: Currency[]): string {
  if (enabledCurrencies.length < 2) {
    return defaultCurrency === Currency.ARS
      ? 'Esta cuenta registra en pesos.'
      : 'Esta cuenta registra en dólares.'
  }
  return defaultCurrency === Currency.ARS
    ? 'Si es en dólares, decí dólares.'
    : 'Si es en pesos, decí pesos.'
}

export function foldCategoryLabel(label: string): string {
  return foldVoiceText(label)
}
