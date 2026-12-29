import { describe, expect, it } from 'vitest'
import { AccountType, Category } from '@/types/enums'
import { FIXED_CATEGORIES } from '@/constants/categories'
import { planMercadoPagoNotice } from './planNotice'

const base = {
  noticeId: 'n1',
  externalId: 'e1',
  postedAt: '2026-11-11T18:00:00.000Z',
  enabledAccounts: [AccountType.WHITE, AccountType.CASH],
  enabledFixed: FIXED_CATEGORIES,
  customCategories: [] as string[],
}

describe('planMercadoPagoNotice', () => {
  it('registra solo un pago con categoría clara, en Blanco', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      title: 'Pagaste $1.200',
      body: 'en Farmacity',
    })
    expect(plan.type).toBe('auto')
    if (plan.type !== 'auto') return
    expect(plan.expense.accountType).toBe(AccountType.WHITE)
    expect(plan.expense.category).toBe(Category.SALUD)
    expect(plan.expense.detail).toBe('Farmacity')
  })

  it('usa Negro si Blanco no está habilitado', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      enabledAccounts: [AccountType.CASH],
      title: 'Pagaste $1.200',
      body: 'en Farmacity',
    })
    expect(plan.type).toBe('auto')
    if (plan.type !== 'auto') return
    expect(plan.expense.accountType).toBe(AccountType.CASH)
  })

  it('pide categoría cuando el pago no se reconoce', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      title: 'Pagaste $900',
      body: 'en Kiosco Don Pedro',
    })
    expect(plan.type).toBe('review')
  })

  it('usa la categoría que vino en el ítem aunque el título no la diga', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      title: 'Pagaste $15',
      body: 'en TITLE',
      categoryHint: 'SALUD',
    })
    expect(plan.type).toBe('auto')
    if (plan.type !== 'auto') return
    expect(plan.expense.category).toBe(Category.SALUD)
    expect(plan.expense.detail).toBe('TITLE')
    expect(plan.expense.amount).toBe(15)
  })

  it('precarga título y detalle del pago', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      title: 'Pagaste $15',
      body: 'en TITLE · DESCRIPTION',
    })
    expect(plan.type).toBe('review')
    if (plan.type !== 'review') return
    expect(plan.review.detail).toBe('TITLE · DESCRIPTION')
  })

  it('conserva tarjeta de crédito y cuotas sin volver a partir el monto', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      title: 'Pagaste $3.000',
      body: 'en Farmacity',
      paymentTypeId: 'credit_card',
      installments: 3,
      installmentAmount: 3000,
      totalAmount: 9000,
    })
    expect(plan.type).toBe('auto')
    if (plan.type !== 'auto') return
    expect(plan.expense.amount).toBe(3000)
    expect(plan.expense.installments).toBe(3)
    expect(plan.expense.paymentTypeId).toBe('credit_card')
    expect(plan.expense.detail).toBe('Farmacity')
  })

  it('siempre pide categoría en una transferencia', () => {
    const plan = planMercadoPagoNotice({
      ...base,
      title: 'Transferiste $500',
      body: 'a Farmacity',
    })
    expect(plan.type).toBe('review')
    if (plan.type !== 'review') return
    expect(plan.review.kind).toBe('transfer')
    expect(plan.review.category).toBe(Category.SALUD)
  })
})
