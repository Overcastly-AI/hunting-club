// Every primitive in packages/ui, in its variants and sizes, with field content: the one list
// the jsdom tests (src/__tests__/kit.test.tsx: axe, behaviour), the web's kit page
// (/app/#/_kit/ui) and the Chromium checks (web/scripts/ui-check.ts: CSP, measured sizes) all
// use. Sample data is for the kit only.
import {
  CircleAlert,
  CircleCheck,
  Ellipsis,
  Fullscreen,
  Hand,
  Layers,
  Map as MapIcon,
  MapPin,
  Minus,
  Package,
  Plus,
  Settings,
  Sunrise,
  Sunset,
  TreePine,
  Trash2,
  Users,
} from 'lucide-react';
import type { UiControlName } from '@huntclub/design';
import { useState, type ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '../components/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../components/alert-dialog';
import { Avatar, AvatarFallback } from '../components/avatar';
import { Badge } from '../components/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../components/breadcrumb';
import { Button } from '../components/button';
import { ButtonGroup } from '../components/button-group';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../components/card';
import { Checkbox } from '../components/checkbox';
import { DataTable, type DataTableColumn } from '../components/data-table';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/dropdown-menu';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../components/empty';
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/field';
import { Input } from '../components/input';
import { Label } from '../components/label';
import { NativeSelect, NativeSelectOption } from '../components/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '../components/popover';
import { RadioGroup, RadioGroupItem } from '../components/radio-group';
import { Segmented } from '../components/segmented';
import { Separator } from '../components/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../components/sheet';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '../components/sidebar';
import { SidebarMenuButton } from '../components/sidebar-menu-button';
import { Skeleton } from '../components/skeleton';
import { Switch } from '../components/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/tabs';
import { Textarea } from '../components/textarea';
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '../components/toast';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/tooltip';

/**
 * The primitives that run in the browser (portals, focus, the top layer), each opened by the
 * kit button marked `data-ui-open="<id>"`: the Chromium check opens every one under the real
 * CSP. The value is what the opened primitive's root is marked with (`data-slot`).
 */
export const RUNTIME_PRIMITIVES = {
  dialog: 'dialog-content',
  'alert-dialog': 'alert-dialog-content',
  popover: 'popover-content',
  'dropdown-menu': 'dropdown-menu-content',
  select: 'native-select',
  tooltip: 'tooltip-content',
  toast: 'toast',
  sheet: 'sheet-content',
} as const;
export type RuntimePrimitive = keyof typeof RUNTIME_PRIMITIVES;
const opens = (id: RuntimePrimitive) => ({ 'data-ui-open': id });

/**
 * Controls the Chromium check measures (`data-ui-measure`): the drawn height (and width, for a
 * square or a switch) against its uiControl size on desktop and on touch, and the 48 x 48 touch
 * hit area.
 */
export const MEASURED_CONTROLS = {
  'button-default': { height: 'control' },
  'button-sm': { height: 'controlSm' },
  'button-lg': { height: 'controlLg' },
  'button-icon': { height: 'controlIcon', width: 'controlIcon' },
  'button-icon-sm': { height: 'controlIconSm', width: 'controlIconSm' },
  input: { height: 'field' },
  select: { height: 'field' },
  switch: { height: 'switchHeight', width: 'switchWidth' },
  checkbox: { height: 'check', width: 'check' },
  radio: { height: 'check', width: 'check' },
  'tabs-trigger': { height: 'tabsTrigger' },
  chip: { height: 'badge' },
} as const satisfies Record<string, { height: UiControlName; width?: UiControlName }>;
export type MeasuredControl = keyof typeof MEASURED_CONTROLS;
const measure = (id: MeasuredControl) => ({ 'data-ui-measure': id });

interface Stand {
  id: string;
  name: string;
  type: 'Ladder' | 'Box blind' | 'Ground blind';
  area: string;
  // The two named states, or any other word (string & {} keeps the names as hints).
  status: 'Open' | 'Closed' | (string & {});
}

const STANDS: Stand[] = [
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

const STAND_COLUMNS: DataTableColumn<Stand>[] = [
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

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
);

function StandMenu({ name, kit = false }: { name: string; kit?: boolean }) {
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

function Row({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="flex flex-col gap-2">
      {label ? <p className="m-0 text-section-head text-muted-foreground">{label}</p> : null}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

function Buttons() {
  return (
    <div className="flex flex-col gap-4">
      <Row label="Variants">
        <Button {...measure('button-default')}>
          <MapPin /> Check In
        </Button>
        <Button variant="solid">Start a free trial</Button>
        <Button variant="secondary">Show more</Button>
        <Button variant="outline">Manage subscription</Button>
        <Button variant="ghost">Use a different email</Button>
        <Button variant="destructive">Remove member</Button>
        <Button variant="link">Get the free app</Button>
        <Button disabled>Saving</Button>
      </Row>
      <Row label="Sizes">
        <Button size="sm" variant="outline" {...measure('button-sm')}>
          Share link
        </Button>
        <Button variant="outline">Invite members</Button>
        <Button size="lg" variant="outline" {...measure('button-lg')}>
          Send code
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="outline"
              aria-label="Add stand"
              {...measure('button-icon')}
            >
              <Plus />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add stand</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Fit property"
              {...measure('button-icon-sm')}
              {...opens('tooltip')}
            >
              <Fullscreen />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Fit property</TooltipContent>
        </Tooltip>
      </Row>
      <Row label="Ask for a Hand beside the main action">
        <Button variant="outline" size="icon" aria-label="Ask for a Hand" className="text-warning">
          <Hand />
        </Button>
        <Button>
          <MapPin /> Check In
        </Button>
      </Row>
    </div>
  );
}

function MapGroup() {
  const cells = [
    { label: 'Layers', Icon: Layers },
    { label: 'Zoom in', Icon: Plus },
    { label: 'Zoom out', Icon: Minus },
    { label: 'Fit property', Icon: Fullscreen },
  ];
  return (
    <div className="flex flex-wrap items-start gap-6">
      <ButtonGroup orientation="vertical" surface="hud" aria-label="Map controls">
        {cells.map(({ label, Icon }) => (
          <Tooltip key={label}>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={label}>
                <Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">{label}</TooltipContent>
          </Tooltip>
        ))}
      </ButtonGroup>
      <ButtonGroup aria-label="Billing period">
        <Button variant="outline">Monthly</Button>
        <Button variant="outline">Yearly</Button>
      </ButtonGroup>
    </div>
  );
}

function Badges() {
  return (
    <Row>
      <Badge variant="success">
        <CircleCheck aria-hidden /> Ready
      </Badge>
      <Badge variant="warning">
        <CircleAlert aria-hidden /> Trial · 2 days
      </Badge>
      <Badge variant="info">Building</Badge>
      <Badge variant="destructive">
        <CircleAlert aria-hidden /> Failed
      </Badge>
      <Badge variant="secondary">Admin</Badge>
      <Badge variant="outline">Member</Badge>
      <Badge size="count" variant="secondary">
        3
      </Badge>
      {/* A chip: a Badge that is a control (My club's "2 need you"), drawn small, hit 48 on touch. */}
      <Badge asChild variant="warning">
        <button type="button" {...measure('chip')}>
          <CircleAlert aria-hidden /> 2 need you
        </button>
      </Badge>
    </Row>
  );
}

function Cards() {
  const cells = [
    { label: 'Sunrise', value: '6:58 AM', Icon: Sunrise },
    { label: 'Sunset', value: '4:35 PM', Icon: Sunset },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Today</CardTitle>
          <CardDescription>Tue, Dec 3</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 divide-x divide-border rounded-lg border border-border">
            {cells.map(({ label, value, Icon }) => (
              <div key={label} className="flex flex-col gap-1 px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-small text-muted-foreground">
                  <Icon className="size-3.5" aria-hidden /> {label}
                </span>
                <span className="text-stat tabular-nums">{value}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Oak Ridge aerial</CardTitle>
          <CardDescription className="tabular-nums">Aerial · 18 MB · updated Dec 1</CardDescription>
          <CardAction>
            <Badge variant="success">
              <CircleCheck aria-hidden /> Ready
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter>
          <Button variant="outline" size="sm">
            Share link
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

function Tables() {
  return (
    <div className="flex flex-col gap-6">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Area</TableHead>
            <TableHead className="text-right">Stands</TableHead>
            <TableHead className="text-right">Acres</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow data-state="selected">
            <TableCell className="font-medium">North timber</TableCell>
            <TableCell className="text-right tabular-nums">2</TableCell>
            <TableCell className="text-right tabular-nums">212</TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium">South field</TableCell>
            <TableCell className="text-right tabular-nums">1</TableCell>
            <TableCell className="text-right tabular-nums">96</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <DataTable
        columns={STAND_COLUMNS}
        data={STANDS}
        caption="Stands"
        getRowId={(s) => s.id}
        filterColumn="name"
        filterLabel="Filter stands"
        selectedRowId="big-oak"
        empty="No stands match."
      />
    </div>
  );
}

function TabsDemo() {
  return (
    <Tabs defaultValue="everyone">
      <TabsList aria-label="Show">
        <TabsTrigger value="everyone" {...measure('tabs-trigger')}>
          Everyone <Muted>12</Muted>
        </TabsTrigger>
        <TabsTrigger value="admins">
          Admins <Muted>2</Muted>
        </TabsTrigger>
        <TabsTrigger value="guests">
          Guests <Muted>1</Muted>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="everyone" className="text-muted-foreground">
        12 members, 2 admins, 1 guest.
      </TabsContent>
      <TabsContent value="admins" className="text-muted-foreground">
        Admins can invite members and edit stands.
      </TabsContent>
      <TabsContent value="guests" className="text-muted-foreground">
        Guest passes end on their own.
      </TabsContent>
    </Tabs>
  );
}

/** A layer's opacity, as the map's Layers panel picks it (Segmented). */
const OPACITY_STEPS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'full', label: 'Full' },
] as const;

function SegmentedDemo() {
  const [value, setValue] = useState<(typeof OPACITY_STEPS)[number]['value']>('medium');
  return (
    <Segmented
      aria-label="Public land opacity"
      value={value}
      options={OPACITY_STEPS}
      onValueChange={setValue}
    />
  );
}

function Form() {
  return (
    <div className="grid max-w-form gap-6">
      <Field>
        <FieldLabel htmlFor="kit-email">Email</FieldLabel>
        <Input
          id="kit-email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          aria-describedby="kit-email-hint"
          {...measure('input')}
        />
        <FieldDescription id="kit-email-hint">
          We email you an 8-digit code, no password.
        </FieldDescription>
      </Field>
      <Field data-invalid="true">
        <FieldLabel htmlFor="kit-stand">Stand name</FieldLabel>
        <Input id="kit-stand" aria-invalid="true" aria-describedby="kit-stand-error" />
        <FieldError id="kit-stand-error">Give the stand a name members will recognise.</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="kit-expiry">Invite expires</FieldLabel>
        <NativeSelect id="kit-expiry" defaultValue="7" {...measure('select')} {...opens('select')}>
          <NativeSelectOption value="1">In 1 day</NativeSelectOption>
          <NativeSelectOption value="7">In 7 days</NativeSelectOption>
          <NativeSelectOption value="30">In 30 days</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="kit-notes">Notes</FieldLabel>
        <Textarea id="kit-notes" placeholder="Wind from the north, sat until dark." />
      </Field>
      <Field orientation="horizontal">
        <Switch id="kit-wind" defaultChecked {...measure('switch')} />
        <FieldLabel htmlFor="kit-wind">Wind and your scent</FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <Checkbox id="kit-guests" {...measure('checkbox')} />
        <FieldLabel htmlFor="kit-guests">Show guests on the board</FieldLabel>
      </Field>
      <RadioGroup defaultValue="aerial" aria-label="Basemap" className="touch:gap-0">
        {['Aerial', 'Topo', 'Hybrid'].map((name, i) => (
          <div key={name} className="flex items-center gap-3 touch:min-h-hit">
            <RadioGroupItem
              value={name.toLowerCase()}
              id={`kit-basemap-${name}`}
              {...(i === 0 ? measure('radio') : {})}
            />
            <Label htmlFor={`kit-basemap-${name}`}>{name}</Label>
          </div>
        ))}
      </RadioGroup>
    </div>
  );
}

function Alerts() {
  return (
    <div className="grid gap-3">
      <Alert variant="warning">
        <CircleAlert aria-hidden />
        <AlertTitle>14-day free trial ends Sat, Dec 5</AlertTitle>
        <AlertDescription>Billing starts then.</AlertDescription>
      </Alert>
      <Alert variant="info">
        <Package aria-hidden />
        <AlertTitle>Building your map pack</AlertTitle>
        <AlertDescription>Members can download it in a few minutes.</AlertDescription>
      </Alert>
      <Alert variant="success">
        <CircleCheck aria-hidden />
        <AlertTitle>Map pack ready</AlertTitle>
      </Alert>
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle>The map pack did not build</AlertTitle>
        <AlertDescription>Draw the property line again, then build it.</AlertDescription>
      </Alert>
    </div>
  );
}

function Identity() {
  return (
    <div className="flex flex-col gap-4">
      <Row>
        <Avatar size="sm">
          <AvatarFallback>DB</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>JM</AvatarFallback>
        </Avatar>
        <Avatar shape="square">
          <AvatarFallback>OR</AvatarFallback>
        </Avatar>
      </Row>
      <Separator />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="#/_kit/ui">Oak Ridge Hunt Club</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Stands and areas</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex flex-col gap-2" role="status" aria-label="Loading roster">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-32" />
      </div>
      <Empty className="border border-dashed border-border">
        <EmptyHeader>
          <EmptyMedia>
            <TreePine aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No stands yet</EmptyTitle>
          <EmptyDescription>
            Add the stands members check in at. Stands are optional.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button>
            <Plus /> Add stand
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

function SidebarDemo() {
  const items = [
    { label: 'My club', Icon: MapIcon, active: true },
    { label: 'Roster', Icon: Users },
    { label: 'Stands and areas', Icon: TreePine },
    { label: 'Map packs', Icon: Package },
  ];
  return (
    <div className="relative h-96 overflow-hidden rounded-lg border border-border">
      <SidebarProvider defaultOpen className="min-h-0 h-full">
        <Sidebar className="absolute h-full">
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Club</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map(({ label, Icon, active }) => (
                    <SidebarMenuItem key={label}>
                      <SidebarMenuButton isActive={active} tooltip={label}>
                        <Icon />
                        <span>{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                  <SidebarMenuItem>
                    <SidebarMenuButton tooltip="Billing">
                      <Settings />
                      <span>Billing</span>
                    </SidebarMenuButton>
                    <SidebarMenuBadge>
                      <Badge variant="warning">Trial · 2 days</Badge>
                    </SidebarMenuBadge>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset>
          <div className="flex h-12 items-center gap-2 border-b border-border px-3">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <span className="text-label">Stands and areas</span>
          </div>
          <p className="m-0 p-6 text-muted-foreground">3 stands and 2 areas on 640 acres.</p>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}

function Overlays() {
  const [toastOpen, setToastOpen] = useState(false);
  const [theme, setTheme] = useState('system');
  return (
    <ToastProvider swipeDirection="right">
      <div className="flex flex-wrap items-center gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline" {...opens('dialog')}>
              Invite members
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Invite members</DialogTitle>
              <DialogDescription>
                Anyone with this link can join Oak Ridge Hunt Club until it expires.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="kit-invite-link">Invite link</FieldLabel>
              <Input id="kit-invite-link" readOnly value="https://huntclubmesh.app/join#k7Qp" />
            </Field>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="w-fit">
                  Who can use it?
                </Button>
              </PopoverTrigger>
              <PopoverContent>Anyone you send it to, until the plan's member limit.</PopoverContent>
            </Popover>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Done</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" {...opens('alert-dialog')}>
              Remove Dale
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove Dale from the club?</AlertDialogTitle>
              <AlertDialogDescription>
                Dale stops seeing club stands and areas. Your party chat keeps working.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive">Remove Dale</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" {...opens('sheet')}>
              Big Oak Ladder
            </Button>
          </SheetTrigger>
          <SheetContent side="right">
            <SheetHeader>
              <SheetTitle>Big Oak Ladder</SheetTitle>
              <SheetDescription>Ladder · North timber · Open</SheetDescription>
            </SheetHeader>
            <div className="px-4 text-body text-muted-foreground">
              240 yd NE of the gate. Wind from the north suits it.
            </div>
            <SheetFooter>
              <Button variant="outline">Edit stand</Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" {...opens('popover')}>
              <Sunset /> 4:35 PM
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="grid gap-2">
            <p className="m-0 text-title">Conditions</p>
            <p className="m-0 flex justify-between tabular-nums">
              <Muted>Sunrise</Muted> 6:58 AM
            </p>
            <p className="m-0 flex justify-between tabular-nums">
              <Muted>Sunset</Muted> 4:35 PM
            </p>
            <p className="m-0 flex justify-between tabular-nums">
              <Muted>Overdue at</Muted> 5:05 PM
            </p>
          </PopoverContent>
        </Popover>

        <StandMenu name="Big Oak Ladder" kit />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost">Theme</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              {['System', 'Dark', 'Light'].map((t) => (
                <DropdownMenuRadioItem key={t} value={t.toLowerCase()}>
                  {t}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button variant="outline" onClick={() => setToastOpen(true)} {...opens('toast')}>
          Save stand
        </Button>
      </div>
      <Toast open={toastOpen} onOpenChange={setToastOpen} variant="success">
        <CircleCheck aria-hidden />
        <div className="grid gap-0.5">
          <ToastTitle>Stand saved</ToastTitle>
          <ToastDescription>Members see it next time they sync.</ToastDescription>
        </div>
        <ToastClose />
      </Toast>
      <ToastViewport />
    </ToastProvider>
  );
}

export interface KitSection {
  id: string;
  title: string;
  Demo: () => ReactNode;
}

/** Every section, in the order the kit page shows them. */
export const UI_KIT_SECTIONS: readonly KitSection[] = [
  { id: 'buttons', title: 'Button', Demo: Buttons },
  { id: 'button-group', title: 'ButtonGroup', Demo: MapGroup },
  { id: 'badges', title: 'Badge', Demo: Badges },
  { id: 'cards', title: 'Card', Demo: Cards },
  { id: 'tables', title: 'Table and DataTable', Demo: Tables },
  { id: 'tabs', title: 'Tabs', Demo: TabsDemo },
  { id: 'segmented', title: 'Segmented', Demo: SegmentedDemo },
  { id: 'form', title: 'Field, Input, Select, Textarea, Switch, Checkbox, RadioGroup', Demo: Form },
  { id: 'alerts', title: 'Alert', Demo: Alerts },
  { id: 'identity', title: 'Avatar, Separator, Breadcrumb, Skeleton, Empty', Demo: Identity },
  { id: 'sidebar', title: 'Sidebar', Demo: SidebarDemo },
  {
    id: 'overlays',
    title: 'Dialog, AlertDialog, Sheet, Popover, DropdownMenu, Tooltip, Toast',
    Demo: Overlays,
  },
];

/** The kit: every section under one TooltipProvider. */
export function UiKitSections() {
  return (
    <TooltipProvider>
      {UI_KIT_SECTIONS.map(({ id, title, Demo }) => (
        <section
          key={id}
          id={`ui-kit-${id}`}
          aria-labelledby={`ui-kit-${id}-title`}
          className="flex flex-col gap-4 border-b border-border py-8"
        >
          <h2 id={`ui-kit-${id}-title`} className="m-0 text-page-title">
            {title}
          </h2>
          <Demo />
        </section>
      ))}
    </TooltipProvider>
  );
}
