import { describe, expect, it } from 'vitest'
import {
  buildInstallmentSchedule,
  installmentAmountForPayment,
  installmentCount,
  isCreditCardPayment,
  isPosPayment,
  isQrPayment,
  paymentMediumLabel,
  withInstallmentDetail,
} from './cardPayment'

describe('detección de tarjeta de crédito', () => {
  it('reconoce un QR pagado con tarjeta de crédito', () => {
    const payment = {
      payment_type_id: 'credit_card',
      installments: 3,
      transaction_amount: 9000,
      point_of_interaction: { type: 'QR', sub_type: 'INSTORE' },
    }
    expect(isQrPayment(payment)).toBe(true)
    expect(isCreditCardPayment(payment)).toBe(true)
    expect(paymentMediumLabel({ method: 'QR', paymentTypeId: 'credit_card' })).toBe(
      'QR con tarjeta de crédito',
    )
  })

  it('no trata un QR con saldo como tarjeta de crédito', () => {
    expect(isCreditCardPayment({ payment_type_id: 'account_money' })).toBe(false)
    expect(installmentCount({ payment_type_id: 'account_money', installments: 3 })).toBe(1)
    expect(installmentCount({ installments: 3 })).toBe(3)
  })

  it('reconoce un cobro POS', () => {
    expect(
      isPosPayment({
        payment_type_id: 'credit_card',
        operation_type: 'pos_payment',
        point_of_interaction: { type: 'POINT' },
      }),
    ).toBe(true)
  })
})

describe('cuotas', () => {
  it('usa el valor de cada cuota y no el total', () => {
    const payment = {
      payment_type_id: 'credit_card',
      installments: 3,
      transaction_amount: 9000,
      transaction_details: { installment_amount: 3000 },
    }
    expect(installmentAmountForPayment(payment)).toBe(3000)
    expect(buildInstallmentSchedule(payment, '2026-12-15T18:00:00.000Z')).toEqual([
      { index: 1, count: 3, amount: 3000, yearMonth: '2026-12' },
      { index: 2, count: 3, amount: 3000, yearMonth: '2027-01' },
      { index: 3, count: 3, amount: 3000, yearMonth: '2027-02' },
    ])
  })

  it('reparte el total si Mercado Pago no informa el valor de la cuota', () => {
    const schedule = buildInstallmentSchedule(
      {
        payment_type_id: 'credit_card',
        installments: 3,
        transaction_amount: 100,
      },
      '2026-11-02T12:00:00.000Z',
    )
    expect(schedule.map((item) => item.amount)).toEqual([33.33, 33.33, 33.34])
    expect(schedule.map((item) => item.yearMonth)).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
    ])
  })

  it('deja un solo movimiento si es crédito en 1 cuota', () => {
    expect(
      buildInstallmentSchedule(
        {
          payment_type_id: 'credit_card',
          installments: 1,
          transaction_amount: 1500,
        },
        '2026-12-01T10:00:00.000Z',
      ),
    ).toEqual([{ index: 1, count: 1, amount: 1500, yearMonth: '2026-12' }])
  })

  it('agrega el número de cuota al detalle sin pasar 40 caracteres', () => {
    expect(withInstallmentDetail('Farmacity', 2, 3)).toBe('Farmacity 2/3')
    expect(withInstallmentDetail('a'.repeat(40), 1, 12)?.length).toBeLessThanOrEqual(40)
  })
})
