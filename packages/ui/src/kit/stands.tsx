// The kit's sample stands (gallery.tsx): a DataTable's rows and columns, and the stand's actions menu.
import { CircleCheck, Ellipsis, MapPin, Settings, TreePine, Trash2 } from 'lucide-react';
import { type ReactNode } from 'react';
import { Badge } from '../components/badge';
import { Button } from '../components/button';
import { type DataTableColumn } from '../components/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/tooltip';
import { opens } from './marks';

interface Stand {
  id: string;
  name: string;
  type: 'Ladder' | 'Box blind' | 'Ground blind';
  area: string;
  // The two named states, or any other word (string & {} keeps the names as hints).
  status: 'Open' | 'Closed' | (string & {});
}

export const STANDS: Stand[] = [
  { id: 'big-oak', name: 'Big Oak Ladder', type: 'Ladder', area: 'North timber', status: 'Open' },
  { id: 'creek', name: 'Creek Bottom', type: 'Ground blind', area: 'Creek', status: 'Dale B.' },
  { id: 'cut', name: 'Cutover Box', type: 'Box blind', area: 'South field', status: 'Closed' },
];

function StandStatusBadge({ status }: { status: Stand['status'] }) {
  if (status === 'Open')
    return (
      <Badge variant="success">
        <CircleCheck aria-hidden /> Open
      </Badge>
    );
  if (status === 'Closed') return <Badge variant="outline">Closed</Badge>;
  return <Badge variant="secondary">{status}</Badge>;
}

export const STAND_COLUMNS: DataTableColumn<Stand>[] = [
  {
    accessorKey: 'name',
    header: 'Name',
    meta: { stack: 'title' },
    cell: ({ row }) => (
      <span className="flex items-center gap-3 font-medium">
        <span className="grid size-7 place-items-center rounded-md bg-secondary">
          <TreePine className="size-4" aria-hidden />
        </span>
        {row.original.name}
      </span>
    ),
  },
  {
    accessorKey: 'type',
    header: 'Type',
    cell: ({ getValue }) => <Muted>{String(getValue())}</Muted>,
  },
  {
    accessorKey: 'area',
    header: 'Area',
    cell: ({ getValue }) => <Muted>{String(getValue())}</Muted>,
  },
  {
    accessorKey: 'status',
    header: 'Status',
    enableSorting: false,
    meta: { stack: 'badge' },
    cell: ({ row }) => <StandStatusBadge status={row.original.status} />,
  },
  {
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    meta: { stack: 'end', fit: true },
    cell: ({ row }) => <StandMenu name={row.original.name} />,
  },
];

export const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
);

export function StandMenu({ name, kit = false }: { name: string; kit?: boolean }) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${name}`}
              {...(kit ? opens('dropdown-menu') : {})}
            >
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Actions</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{name}</DropdownMenuLabel>
        <DropdownMenuItem>
          <MapPin /> Show on map
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Settings /> Edit stand
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <Trash2 /> Delete stand
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
