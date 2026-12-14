// The kit's shell sections (gallery.tsx): Avatar, Breadcrumb, Skeleton, Empty and the Sidebar.
import { Map as MapIcon, Package, Plus, Settings, TreePine, Users } from 'lucide-react';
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
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../components/empty';
import { Separator } from '../components/separator';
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
import { Row } from './controls';

export function Identity() {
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

export function SidebarDemo() {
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
