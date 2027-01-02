import { describe, expect, it } from 'vitest'
import { FIXED_CATEGORIES } from '@/constants/categories'
import { AccountType, Category, Currency } from '@/types/enums'
import {
  parseVoiceAccountReply,
  parseVoiceExpense,
  voiceCategoryOptions,
  type VoiceParseContext,
} from './parseVoiceExpense'

const bothAccounts = [AccountType.WHITE, AccountType.CASH]
const bothCurrencies = [Currency.USD, Currency.ARS]

function context(overrides: Partial<VoiceParseContext> = {}): VoiceParseContext {
  return {
    enabledAccounts: bothAccounts,
    enabledCurrencies: bothCurrencies,
    defaultCurrency: Currency.USD,
    categories: voiceCategoryOptions(FIXED_CATEGORIES, []),
    tabAccount: null,
    ...overrides,
  }
}

describe('parseVoiceExpense', () => {
  it('interpreta los tres ejemplos', () => {
    expect(parseVoiceExpense(['4000 pesos de nafta en auto en negro'], context())).toMatchObject({
      amount: 4000,
      currency: Currency.ARS,
      detail: 'nafta',
      category: Category.AUTO,
      accountType: AccountType.CASH,
      accountMissing: false,
    })

    expect(parseVoiceExpense(['20 dólares de otros en blanco'], context())).toMatchObject({
      amount: 20,
      currency: Currency.USD,
      detail: null,
      category: Category.OTHER,
      customCategoryName: null,
      accountType: AccountType.WHITE,
    })

    expect(parseVoiceExpense(['15 dólares de boludeces en otros en negro'], context())).toMatchObject({
      amount: 15,
      currency: Currency.USD,
      detail: 'boludeces',
      category: Category.OTHER,
      accountType: AccountType.CASH,
    })
  })

  it('acepta montos en palabras y variantes de dólares', () => {
    expect(
      parseVoiceExpense(['cuatro mil pesos de nafta en auto en negro'], context()).amount,
    ).toBe(4000)
    expect(parseVoiceExpense(['4.000 pesos de nafta en auto en negro'], context()).amount).toBe(
      4000,
    )
    expect(parseVoiceExpense(['4,000 pesos de nafta en auto en negro'], context()).amount).toBe(
      4000,
    )
    expect(parseVoiceExpense(['20 dolares de otros en blanco'], context()).currency).toBe(
      Currency.USD,
    )
    expect(parseVoiceExpense(['20 dolar de otros en blanco'], context()).currency).toBe(
      Currency.USD,
    )
    expect(parseVoiceExpense(['15 usd de boludeces en otros en negro'], context()).currency).toBe(
      Currency.USD,
    )
    expect(parseVoiceExpense(['15 u$s de boludeces en otros en negro'], context()).currency).toBe(
      Currency.USD,
    )
  })

  it('usa el default si no hay palabra ni signo, y la palabra manda', () => {
    expect(parseVoiceExpense(['20 de otros en blanco'], context()).currency).toBe(Currency.USD)
    expect(
      parseVoiceExpense(['20 de otros en blanco'], context({ defaultCurrency: Currency.ARS }))
        .currency,
    ).toBe(Currency.ARS)
    expect(
      parseVoiceExpense(
        ['4000 pesos de nafta en auto en negro'],
        context({ defaultCurrency: Currency.USD }),
      ).currency,
    ).toBe(Currency.ARS)
    expect(
      parseVoiceExpense(
        ['20 dólares de otros en blanco'],
        context({ defaultCurrency: Currency.ARS }),
      ).currency,
    ).toBe(Currency.USD)
  })

  it('no deja que $ elija la moneda', () => {
    const dollars = parseVoiceExpense(['$4000 de nafta en auto en negro'], context())
    expect(dollars).toMatchObject({
      amount: 4000,
      currency: Currency.USD,
      currencyFromDollarSign: true,
      category: Category.AUTO,
      accountType: AccountType.CASH,
    })

    const pesos = parseVoiceExpense(
      ['$20 de otros en blanco'],
      context({ defaultCurrency: Currency.ARS }),
    )
    expect(pesos).toMatchObject({
      amount: 20,
      currency: Currency.ARS,
      currencyFromDollarSign: true,
      accountType: AccountType.WHITE,
    })

    expect(parseVoiceExpense(['4000 $ de nafta en auto en negro'], context()).currencyFromDollarSign).toBe(
      true,
    )
  })

  it('recupera la palabra de moneda desde una alternativa', () => {
    const parsed = parseVoiceExpense(
      ['$4000 de nafta en auto en negro', '4000 pesos de nafta en auto en negro'],
      context(),
    )
    expect(parsed.currency).toBe(Currency.ARS)
    expect(parsed.currencyFromDollarSign).toBe(false)
  })

  it('marca monto o categoría faltante', () => {
    expect(parseVoiceExpense(['4000 pesos de nafta'], context()).category).toBeNull()
    expect(parseVoiceExpense(['pesos de nafta en auto en negro'], context()).amount).toBeNull()
  })

  it('en Blanco o Negro usa la pestaña si la frase no nombra cuenta', () => {
    expect(
      parseVoiceExpense(
        ['4000 pesos de nafta en auto'],
        context({ tabAccount: AccountType.CASH }),
      ).accountType,
    ).toBe(AccountType.CASH)
    expect(
      parseVoiceExpense(['20 dólares de otros'], context({ tabAccount: AccountType.WHITE }))
        .accountType,
    ).toBe(AccountType.WHITE)
  })

  it('en Totales no usa Blanco por defecto', () => {
    const parsed = parseVoiceExpense(['4000 pesos de nafta en auto'], context({ tabAccount: null }))
    expect(parsed.accountType).toBeNull()
    expect(parsed.accountMissing).toBe(true)
    expect(
      parseVoiceExpense(['4000 pesos de nafta en auto en negro'], context({ tabAccount: null }))
        .accountType,
    ).toBe(AccountType.CASH)
  })

  it('con una sola cuenta ignora la mención de la otra', () => {
    const parsed = parseVoiceExpense(
      ['4000 pesos de nafta en auto en blanco'],
      context({
        enabledAccounts: [AccountType.CASH],
        tabAccount: AccountType.CASH,
      }),
    )
    expect(parsed.accountType).toBe(AccountType.CASH)
    expect(parsed.accountNotice).toMatch(/Negro/)
  })

  it('con una sola moneda registra todo en esa moneda', () => {
    const parsed = parseVoiceExpense(
      ['20 dólares de otros en blanco'],
      context({
        enabledCurrencies: [Currency.ARS],
        defaultCurrency: Currency.ARS,
      }),
    )
    expect(parsed.currency).toBe(Currency.ARS)
    expect(parsed.currencyNotice).toMatch(/pesos/)
    expect(parsed.currencyFromDollarSign).toBe(false)
  })
})

describe('parseVoiceAccountReply', () => {
  it('acepta blanco, negro y barrani', () => {
    expect(parseVoiceAccountReply('negro', bothAccounts)).toBe(AccountType.CASH)
    expect(parseVoiceAccountReply('blanco', bothAccounts)).toBe(AccountType.WHITE)
    expect(parseVoiceAccountReply('barrani', bothAccounts)).toBe(AccountType.CASH)
    expect(parseVoiceAccountReply('tal vez', bothAccounts)).toBeNull()
  })
})
