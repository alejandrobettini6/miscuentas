import { describe, expect, it } from 'vitest'
import {
  clipMercadoPagoDetail,
  expenseDetailFromNotice,
  parseMercadoPagoNotification,
} from './parseNotification'

describe('parseMercadoPagoNotification', () => {
  it('lee un pago con monto y comercio', () => {
    expect(
      parseMercadoPagoNotification('Pagaste $1.500', 'en Farmacity'),
    ).toEqual({
      kind: 'payment',
      amount: 1500,
      merchant: 'Farmacity',
    })
  })

  it('lee decimales con coma', () => {
    expect(
      parseMercadoPagoNotification('', 'Pagaste $1.500,50 a Carrefour'),
    ).toEqual({
      kind: 'payment',
      amount: 1500.5,
      merchant: 'Carrefour',
    })
  })

  it('trata una transferencia como transferencia', () => {
    expect(
      parseMercadoPagoNotification('Transferencia', 'Le transferiste $800 a Juan Pérez'),
    ).toEqual({
      kind: 'transfer',
      amount: 800,
      merchant: 'Juan Pérez',
    })
  })

  it('ignora plata recibida', () => {
    expect(parseMercadoPagoNotification('Recibiste $2.000', 'de Ana')).toBeNull()
  })

  it('ignora avisos sin monto', () => {
    expect(parseMercadoPagoNotification('Mercado Pago', 'Mirá las promos')).toBeNull()
  })
})

describe('expenseDetailFromNotice', () => {
  it('junta el comercio del aviso', () => {
    expect(expenseDetailFromNotice('Pagaste $1.500', 'en Farmacity')).toBe('Farmacity')
  })

  it('usa título y cuerpo cuando el comercio no viene con en/a', () => {
    expect(
      expenseDetailFromNotice('Kiosco Don Pedro', 'Pagaste $900'),
    ).toBe('Kiosco Don Pedro')
  })

  it('conserva título y detalle cuando vienen juntos', () => {
    expect(
      expenseDetailFromNotice('Pagaste $15', 'en TITLE · DESCRIPTION'),
    ).toBe('TITLE · DESCRIPTION')
  })
})

describe('clipMercadoPagoDetail', () => {
  it('recorta a 40 caracteres', () => {
    expect(clipMercadoPagoDetail('a'.repeat(50))).toHaveLength(40)
  })
})
