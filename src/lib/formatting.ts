/**
 * Format a number with thousand separators for input/display
 * e.g., 2000000 -> "2,000,000"
 */
export function formatNumberWithCommas(num: number): string {
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Parse a formatted number string back to a number
 * e.g., "2,000,000" -> 2000000
 */
export function parseFormattedNumber(str: string): number {
  return parseInt(str.replace(/,/g, ""), 10);
}

/**
 * Format a large number in scientific notation with 2 significant figures
 * e.g., 5200000 -> "5.2e6", 230000 -> "2.3e5"
 */
export function formatScientific(num: number): string {
  if (num === 0) return "0";
  
  const exponent = Math.floor(Math.log10(Math.abs(num)));
  const mantissa = num / Math.pow(10, exponent);
  
  return `${mantissa.toFixed(1)}e${exponent}`;
}

/**
 * Format cell count for display in summaries
 * Uses scientific notation: 5.2e6, 1.2e5, etc.
 */
export function formatCellCount(count: number): string {
  return formatScientific(count);
}

/**
 * Format cell density for display
 * Uses scientific notation: 5.2e6 cells/mL
 */
export function formatCellDensity(density: number): string {
  return `${formatScientific(density)} cells/mL`;
}
