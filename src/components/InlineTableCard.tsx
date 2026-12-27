import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Columns3,
  Copy,
  Plus,
  Rows3,
  Table as TableIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { EditorTableSegment, TableData } from '../utils/table';

interface InlineTableCardProps {
  segment: EditorTableSegment;
  onChangeTable: (nextTable: TableData) => void;
  onDeleteTable: () => void;
  onCopyText?: (text: string, notice: string) => void;
}

/**
 * Inline interactive table card rendered directly inside the unified single-note editor
 * (same visual pattern as Concept Diagrams) backed by standard GFM Markdown.
 */
export const InlineTableCard: React.FC<InlineTableCardProps> = ({
  segment,
  onChangeTable,
  onDeleteTable,
  onCopyText,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [activeCell, setActiveCell] = useState<{ key: string; value: string } | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);

  const { table } = segment;
  const colCount = table.headers.length;
  const rowCount = table.rows.length;

  const focusCell = (rowIdx: number, colIdx: number) => {
    requestAnimationFrame(() => {
      const selector = `[data-cell-pos="${rowIdx}:${colIdx}"]`;
      const input = tableRef.current?.querySelector<HTMLInputElement>(selector);
      if (input) {
        input.focus();
        input.select();
      }
    });
  };

  const updateHeader = (colIdx: number, value: string) => {
    const cellKey = `-1:${colIdx}`;
    setActiveCell({ key: cellKey, value });
    const nextHeaders = table.headers.map((h, i) => (i === colIdx ? value : h));
    onChangeTable({ ...table, headers: nextHeaders });
  };

  const updateCell = (rowIdx: number, colIdx: number, value: string) => {
    const cellKey = `${rowIdx}:${colIdx}`;
    setActiveCell({ key: cellKey, value });
    const nextRows = table.rows.map((r, ri) =>
      ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? value : c)) : r,
    );
    onChangeTable({ ...table, rows: nextRows });
  };

  const handleAddRow = (focusNew = true) => {
    setActiveCell(null);
    const newRow = Array.from({ length: colCount }, () => '');
    const nextRows = [...table.rows, newRow];
    onChangeTable({ ...table, rows: nextRows });
    if (collapsed) setCollapsed(false);
    if (focusNew) focusCell(nextRows.length - 1, 0);
  };

  const handleAddColumn = () => {
    setActiveCell(null);
    const nextColIdx = colCount;
    const nextHeaders = [...table.headers, `Column ${nextColIdx + 1}`];
    const nextAlignments = [...table.alignments, 'left' as const];
    const nextRows = table.rows.map((r) => [...r, '']);
    onChangeTable({
      headers: nextHeaders,
      alignments: nextAlignments,
      rows: nextRows,
    });
    if (collapsed) setCollapsed(false);
    focusCell(-1, nextColIdx);
  };

  const handleDeleteRow = (rowIdx: number) => {
    if (table.rows.length <= 1) return;
    setActiveCell(null);
    onChangeTable({
      ...table,
      rows: table.rows.filter((_, idx) => idx !== rowIdx),
    });
  };

  const handleDeleteColumn = (colIdx: number) => {
    if (table.headers.length <= 1) return;
    setActiveCell(null);
    onChangeTable({
      headers: table.headers.filter((_, idx) => idx !== colIdx),
      alignments: table.alignments.filter((_, idx) => idx !== colIdx),
      rows: table.rows.map((r) => r.filter((_, idx) => idx !== colIdx)),
    });
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (rowIdx === -1) {
        if (rowCount === 0) {
          handleAddRow(true);
        } else {
          focusCell(0, colIdx);
        }
      } else if (rowIdx + 1 < rowCount) {
        focusCell(rowIdx + 1, colIdx);
      } else {
        handleAddRow(true);
      }
      return;
    }

    if (e.key === 'Tab' && !e.shiftKey && rowIdx === rowCount - 1 && colIdx === colCount - 1) {
      e.preventDefault();
      handleAddRow(true);
    }
  };

  return (
    <div
      data-testid={`editor-table-card-${segment.tableIndex}`}
      className="my-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden shrink-0"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          aria-label={`Toggle Table ${segment.tableIndex} preview`}
          className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs font-medium text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4 shrink-0 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          )}
          <TableIcon className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <span className="font-semibold whitespace-nowrap shrink-0">
            Table {segment.tableIndex}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
            ({rowCount} {rowCount === 1 ? 'row' : 'rows'} · {colCount}{' '}
            {colCount === 1 ? 'col' : 'cols'})
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleAddRow(true)}
            title="Add row"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <Rows3 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden sm:inline">+ Row</span>
          </button>
          <button
            type="button"
            onClick={handleAddColumn}
            title="Add column"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <Columns3 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden sm:inline">+ Col</span>
          </button>
          <button
            type="button"
            onClick={() => setCodeOpen((prev) => !prev)}
            aria-expanded={codeOpen}
            title="Toggle Markdown table source"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              codeOpen
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Code2 className="w-3 h-3" />
            <span className="hidden sm:inline">Code</span>
          </button>
          <button
            type="button"
            onClick={onDeleteTable}
            aria-label={`Delete Table ${segment.tableIndex}`}
            title="Delete table"
            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Interactive Table Grid */}
      {!collapsed && (
        <div className="overflow-x-auto bg-white dark:bg-slate-950">
          <table ref={tableRef} className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                {table.headers.map((header, colIdx) => {
                  const align = table.alignments[colIdx] ?? 'left';
                  const alignClass =
                    align === 'center'
                      ? 'text-center'
                      : align === 'right'
                        ? 'text-right'
                        : 'text-left';
                  return (
                    <th
                      key={`h-${colIdx}`}
                      className="group relative p-0 border-r last:border-r-0 border-slate-200/80 dark:border-slate-800 min-w-[120px]"
                    >
                      <div className="flex items-center">
                        <input
                          type="text"
                          data-cell-pos={`-1:${colIdx}`}
                          aria-label={`Table ${segment.tableIndex} column ${colIdx + 1} header`}
                          value={activeCell?.key === `-1:${colIdx}` ? activeCell.value : header}
                          onFocus={() => setActiveCell({ key: `-1:${colIdx}`, value: header })}
                          onBlur={() =>
                            setActiveCell((prev) => (prev?.key === `-1:${colIdx}` ? null : prev))
                          }
                          onChange={(e) => updateHeader(colIdx, e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, -1, colIdx)}
                          placeholder={`Column ${colIdx + 1}`}
                          className={`w-full px-3 py-2 text-xs font-semibold bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-indigo-50/50 dark:focus:bg-indigo-950/40 ${alignClass}`}
                        />
                        {colCount > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteColumn(colIdx)}
                            aria-label={`Remove column ${colIdx + 1}`}
                            title="Remove column"
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 mr-1 p-0.5 rounded text-slate-400 hover:text-rose-500 transition-opacity shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </th>
                  );
                })}
                <th className="w-8 p-0 border-l border-slate-200/80 dark:border-slate-800" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {table.rows.map((row, rowIdx) => (
                <tr
                  key={`r-${rowIdx}`}
                  className="group hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors"
                >
                  {table.headers.map((_, colIdx) => {
                    const align = table.alignments[colIdx] ?? 'left';
                    const alignClass =
                      align === 'center'
                        ? 'text-center'
                        : align === 'right'
                          ? 'text-right'
                          : 'text-left';
                    return (
                      <td
                        key={`c-${rowIdx}-${colIdx}`}
                        className="p-0 border-r last:border-r-0 border-slate-200/80 dark:border-slate-800/80"
                      >
                        <input
                          type="text"
                          data-cell-pos={`${rowIdx}:${colIdx}`}
                          aria-label={`Table ${segment.tableIndex} row ${rowIdx + 1} column ${colIdx + 1}`}
                          value={
                            activeCell?.key === `${rowIdx}:${colIdx}`
                              ? activeCell.value
                              : (row[colIdx] ?? '')
                          }
                          onFocus={() =>
                            setActiveCell({ key: `${rowIdx}:${colIdx}`, value: row[colIdx] ?? '' })
                          }
                          onBlur={() =>
                            setActiveCell((prev) =>
                              prev?.key === `${rowIdx}:${colIdx}` ? null : prev,
                            )
                          }
                          onChange={(e) => updateCell(rowIdx, colIdx, e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
                          placeholder="..."
                          className={`w-full px-3 py-2 text-xs bg-transparent text-slate-700 dark:text-slate-200 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:bg-indigo-50/40 dark:focus:bg-indigo-950/30 ${alignClass}`}
                        />
                      </td>
                    );
                  })}
                  <td className="w-8 p-0 text-center border-l border-slate-200/80 dark:border-slate-800/80">
                    {rowCount > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(rowIdx)}
                        aria-label={`Remove row ${rowIdx + 1}`}
                        title="Remove row"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-rose-500 transition-opacity"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <button
            type="button"
            onClick={() => handleAddRow(true)}
            className="w-full py-1.5 px-3 border-t border-slate-200/70 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-900/50 inline-flex items-center justify-center gap-1 transition-colors"
          >
            <Plus className="w-3 h-3" />
            Add Row
          </button>
        </div>
      )}

      {/* Optional Markdown Source View */}
      {codeOpen && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5 text-indigo-400" />
              Stored Markdown Table (readable by MCP agents)
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(segment.rawBlock);
                  onCopyText?.(
                    segment.rawBlock,
                    `Copied Table ${segment.tableIndex} Markdown.`,
                  );
                } catch {
                  // Clipboard blocked
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <Copy className="w-3 h-3" />
              Copy Markdown
            </button>
          </div>
          <pre className="p-3 text-xs font-mono leading-relaxed overflow-x-auto max-h-60">
            <code>{segment.rawBlock}</code>
          </pre>
        </div>
      )}
    </div>
  );
};
