import React from 'react';
import { WorkspaceFrame } from '@/components/layout/WorkspaceFrame';

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceFrame>{children}</WorkspaceFrame>;
}
