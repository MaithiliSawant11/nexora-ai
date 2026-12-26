function inline(line: string) {
  return line
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .map((v, i) =>
      v.startsWith('**') ? (
        <strong key={i}>{v.slice(2, -2)}</strong>
      ) : v.startsWith('`') ? (
        <code key={i}>{v.slice(1, -1)}</code>
      ) : (
        v
      ),
    )
}
export function Answer({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n'),
    blocks = []
  const cells = (l: string) =>
    l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((s) => s.trim())
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim(),
      key = i
    if (line.startsWith('```')) {
      let code = ''
      while (++i < lines.length && !lines[i].startsWith('```'))
        code += lines[i] + '\n'
      blocks.push(<pre key={key}>{code}</pre>)
    } else if (
      line.includes('|') &&
      lines[i + 1]?.includes('|') &&
      cells(lines[i + 1]).every((x) => /^:?-{2,}:?$/.test(x))
    ) {
      const header = cells(line),
        rows = []
      i++
      while (lines[i + 1]?.includes('|')) rows.push(cells(lines[++i]))
      blocks.push(
        <div
          key={key}
          className="overflow-auto"
          role="region"
          aria-label="Answer table"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                {header.map((v, j) => (
                  <th key={j}>{inline(v)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={k}>
                  {r.map((s, j) => (
                    <td key={j}>{inline(s.replace(/<br\s*\/?>/gi, '\n'))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
    } else if (/^#+ /.test(line))
      blocks.push(<h3 key={key}>{inline(line.replace(/^#+ /, ''))}</h3>)
    else if (line === '---') blocks.push(<hr key={key} />)
    else if (line)
      blocks.push(
        <p key={key}>
          {inline(line.replace(/^[-*] /, '• ').replace(/^> /, ''))}
        </p>,
      )
  }
  return <div className="answer-copy">{blocks}</div>
}
