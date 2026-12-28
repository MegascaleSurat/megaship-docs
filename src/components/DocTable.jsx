export function DocTable({ heading, columns, rows }) {
  return (
    <div className="param-container">
      {heading && <h3 className="table-heading">{heading}</h3>}
      <div className="ap-table-wrap">
        <table className="ap-table ap-table--striped">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col} className="ap-table__th">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIdx) => (
              <tr key={rowIdx}>
                {row.map((cell, cellIdx) => (
                  <td key={cellIdx} className="ap-table__td">
                    {cell && typeof cell === 'object' && 'param' in cell ? (
                      <div className="param-cell">
                        <span className="param-value">{cell.param}</span>
                        {cell.type && <span className="param-type">{cell.type}</span>}
                      </div>
                    ) : (
                      cell
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
