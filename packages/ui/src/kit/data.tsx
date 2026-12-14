// The kit's data and form sections (gallery.tsx): Table, Tabs, Segmented, the form fields and Alert.
import { CircleAlert, CircleCheck, Package } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '../components/alert';
import { Checkbox } from '../components/checkbox';
import { DataTable } from '../components/data-table';
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/field';
import { Input } from '../components/input';
import { Label } from '../components/label';
import { NativeSelect, NativeSelectOption } from '../components/native-select';
import { RadioGroup, RadioGroupItem } from '../components/radio-group';
import { Segmented } from '../components/segmented';
import { Switch } from '../components/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/tabs';
import { Textarea } from '../components/textarea';
import { measure, opens } from './marks';
import { Muted, STAND_COLUMNS, STANDS } from './stands';

export function Tables() {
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

export function TabsDemo() {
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

export function SegmentedDemo() {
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

/** The form's choices: a Switch, a Checkbox and a RadioGroup, in the form's own grid. */
function FormChoices() {
  return (
    <>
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
    </>
  );
}

export function Form() {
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
      <FormChoices />
    </div>
  );
}

export function Alerts() {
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
