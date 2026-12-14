// A DataTable of its own for the layout tests: stands with a status and an actions menu, rows that
// carry a page's own classes (as the admin's hot rows do), one stand in no area.
import { render } from '@testing-library/react';
import { DataTable, type DataTableColumn } from '../components/data-table';

/** Renders two stands, the first in no area, each row with a page's own classes. */
export function renderStackedStands() {
  type Row = { name: string; type: string; area: string };
  const columns: DataTableColumn<Row>[] = [
    { accessorKey: 'name', header: 'Name', meta: { stack: 'title' } },
    { accessorKey: 'type', header: 'Type' },
    { accessorKey: 'area', header: 'Area' },
    {
      id: 'status',
      header: 'Status',
      meta: { stack: 'badge' },
      cell: () => <span data-testid="status">Available</span>,
    },
    {
      id: 'actions',
      header: 'Actions',
      meta: { stack: 'end', fit: true },
      cell: ({ row }) => <button type="button">Actions for {row.original.name}</button>,
    },
  ];
  render(
    <DataTable
      caption="Stands"
      columns={columns}
      data={[
        { name: 'Creek blind', type: 'Ground blind', area: '' },
        { name: 'Big Oak', type: 'Ladder stand', area: 'North 40' },
      ]}
      rowProps={() => ({ className: 'relative data-hot:bg-accent' })}
    />,
  );
}
