import { Skeleton, skeletonHeldClass, skeletonLineWidth, skeletonOrder, skeletonRows } from './Skeleton';

export interface SkeletonCell {
  /** The column's name, which phones show above the cell */
  label: string;
  /** Leave out for the column that takes the free space */
  width?: string;
  kind?: 'text' | 'pill' | 'button';
  /** A smaller second line under the first */
  hasSub?: boolean;
  className?: string;
}

export interface SkeletonTableRowsProps {
  cells: SkeletonCell[];
  rows?: number;
  /** The table's own class for that second line */
  subClassName?: string;
}

/** Placeholder rows for a table's `<tbody>`, under its real headings. */
export function SkeletonTableRows({ cells, rows = 6, subClassName }: SkeletonTableRowsProps) {
  return skeletonRows(rows).map((row) => (
    <tr key={row} className={skeletonHeldClass} style={skeletonOrder(row)} aria-hidden="true">
      {cells.map(({ label, width, kind = 'text', hasSub, className }) => (
        <td key={label} data-label={label} className={className}>
          {kind === 'text' ? (
            <Skeleton width={width ?? skeletonLineWidth(row)} />
          ) : (
            <Skeleton
              variant={kind === 'pill' ? 'pill' : 'block'}
              width={width ?? '72px'}
              height={kind === 'pill' ? '24px' : '36px'}
            />
          )}
          {hasSub && (
            <span className={subClassName}>
              <Skeleton width={width ? '80%' : skeletonLineWidth(row + 2)} />
            </span>
          )}
        </td>
      ))}
    </tr>
  ));
}
