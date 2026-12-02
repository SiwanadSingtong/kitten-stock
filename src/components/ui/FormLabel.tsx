'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface FormLabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  children: React.ReactNode;
}

export const FormLabel: React.FC<FormLabelProps> = ({
  required = false,
  children,
  className,
  ...props
}) => {
  return (
    <label
      className={cn('block text-xs font-medium text-(--text-secondary) mb-1', className)}
      {...props}
    >
      {children}
      {required && (
        <span className="ml-0.5 text-red-500 dark:text-red-400 font-semibold" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
};
