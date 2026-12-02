import { describe, expect, it } from 'vitest'
import {
  addEth,
  applyDiscountBps,
  compareEth,
  formatWeiToEth,
  isValidEthDecimal,
  multiplyEthByQuantity,
  parseEthToWei,
  subtractEth,
} from '../eth-math'

describe('eth-math (BigInt wei precision)', () => {
  it('avoids IEEE 754 floating-point drift on decimal addition', () => {
    expect(addEth('0.1', '0.2')).toBe('0.30')
    expect(addEth('0.123456', '0.000004')).toBe('0.12346')
  })

  it('preserves full 18-decimal precision during parsing and arithmetic', () => {
    const a = '1.000000000000000001'
    const b = '2.000000000000000002'
    expect(parseEthToWei(a)).toBe(1_000_000_000_000_000_001n)
    expect(addEth(a, b)).toBe('3.000000000000000003')
  })

  it('multiplies unit price by integer quantities accurately', () => {
    expect(multiplyEthByQuantity('0.075', 3)).toBe('0.225')
    expect(multiplyEthByQuantity('1.25', 0)).toBe('0.00')
    expect(() => multiplyEthByQuantity('0.5', 1.5)).toThrow(/non-negative integer/)
    expect(() => multiplyEthByQuantity('0.5', -1)).toThrow(/non-negative integer/)
  })

  it('subtracts amounts safely and rejects negative underflows', () => {
    expect(subtractEth('1.50', '0.25')).toBe('1.25')
    expect(() => subtractEth('0.20', '0.25')).toThrow(/underflow/)
  })

  it('calculates basis-points coupon discounts deterministically in wei', () => {
    const result = applyDiscountBps('1.50', 1500) // 15%
    expect(result.discountEth).toBe('0.225')
    expect(result.discountedSubtotalEth).toBe('1.275')
    expect(addEth(result.discountEth, result.discountedSubtotalEth)).toBe('1.50')
  })

  it('compares ETH decimal strings regardless of trailing zeros', () => {
    expect(compareEth('0.5', '0.5000')).toBe(0)
    expect(compareEth('0.499999999999999999', '0.5')).toBe(-1)
    expect(compareEth('1.01', '1.00999')).toBe(1)
  })

  it('formats wei values with configurable decimal bounds', () => {
    expect(formatWeiToEth(parseEthToWei('2.5'), 4, 2)).toBe('2.50')
    expect(formatWeiToEth(parseEthToWei('2.123456'), 4, 2)).toBe('2.1234')
  })

  it('validates ETH decimal strings and rejects invalid formats', () => {
    expect(isValidEthDecimal('0')).toBe(true)
    expect(isValidEthDecimal('12.3456')).toBe(true)
    expect(isValidEthDecimal('-0.1')).toBe(false)
    expect(isValidEthDecimal('01.5')).toBe(false)
    expect(isValidEthDecimal('1.1234567890123456789')).toBe(false)
    expect(() => parseEthToWei('NaN')).toThrow(/Invalid ETH decimal/)
  })
})
