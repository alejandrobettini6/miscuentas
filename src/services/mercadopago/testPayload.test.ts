import { describe, expect, it } from 'vitest'
import {
  isTestMercadoPagoPayment,
  payloadForTestStorage,
  sanitizeMercadoPagoPayload,
} from './testPayload'

const productionPayment = {
  id: 99887766,
  status: 'approved',
  live_mode: true,
  transaction_amount: 1500,
  description: 'Farmacity',
  statement_descriptor: 'FARMACITY',
  additional_info: {
    items: [{ title: 'Ibuprofeno', description: 'Caja', category_id: 'salud' }],
  },
  payer: { id: 111, email: 'persona@email.com', first_name: 'Ana' },
  collector: { id: 222, nickname: 'FARMACITY' },
  card: {
    last_four_digits: '3704',
    number: '4509953566233704',
    security_code: '351',
  },
  access_token: 'APP_USR-1234567890-abcdef',
}

const testPayment = {
  ...productionPayment,
  id: 12345678,
  live_mode: true,
  description: 'TITLE',
  additional_info: {
    items: [{ title: 'TITLE', description: 'DESCRIPTION', category_id: 'CATEGORIA' }],
  },
  payer: { id: 333, email: 'test_user_123@testuser.com', nickname: 'TESTBUYER1' },
}

describe('payloadForTestStorage', () => {
  it('no guarda el payload de un pago real de producción', () => {
    expect(
      payloadForTestStorage(productionPayment, {
        account: { nickname: 'MI_COMERCIO', email: 'comercio@email.com' },
        accessToken: 'APP_USR-1234567890-real-token',
      }),
    ).toBeNull()
    expect(
      isTestMercadoPagoPayment(productionPayment, {
        account: { nickname: 'MI_COMERCIO', email: 'comercio@email.com' },
      }),
    ).toBe(false)
  })

  it('guarda un pago de cuenta de prueba sin secretos y con detalle y categoría', () => {
    const stored = payloadForTestStorage(testPayment, {
      account: { nickname: 'TESTSELLER1', email: 'test_user_seller@testuser.com' },
      accessToken: 'APP_USR-1234567890-test-user-token',
    })
    expect(stored).not.toBeNull()
    expect(stored?.description).toBe('TITLE')
    expect(stored?.additional_info).toEqual({
      items: [{ title: 'TITLE', description: 'DESCRIPTION', category_id: 'CATEGORIA' }],
    })
    expect(JSON.stringify(stored)).not.toMatch(/APP_USR-|TEST-/)
    expect(JSON.stringify(stored)).not.toContain('4509953566233704')
    expect(JSON.stringify(stored)).not.toContain('351')
    expect(stored).not.toHaveProperty('access_token')
    expect((stored?.card as { security_code?: string; number?: string }).security_code).toBeUndefined()
    expect((stored?.card as { number?: string }).number).toBe('****3704')
  })

  it('guarda un cobro con live_mode falso aunque la cuenta no parezca de prueba', () => {
    const stored = payloadForTestStorage(
      { ...productionPayment, live_mode: false },
      { account: { nickname: 'MI_COMERCIO' } },
    )
    expect(stored?.description).toBe('Farmacity')
    expect(stored).not.toHaveProperty('access_token')
  })

  it('el prefijo mptest solo no alcanza para guardar un pago real', () => {
    expect(
      payloadForTestStorage(
        { ...productionPayment, id: 'mptest99887766' },
        { account: { nickname: 'MI_COMERCIO' } },
      ),
    ).toBeNull()
  })
})

describe('sanitizeMercadoPagoPayload', () => {
  it('omite token, CVV y enmascara el número completo de tarjeta', () => {
    const sanitized = sanitizeMercadoPagoPayload({
      description: 'Checkout',
      items: [{ title: 'Item', category_id: 'salud' }],
      access_token: 'APP_USR-9999999999-secret',
      card: { number: '5031755734530604', cvv: '351', last_four_digits: '0604' },
      nested: { refresh_token: 'TG-abcdef' },
    }) as Record<string, unknown>
    expect(sanitized.description).toBe('Checkout')
    expect(sanitized.items).toEqual([{ title: 'Item', category_id: 'salud' }])
    expect(sanitized).not.toHaveProperty('access_token')
    expect(sanitized.card).toEqual({ number: '****0604', last_four_digits: '0604' })
    expect(sanitized.nested).toEqual({})
  })
})
