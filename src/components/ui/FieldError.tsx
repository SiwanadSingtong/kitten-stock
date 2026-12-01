import React from 'react';

export const FieldError: React.FC<{ message?: string }> = ({ message }) => {
  if (!message) return null;
  return (
    <p className="mt-1 text-[11.5px] font-medium text-[var(--pastel-rose-text)]" role="alert">
      {message}
    </p>
  );
};
