// The kit's control sections (gallery.tsx): Button, ButtonGroup, Badge and Card.
import {
  CircleAlert,
  CircleCheck,
  Fullscreen,
  Hand,
  Layers,
  MapPin,
  Minus,
  Plus,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { Badge } from '../components/badge';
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
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/tooltip';
import { measure, opens } from './marks';

export function Row({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="flex flex-col gap-2">
      {label ? <p className="m-0 text-section-head text-muted-foreground">{label}</p> : null}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/** Button sizes: sm, default, lg and the two icon squares, each one the Chromium check measures. */
function ButtonSizes() {
  return (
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
          <Button size="icon" variant="outline" aria-label="Add stand" {...measure('button-icon')}>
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
  );
}

export function Buttons() {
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
      <ButtonSizes />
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

export function MapGroup() {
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

export function Badges() {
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

export function Cards() {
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
