import { nodeId } from '@huntclub/mesh/node-id';
import {
  MEMBER_ROLE_LABELS,
  type Member,
  type MemberRole,
  NO_RADIO_PAIRED,
} from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@huntclub/ui/components/tabs';
import { Search, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { SearchInput } from '../components/SearchInput';
import { formatDate } from '../format';
import { InitialsAvatar } from '../shell/InitialsAvatar';
import { useSignedInUser } from '../signedInUser';
import { MemberMenu, MemberRowButton, type OpenMemberAction } from './rosterActions';
import { NO_OTHER_MEMBERS } from './rosterCopy';

type Filter = 'all' | MemberRole;

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'admin', label: 'Admins' },
  { value: 'guest', label: 'Guests' },
];

const muted = 'text-muted-foreground';

/**
 * Members other than the signed-in admin. Without a known user (an ID token that could
 * not be read), the viewer is still on the roster, so one row is theirs.
 */
function otherMembers(list: readonly Member[], me: string | undefined): number {
  return me ? list.filter((m) => m.userId !== me).length : Math.max(0, list.length - 1);
}

/** The roster's table; an admin's rows open the member's sheet and carry their actions menu. */
export function Members(props: { list: readonly Member[]; onOpen: OpenMemberAction | null }) {
  const me = useSignedInUser()?.userId;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const count = (f: Filter) =>
    f === 'all' ? props.list.length : props.list.filter((m) => m.role === f).length;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            label="Find a member"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            wrapperClassName="w-hint"
          />
          <TabsList aria-label="Show">
            {FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label}{' '}
                <span className="text-muted-foreground tabular-nums">{count(f.value)}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <MemberPanels {...props} me={me} filter={filter} query={query} />
      </Tabs>
      {otherMembers(props.list, me) === 0 ? (
        <EmptyState
          icon={UserPlus}
          title={NO_OTHER_MEMBERS.title}
          titleAs="h2"
          placement="page"
          steps={NO_OTHER_MEMBERS.steps}
        >
          {NO_OTHER_MEMBERS.line}
        </EmptyState>
      ) : null}
    </div>
  );
}

/** Every tab has its panel (each trigger controls one); only the shown one holds the table. */
function MemberPanels(props: {
  list: readonly Member[];
  onOpen: OpenMemberAction | null;
  me: string | undefined;
  filter: Filter;
  query: string;
}) {
  const { me, onOpen, filter } = props;
  const rows = props.list.filter((m) => filter === 'all' || m.role === filter);
  // Kept across renders: a new cell component each render would remount every row.
  const columns = useMemo(() => memberColumns(me, onOpen), [me, onOpen]);
  return FILTERS.map((f) => (
    // Not a Tab stop of its own: the table's scroll region is the one stop, with its ring.
    <TabsContent key={f.value} value={f.value} forceMount hidden={f.value !== filter} tabIndex={-1}>
      {f.value === filter ? (
        <DataTable
          caption="Club members"
          columns={columns}
          data={rows}
          getRowId={(m) => m.userId}
          // An admin's row is one button (its name's, stretched), so it is the row's frame.
          {...(onOpen ? { rowProps: () => ({ className: 'relative' }) } : {})}
          filterColumn="name"
          filterValue={props.query.trim()}
          initialSorting={[{ id: 'name', desc: false }]}
          empty={
            <EmptyState icon={Search} title="Nobody matches" titleAs="h3">
              Check the spelling, or show everyone.
            </EmptyState>
          }
        />
      ) : null}
    </TabsContent>
  ));
}

/** A role's Badge: Admin secondary, Member outline, Guest warning with when the pass ends. */
function RoleBadge(props: { member: Member }) {
  const { member: m } = props;
  if (m.role === 'admin') return <Badge variant="secondary">{MEMBER_ROLE_LABELS.admin}</Badge>;
  if (m.role === 'guest')
    return (
      <Badge variant="warning">
        {m.expiresAt ? `Guest until ${formatDate(m.expiresAt)}` : MEMBER_ROLE_LABELS.guest}
      </Badge>
    );
  return <Badge variant="outline">{MEMBER_ROLE_LABELS[m.role]}</Badge>;
}

/** A member's avatar and name, and "You" under the signed-in person's own. */
function MemberWho(props: { member: Member; me: string | undefined }) {
  const { member: m } = props;
  return (
    <>
      <InitialsAvatar name={m.displayName} initials={m.initials} />
      <span className="grid min-w-0">
        <span className="truncate font-medium">{m.displayName}</span>
        {m.userId === props.me ? <span className={`text-small ${muted}`}>You</span> : null}
      </span>
    </>
  );
}

/** The columns after the name that read the same for everyone: role, radio and when they joined. */
const DETAIL_COLUMNS: DataTableColumn<Member>[] = [
  {
    accessorKey: 'role',
    header: 'Role',
    meta: { stack: 'end' },
    cell: ({ row: { original: m } }) => <RoleBadge member={m} />,
  },
  {
    id: 'radio',
    accessorFn: (m) => (m.nodeId === undefined ? '' : nodeId(m.nodeId)),
    header: 'Radio',
    cell: ({ row: { original: m } }) =>
      m.nodeId === undefined ? (
        <span className={muted}>{NO_RADIO_PAIRED}</span>
      ) : (
        <span className="tabular-nums">{nodeId(m.nodeId)}</span>
      ),
  },
  {
    accessorKey: 'createdAt',
    header: 'Joined',
    cell: ({ row: { original: m } }) => (
      <span className={`tabular-nums ${muted}`}>{formatDate(m.createdAt)}</span>
    ),
  },
];

function memberColumns(
  me: string | undefined,
  onOpen: OpenMemberAction | null,
): DataTableColumn<Member>[] {
  const name: DataTableColumn<Member> = {
    id: 'name',
    accessorFn: (m) => m.displayName,
    header: 'Member',
    filterFn: 'includesString',
    meta: { stack: 'title' },
    cell: ({ row: { original: m } }) =>
      onOpen ? (
        <MemberRowButton member={m} onOpen={onOpen}>
          <MemberWho member={m} me={me} />
        </MemberRowButton>
      ) : (
        <span className="flex min-w-0 items-center gap-3">
          <MemberWho member={m} me={me} />
        </span>
      ),
  };
  const actions: DataTableColumn<Member>[] = onOpen
    ? [
        {
          id: 'actions',
          header: () => <span className="sr-only">Actions</span>,
          enableSorting: false,
          meta: { stack: 'end', fit: true },
          cell: ({ row: { original: m } }) => <MemberMenu member={m} onOpen={onOpen} />,
        },
      ]
    : [];
  return [name, ...DETAIL_COLUMNS, ...actions];
}
