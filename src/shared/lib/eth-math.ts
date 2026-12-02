const WEI_DECIMALS = 18
const WEI_FACTOR = 10n ** BigInt(WEI_DECIMALS)
const ETH_DECIMAL_REGEX = /^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/

/**
 * Validates that a string represents a non-negative ETH decimal with up to 18 fractional digits.
 */
export function isValidEthDecimal(value: string): boolean {
  return ETH_DECIMAL_REGEX.test(value.trim())
}

/**
 * Converts a decimal ETH string (e.g. "0.4500") into exact wei BigInt (10^18).
 * Throws if the input is malformed, negative, or exceeds 18 decimal places.
 */
export function parseEthToWei(eth: string): bigint {
  const normalized = eth.trim()
  if (!isValidEthDecimal(normalized)) {
    throw new Error(`Invalid ETH decimal amount: "${eth}"`)
  }

  const [wholePart = '0', fracPart = ''] = normalized.split('.')
  const paddedFrac = fracPart.padEnd(WEI_DECIMALS, '0')
  return BigInt(wholePart) * WEI_FACTOR + BigInt(paddedFrac)
}

/**
 * Formats a non-negative wei BigInt back into a normalized ETH decimal string.
 */
export function formatWeiToEth(wei: bigint, maxDecimals = 6, minDecimals = 2): string {
  if (wei < 0n) {
    throw new Error(`Negative wei value cannot be formatted: ${wei.toString()}`)
  }
  if (maxDecimals < 0 || maxDecimals > WEI_DECIMALS) {
    throw new Error(`maxDecimals must be between 0 and ${WEI_DECIMALS}`)
  }
  if (minDecimals < 0 || minDecimals > maxDecimals) {
    throw new Error(`minDecimals must be between 0 and ${maxDecimals}`)
  }

  const whole = wei / WEI_FACTOR
  const remainder = wei % WEI_FACTOR
  const fullFrac = remainder.toString().padStart(WEI_DECIMALS, '0')

  // Truncate or slice up to maxDecimals, rounding half-up only beyond maxDecimals if needed.
  // For exact internal values up to 18 decimals, preserve full precision up to maxDecimals.
  const sliced = fullFrac.slice(0, maxDecimals)
  const trimmed = sliced.replace(/0+$/, '')
  const finalFrac = trimmed.length < minDecimals ? trimmed.padEnd(minDecimals, '0') : trimmed

  return finalFrac.length > 0 ? `${whole.toString()}.${finalFrac}` : whole.toString()
}

/**
 * Formats a wei BigInt preserving up to all 18 significant decimal digits (trimmed of trailing zeros, min 2 decimals).
 */
export function formatExactWeiToEth(wei: bigint, minDecimals = 2): string {
  return formatWeiToEth(wei, WEI_DECIMALS, minDecimals)
}

/**
 * Adds two ETH decimal strings with exact BigInt wei precision.
 */
export function addEth(a: string, b: string): string {
  const sum = parseEthToWei(a) + parseEthToWei(b)
  return formatExactWeiToEth(sum)
}

/**
 * Subtracts b from a in ETH with exact BigInt wei precision.
 * Throws if result would be negative.
 */
export function subtractEth(a: string, b: string): string {
  const diff = parseEthToWei(a) - parseEthToWei(b)
  if (diff < 0n) {
    throw new Error(`ETH subtraction underflow: "${a}" - "${b}"`)
  }
  return formatExactWeiToEth(diff)
}

/**
 * Multiplies an ETH decimal unit price by a non-negative integer quantity.
 */
export function multiplyEthByQuantity(unitPriceEth: string, quantity: number): string {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error(`Quantity must be a non-negative integer, received: ${quantity}`)
  }
  const totalWei = parseEthToWei(unitPriceEth) * BigInt(quantity)
  return formatExactWeiToEth(totalWei)
}

/**
 * Applies a basis-points discount (e.g. 1000 bps = 10.00%) using floor division in wei.
 * Returns both the discount amount and the resulting discounted subtotal.
 */
export function applyDiscountBps(
  amountEth: string,
  discountBps: number,
): { discountEth: string; discountedSubtotalEth: string } {
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10_000) {
    throw new Error(`discountBps must be an integer between 0 and 10000, received: ${discountBps}`)
  }

  const amountWei = parseEthToWei(amountEth)
  const discountWei = (amountWei * BigInt(discountBps)) / 10_000n
  const discountedWei = amountWei - discountWei

  return {
    discountEth: formatExactWeiToEth(discountWei),
    discountedSubtotalEth: formatExactWeiToEth(discountedWei),
  }
}

/**
 * Compares two ETH decimal strings: -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareEth(a: string, b: string): -1 | 0 | 1 {
  const weiA = parseEthToWei(a)
  const weiB = parseEthToWei(b)
  if (weiA < weiB) return -1
  if (weiA > weiB) return 1
  return 0
}
