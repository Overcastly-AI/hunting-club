import { cva, type VariantProps } from 'class-variance-authority';
import { Avatar as AvatarPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';

/** Avatar (redesign spec 5): round (a person) or square (a club), 28 or 32; initials 13/600. */
export const avatarVariants = cva('relative flex shrink-0 overflow-hidden', {
  variants: {
    shape: { round: 'rounded-full', square: 'rounded-md' },
    size: { sm: 'size-avatar-sm', default: 'size-avatar' },
  },
  defaultVariants: { shape: 'round', size: 'default' },
});

export function Avatar({
  className,
  shape,
  size,
  ...props
}: ComponentProps<typeof AvatarPrimitive.Root> & VariantProps<typeof avatarVariants>) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={cn(avatarVariants({ shape, size }), className)}
      {...props}
    />
  );
}

export function AvatarImage({ className, ...props }: ComponentProps<typeof AvatarPrimitive.Image>) {
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      className={cn('aspect-square size-full', className)}
      {...props}
    />
  );
}

export function AvatarFallback({
  className,
  ...props
}: ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        'flex size-full items-center justify-center rounded-[inherit] bg-accent text-initials text-foreground',
        className,
      )}
      {...props}
    />
  );
}
