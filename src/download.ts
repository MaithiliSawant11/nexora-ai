import font from './DejaVuSans.ttf?inline'
import { renderPDF } from './pdf'
import type { Report } from './types'
export function buildPDF(r: Report) {
  return renderPDF(r, font.split(',')[1])
}
