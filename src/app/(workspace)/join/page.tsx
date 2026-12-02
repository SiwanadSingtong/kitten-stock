import React, { Suspense } from 'react';
import { JoinInventoryView } from '@/views/join/JoinInventoryView';

export default function JoinPage() {
  return (
    <Suspense fallback={null}>
      <JoinInventoryView />
    </Suspense>
  );
}
