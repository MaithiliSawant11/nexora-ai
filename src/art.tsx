declare const SAMPLE_CSV: string
// Preview the same fictional months the example loads.
const revenue = SAMPLE_CSV.trim()
  .split('\n')
  .slice(1)
  .map((row) => Number(row.split(',')[1]))
export function Preview() {
  const top = Math.max(...revenue)
  return (
    <svg aria-hidden="true" viewBox="0 0 208 164" className="preview">
      {[20, 56, 92, 128].map((y) => (
        <path
          key={y}
          stroke="#82ccad"
          strokeOpacity=".35"
          strokeDasharray="2 4"
          d={'M0 ' + y + 'h208'}
        />
      ))}
      {revenue.map((v, i) => (
        <rect
          key={i}
          x={i * 17}
          y={164 - (134 * v) / top}
          width="11"
          height={(134 * v) / top}
          fill={v === top || v === Math.min(...revenue) ? '#dcf8cb' : '#84d6b3'}
          opacity={0.42 + (0.58 * i) / 11}
        />
      ))}
    </svg>
  )
}
