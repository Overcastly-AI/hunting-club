// The kit's overlay section (gallery.tsx): Dialog, AlertDialog, Sheet, Popover, DropdownMenu,
// Tooltip and Toast, each opened by a kit button the Chromium check marks.
import { CircleCheck, Sunset } from 'lucide-react';
import { useState } from 'react';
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
import { Button } from '../components/button';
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
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../components/dropdown-menu';
import { Field, FieldLabel } from '../components/field';
import { Input } from '../components/input';
import { Popover, PopoverContent, PopoverTrigger } from '../components/popover';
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
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '../components/toast';
import { opens } from './marks';
import { Muted, StandMenu } from './stands';

/** A Dialog with a field and a Popover inside it: the invite link. */
function InviteDialog() {
  return (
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
  );
}

/** An AlertDialog asking for a decision: remove a member. */
function RemoveDialog() {
  return (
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
  );
}

/** A Sheet from the right: a stand's details. */
function StandSheet() {
  return (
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
  );
}

/** A Popover from a button: sunrise, sunset and the overdue time. */
function ConditionsPopover() {
  return (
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
  );
}

/** A DropdownMenu with a radio group: the theme. */
function ThemeMenu() {
  const [theme, setTheme] = useState('system');
  return (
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
  );
}

export function Overlays() {
  const [toastOpen, setToastOpen] = useState(false);
  return (
    <ToastProvider swipeDirection="right">
      <div className="flex flex-wrap items-center gap-3">
        <InviteDialog />

        <RemoveDialog />

        <StandSheet />

        <ConditionsPopover />

        <StandMenu name="Big Oak Ladder" kit />

        <ThemeMenu />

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
